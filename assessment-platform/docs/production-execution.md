# Production code execution

`EXECUTION_ENABLED=true` only enables admission checks. A separate judge worker must advertise
a recent heartbeat covering the exact toolchain IDs assigned to the student's attempt. The
worker must have working database, Redis, testcase encryption keys and sandbox connectivity.
Changing the flag alone cannot bring an offline judge online.

## Deployed topology

The student Vercel site proxies requests to the Railway `api` service. The API writes submissions
and transactional outbox events. `maintenance` dispatches those events to Redis, and the separate
Railway `judge` service evaluates them through a private, mutually authenticated sandbox broker.
Student code executes in per-job gVisor containers on an always-on Railway Sandbox VM.

The sandbox VM has two vCPUs, 4 GB RAM and `idleTimeoutMinutes=0`. Its broker and independent
reaper use Docker restart policies. It has no public application domain. The current worker
allows one public run and one hidden evaluation concurrently, matching the broker's capacity
of two. This is a functional deployment; larger simultaneous cohorts require measured capacity
planning and additional runner capacity.

The VM uses verified gVisor `release-20261207.4`, SHA-256
`22d81b723a1be7c99c40fb0a569f981f85159d6d4e57d1d41bca8e5206d9a8c4`.
The Docker `runsc` runtime uses `--platform=ptrace`: an inherited Railway seccomp notification
listener prevents the default `systrap` mode from starting. The gVisor Sentry/gofer sidecar
binaries must be installed beside `runsc`. Do not replace gVisor with ordinary Docker execution.
The configured compiler image digests are unchanged from the production question templates.

## Worker configuration

The judge starts with:

```sh
node scripts/production-runtime.mjs dist/workers/judge/main.js
```

| Variable                                                                                   | Purpose                                                                                               |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `DATABASE_JUDGE_URL`                                                                       | Separate `assessment_runtime_judge` login inheriting only `assessment_judge` privileges.              |
| `DATABASE_TLS_CA_BASE64`                                                                   | PostgreSQL CA; the launcher enforces certificate and hostname verification.                           |
| `REDIS_QUEUE_URL`, `JUDGE_QUEUE_PREFIX`                                                    | Must match the API and maintenance service exactly.                                                   |
| `SANDBOX_RUNTIME`                                                                          | `gvisor`.                                                                                             |
| `SANDBOX_BROKER_URL`                                                                       | HTTPS URL using the VM's assigned private DNS name and port 9443.                                     |
| `SANDBOX_CA_BASE64`, `SANDBOX_CERT_BASE64`, `SANDBOX_KEY_BASE64`                           | Dedicated worker mTLS credentials. The server certificate must include the assigned private DNS name. |
| `TESTCASE_KEYRING_BASE64`                                                                  | Full production keyring, including historical keys and the diagnostics key.                           |
| `PUBLIC_TESTCASE_KMS_KEY_ID`, `HIDDEN_TESTCASE_KMS_KEY_ID`, `JUDGE_DIAGNOSTICS_KMS_KEY_ID` | Active IDs matching the keyring.                                                                      |
| `SANDBOX_TOOLCHAIN_CATALOG_BASE64`                                                         | Approved catalog matching all published question template IDs and image digests.                      |
| `JUDGE_PUBLIC_CONCURRENCY`, `JUDGE_CONCURRENCY`                                            | Currently `1` each.                                                                                   |

The launcher writes base64 file variables into a private temporary directory with mode 0600
and removes their encoded values from the process environment. API and maintenance entrypoints
reject judge-only key variables. They must never receive the hidden/diagnostics keyring or
sandbox client key. Keep `admin-api` execution disabled; administration does not execute code.

## Verification and recovery

The [real judge gate](judge-test-gate.md) passed all 16 tests on 2026-12-17 with the production
compiler digests and runtime. It covers compilation, runtime errors, CPU/wall, memory/output and
process limits, denied networking, nonroot/read-only execution, secret/socket isolation,
question adapters, private grading, HTTP/outbox/Redis processing and worker crash recovery.

Live verification through the student Vercel proxy also passed for Python, Java and C++:
public runs and hidden submissions completed with accepted verdicts, and final snapshots
produced complete 10/10 results. A separate browser test clicked the actual Run Code and
Submit Solution buttons, verified accepted results, and finalized the assessment. All four
verification accounts were then disabled, and their assessment/question were cancelled/archived.

Check `/api/v1/health/ready` through the student site. Database, queue and execution should all
be `READY`; an active attempt should return `capabilities.executionAvailable=true`. Check
`judge.ready` and recent `judge_worker_heartbeats` if the UI reports an offline judge. A heartbeat
expires after 30 seconds, so a stopped broker or worker automatically removes availability.

A validated runner disk checkpoint is kept in the same Railway environment for recovery.
Creating a replacement VM assigns a new private DNS name: issue its server certificate on the
runner, update the worker's broker URL, and verify mTLS and all toolchain digests before enabling
admission. Preserve the full testcase keyring; replacing keys makes existing published cases
unreadable. Credentials and deployment-specific identifiers live only in ignored local
production records and Railway variables.

The TLS certificates issued on 2026-12-17 last one year. Renew server/client certificates and
update the broker fingerprint allowlist before expiration. Creating a worker key locally and
signing only its public CSR on the runner avoids exporting the runner's CA private key.
