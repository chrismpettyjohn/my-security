import {copyFileSync, renameSync} from 'node:fs';

// The bridge updates itself in place: PID 1 stays a small supervisor that runs the agent as a child process.
// When the API advertises a different x-bridge-version, the child exits with UPDATE_EXIT, the supervisor
// replaces the agent file and starts it again. The container, its restart policy and anything the user has
// wrapped around it never see a stop. A new version that crashes right away is rolled back.
const UPDATE_EXIT = 75;
const ROLLBACK_WINDOW_MS = 2 * 60_000;
const RETRY_MS = 15 * 60_000;
const DOWNLOAD_TIMEOUT_MS = 30_000;
const SIGNALS = ['SIGTERM', 'SIGINT', 'SIGHUP'] as const;

type Log = (message: string) => void;
const env = (name: string) => process.env[name]?.trim() || undefined;
const SELF = Bun.main;
export const AUTO_UPDATE = env('BRIDGE_AUTO_UPDATE') === '1';
const IS_WORKER = env('BRIDGE_WORKER') === '1';

export const versionOf = (bytes: ArrayBuffer | Uint8Array) => new Bun.CryptoHasher('sha256').update(bytes).digest('hex').slice(0, 12);
const fileVersion = async () => versionOf(await Bun.file(SELF).arrayBuffer());
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function superviseIfEnabled(opts: {agentUrl: string; log: Log}): Promise<void> {
  if (!AUTO_UPDATE || IS_WORKER) return;
  const {agentUrl, log} = opts;
  let child: ReturnType<typeof Bun.spawn> | undefined;
  let stopping = false;
  for (const sig of SIGNALS)
    process.on(sig, () => {
      stopping = true;
      child?.kill(sig);
    });

  let skip: string | undefined;
  let backoff = false;
  let updatedAt = 0;
  for (;;) {
    child = Bun.spawn([process.execPath, SELF], {
      env: {...process.env, BRIDGE_WORKER: '1', BRIDGE_SKIP_VERSION: skip ?? '', BRIDGE_UPDATE_BACKOFF: backoff ? '1' : ''},
      stdio: ['inherit', 'inherit', 'inherit'],
    });
    const code = await child.exited;
    if (stopping) process.exit(code);

    if (code !== UPDATE_EXIT) {
      if (Date.now() - updatedAt < ROLLBACK_WINDOW_MS) {
        const bad = await fileVersion().catch(() => undefined);
        try {
          renameSync(`${SELF}.prev`, SELF);
          log(`Bridge ${bad} exited with code ${code} right after updating; rolled back`);
          skip = bad;
          updatedAt = 0;
          continue;
        } catch {}
      }
      process.exit(code);
    }

    try {
      const res = await fetch(agentUrl, {cache: 'no-store', signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)});
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (!bytes.length) throw new Error('empty download');
      await Bun.write(`${SELF}.next`, bytes);
      copyFileSync(SELF, `${SELF}.prev`);
      renameSync(`${SELF}.next`, SELF);
      log(`Bridge updated to ${versionOf(bytes)}`);
      updatedAt = Date.now();
      backoff = false;
    } catch (e) {
      log(`Bridge update failed, keeping the current version for now: ${errMsg(e)}`);
      backoff = true;
    }
  }
}

export async function updateChecker(log: Log): Promise<(latest: string | null) => void> {
  if (!AUTO_UPDATE || !IS_WORKER) return () => {};
  const current = await fileVersion();
  const startedAt = Date.now();
  return latest => {
    if (!latest || latest === current || latest === env('BRIDGE_SKIP_VERSION')) return;
    if (env('BRIDGE_UPDATE_BACKOFF') && Date.now() - startedAt < RETRY_MS) return;
    log(`Bridge ${latest} is available (running ${current}); updating`);
    process.exit(UPDATE_EXIT);
  };
}
