import { X509Certificate } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Railway supplies secrets as variables. Materialize only the files required by
// existing adapters, in a process-private directory. Never print their contents.
export function prepareRuntimeFiles(env = process.env, workload = 'api') {
  const judgeSecrets = [
    'TESTCASE_KEYRING_BASE64',
    'SANDBOX_CA_BASE64',
    'SANDBOX_CERT_BASE64',
    'SANDBOX_KEY_BASE64',
  ];
  if (workload !== 'judge' && judgeSecrets.some((key) => env[key]))
    throw new Error('Judge secrets are only permitted in the judge worker.');
  let directory;
  const secretFile = (name, content) => {
    directory ??= mkdtempSync(join(tmpdir(), 'assessment-runtime-'));
    const path = join(directory, name);
    writeFileSync(path, content, { mode: 0o600, flag: 'wx' });
    return path;
  };
  if (env.DATABASE_TLS_CA_BASE64) {
    const pem = Buffer.from(env.DATABASE_TLS_CA_BASE64, 'base64').toString('utf8');
    if (!new X509Certificate(pem).ca) throw new Error('Database trust anchor must be a CA.');
    const path = secretFile('postgres-ca.crt', pem);
    for (const key of [
      'DATABASE_URL',
      'ADMIN_DATABASE_URL',
      'DATABASE_MAINTENANCE_URL',
      'DATABASE_JUDGE_URL',
    ]) {
      if (!env[key]) continue;
      const url = new URL(env[key]);
      if (url.protocol !== 'postgresql:') throw new Error('Invalid database protocol.');
      url.searchParams.set('sslmode', 'verify-full');
      url.searchParams.set('sslrootcert', path);
      env[key] = url.toString();
    }
    delete env.DATABASE_TLS_CA_BASE64;
  }
  if (env.QUESTION_KEYRING_BASE64) {
    const json = Buffer.from(env.QUESTION_KEYRING_BASE64, 'base64').toString('utf8');
    const keyring = JSON.parse(json);
    if (
      !Array.isArray(keyring.keys) ||
      keyring.keys.some((key) => !['PUBLIC', 'HIDDEN'].includes(key.dataClass))
    )
      throw new Error('Invalid administration question keyring.');
    env.QUESTION_KEYRING_FILE = secretFile('question-keyring.json', json);
    delete env.QUESTION_KEYRING_BASE64;
  }
  if (env.TESTCASE_KEYRING_BASE64) {
    const json = Buffer.from(env.TESTCASE_KEYRING_BASE64, 'base64').toString('utf8');
    const keyring = JSON.parse(json);
    const classes = ['PUBLIC', 'HIDDEN', 'DIAGNOSTICS'];
    if (
      !Array.isArray(keyring.keys) ||
      keyring.keys.length > 100 ||
      keyring.keys.some((key) => !key || !classes.includes(key.dataClass)) ||
      classes.some((kind) => !keyring.keys.some((key) => key.dataClass === kind))
    )
      throw new Error('A complete judge testcase keyring is required.');
    // TestcaseKeyring validates IDs, historical keys and AES material at worker startup.
    env.TESTCASE_KEYRING_FILE = secretFile('testcase-keyring.json', json);
    delete env.TESTCASE_KEYRING_BASE64;
  }
  for (const [variable, target, filename] of [
    ['SANDBOX_CA_BASE64', 'SANDBOX_CA_FILE', 'sandbox-ca.pem'],
    ['SANDBOX_CERT_BASE64', 'SANDBOX_CERT_FILE', 'judge-client.pem'],
    ['SANDBOX_KEY_BASE64', 'SANDBOX_KEY_FILE', 'judge-client-key.pem'],
  ]) {
    if (!env[variable]) continue;
    // The mTLS client validates the certificate chain and key when it connects.
    env[target] = secretFile(filename, Buffer.from(env[variable], 'base64'));
    delete env[variable];
  }
  if (env.SANDBOX_TOOLCHAIN_CATALOG_BASE64) {
    const json = Buffer.from(env.SANDBOX_TOOLCHAIN_CATALOG_BASE64, 'base64').toString('utf8');
    const catalog = JSON.parse(json);
    // ToolchainCatalog performs the complete runtime-family/schema validation.
    // Reject floating or incomplete image metadata before materializing the file.
    if (
      !Array.isArray(catalog.toolchains) ||
      catalog.toolchains.length < 3 ||
      catalog.toolchains.length > 20 ||
      catalog.toolchains.some(
        (entry) =>
          !entry ||
          !/^[a-z0-9-]{1,128}$/.test(entry.id ?? '') ||
          !/^(?:[a-z0-9./:_-]+@)?sha256:[a-f0-9]{64}$/.test(entry.image ?? ''),
      ) ||
      ['PYTHON', 'JAVA', 'CPP'].some(
        (language) => !catalog.toolchains.some((entry) => entry.language === language),
      )
    )
      throw new Error('A complete, pinned toolchain catalog is required.');
    env.SANDBOX_TOOLCHAIN_CATALOG = secretFile('toolchains.json', json);
    delete env.SANDBOX_TOOLCHAIN_CATALOG_BASE64;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const entry = process.argv[2];
  if (
    !['dist/main.js', 'dist/workers/outbox/main.js', 'dist/workers/judge/main.js'].includes(entry)
  )
    throw new Error('Unknown production entry point.');
  prepareRuntimeFiles(process.env, entry === 'dist/workers/judge/main.js' ? 'judge' : 'api');
  await import(pathToFileURL(resolve(entry)).href);
}
