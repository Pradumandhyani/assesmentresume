import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { spawn, spawnSync } from 'node:child_process';
import {
  installedBraces,
  reviewDependencyAudit,
  verifyBracesBehavior,
  verifyBracesPatch,
} from '../scripts/dependency-remediations.mjs';

const advisoryId = 'GHSA-vfj7-8cjw-p6xm';
function report(advisories) {
  const vulnerabilities = { info: 0, low: 0, moderate: 0, high: 0, critical: 0 };
  for (const advisory of advisories) vulnerabilities[advisory.severity]++;
  return {
    advisories: Object.fromEntries(advisories.map((advisory, index) => [String(index), advisory])),
    metadata: { vulnerabilities },
  };
}
const finding = {
  github_advisory_id: advisoryId,
  module_name: 'braces',
  severity: 'high',
  findings: [{ version: '3.0.3' }],
};

test('Prisma resolves the fixed Effect runtime and rejects adversarial template input within a bounded time', async () => {
  let require = createRequire(new URL('../backend/package.json', import.meta.url));
  for (const name of ['prisma', '@prisma/config'])
    require = createRequire(require.resolve(`${name}/package.json`));
  const child = spawn(
    process.execPath,
    [
      '-e',
      `
    const assert = require('node:assert/strict');
    const { Schema } = require(process.argv[1]);
    process.once('message', () => {
      const schema = Schema.TemplateLiteral(Schema.String, ':', Schema.String, ':', Schema.String, 'X');
      const decode = Schema.decodeUnknownSync(schema);
      assert.equal(decode('left:middle:rightX'), 'left:middle:rightX');
      assert.throws(() => decode(':'.repeat(5000)));
      process.disconnect();
    });
    process.send('ready');
  `,
      require.resolve('effect'),
    ],
    { stdio: ['ignore', 'ignore', 'pipe', 'ipc'], windowsHide: true },
  );
  await new Promise((resolveTest, reject) => {
    let ready = false;
    let stderr = '';
    // Slow process/module startup must not consume the security operation's budget.
    let timer = setTimeout(
      () => fail(new Error('Effect initialization exceeded 30 seconds')),
      30000,
    );
    function fail(error) {
      clearTimeout(timer);
      child.kill();
      reject(error);
    }
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (data) => {
      stderr += data;
    });
    child.once('error', fail);
    child.once('message', (message) => {
      if (message !== 'ready') return fail(new Error('Unexpected Effect test readiness message'));
      ready = true;
      clearTimeout(timer);
      timer = setTimeout(
        () => fail(new Error('Effect template decoding exceeded its 5-second time budget')),
        5000,
      );
      child.send('run');
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      if (ready && code === 0) resolveTest();
      else reject(new Error(stderr || `Effect test process exited with code ${code}`));
    });
  });
});

test('the pinned braces patch protects every application and preserves normal glob expansion', () => {
  assert.equal(verifyBracesPatch().advisoryId, advisoryId);
  for (const application of ['frontend', 'admin', 'backend'])
    verifyBracesBehavior(installedBraces(application));
});

test('the full audit retains the registry finding and records its verified remediation', () => {
  const review = reviewDependencyAudit(report([finding]));
  assert.equal(review.vulnerabilities.high, 1);
  assert.equal(review.unresolvedVulnerabilities.high, 0);
  assert.equal(review.remediations[0].verified, true);
  assert.equal(review.deployGatePassed, true);
});

test('a missing or altered patch still blocks deployment', () => {
  const review = reviewDependencyAudit(report([finding]), () => {
    throw new Error('Patch missing');
  });
  assert.equal(review.unresolvedVulnerabilities.high, 1);
  assert.equal(review.remediations[0].verified, false);
  assert.equal(review.deployGatePassed, false);
});

test('other advisories and other versions are never covered by the braces remediation', () => {
  for (const advisory of [
    { ...finding, github_advisory_id: 'GHSA-another-advisory' },
    { ...finding, severity: 'critical' },
    { ...finding, module_name: 'another-package' },
    { ...finding, findings: [{ version: '3.0.3' }, { version: '3.0.2' }] },
  ]) {
    const review = reviewDependencyAudit(report([finding, advisory]));
    assert.equal(review.deployGatePassed, false);
    assert.equal(review.remediations.length, 1);
  }
});

test('inconsistent registry data cannot pass the gate', () => {
  const invalid = report([finding]);
  invalid.metadata.vulnerabilities.high = 0;
  assert.throws(() => reviewDependencyAudit(invalid), /counts are inconsistent/);
});

test('legacy registry summaries may count multiple affected versions of one advisory', () => {
  const advisory = {
    github_advisory_id: 'GHSA-c6wh-w8c3-cv3g',
    module_name: 'glob',
    severity: 'moderate',
    findings: [{ version: '13.0.6' }, { version: '7.2.3' }],
  };
  for (const count of [1, 2]) {
    const registry = report([advisory]);
    registry.metadata.vulnerabilities.moderate = count;
    const review = reviewDependencyAudit(registry);
    assert.equal(review.vulnerabilities.moderate, count);
    assert.equal(review.unresolvedVulnerabilities.moderate, count);
    assert.equal(review.deployGatePassed, true);
    assert.deepEqual(review.remediations, []);
  }
});

test('multiple affected versions of high or critical advisories still block deployment', () => {
  for (const severity of ['high', 'critical']) {
    const registry = report([
      {
        ...finding,
        severity,
        github_advisory_id: 'GHSA-another-advisory',
        findings: [{ version: '1.0.0' }, { version: '2.0.0' }],
      },
    ]);
    registry.metadata.vulnerabilities[severity] = 2;
    const review = reviewDependencyAudit(registry);
    assert.equal(review.unresolvedVulnerabilities[severity], 2);
    assert.equal(review.deployGatePassed, false);
  }
});

test('verified patch accounting uses the same units as the registry summary', () => {
  const registry = report([{ ...finding, findings: [{ version: '3.0.3' }, { version: '3.0.3' }] }]);
  registry.metadata.vulnerabilities.high = 2;
  const review = reviewDependencyAudit(registry, () => ({ advisoryId }));
  assert.equal(review.vulnerabilities.high, 2);
  assert.equal(review.unresolvedVulnerabilities.high, 0);
  assert.equal(review.remediations.length, 1);
  assert.equal(review.deployGatePassed, true);
});

test('unexplained totals and malformed advisory records cannot pass the gate', () => {
  for (const count of [-1, 0, 2, 0.5, '1', undefined]) {
    const registry = report([finding]);
    registry.metadata.vulnerabilities.high = count;
    assert.throws(() => reviewDependencyAudit(registry), /counts are inconsistent for high/);
  }
  for (const advisory of [
    { ...finding, severity: 'unknown' },
    { ...finding, findings: [] },
    { ...finding, findings: [null] },
    { ...finding, findings: [{ version: 3 }] },
  ]) {
    const registry = report([]);
    registry.advisories['1'] = advisory;
    assert.throws(() => reviewDependencyAudit(registry), /Registry advisory .* invalid/);
  }
});

test('a clean registry response passes without applying any exception', () => {
  const review = reviewDependencyAudit(report([]));
  assert.equal(review.deployGatePassed, true);
  assert.deepEqual(review.remediations, []);
});

test('Istanbul still loads YAML configurations through the replacement dependency', async () => {
  let require = createRequire(new URL('../backend/package.json', import.meta.url));
  for (const name of [
    'jest',
    '@jest/core',
    '@jest/transform',
    'babel-plugin-istanbul',
    '@istanbuljs/load-nyc-config',
  ])
    require = createRequire(require.resolve(`${name}/package.json`));
  assert.equal(require('js-yaml/package.json').version, '4.3.2');
  const directory = mkdtempSync(join(tmpdir(), 'assessment-nyc-'));
  try {
    writeFileSync(join(directory, 'package.json'), '{}');
    writeFileSync(join(directory, '.nycrc.yaml'), 'all: true\ninclude:\n  - src/**/*.ts\n');
    const config = await require('./').loadNycConfig({ cwd: directory });
    assert.equal(config.all, true);
    assert.deepEqual(config.include, ['src/**/*.ts']);
  } finally {
    assert.equal(dirname(directory), resolve(tmpdir()));
    rmSync(directory, { recursive: true, force: true });
  }
});
