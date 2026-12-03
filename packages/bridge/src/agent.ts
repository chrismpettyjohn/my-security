import {hostname} from 'node:os';
import {errorMessage} from '@security/shared';
import {BRIDGE_VERSION, BridgeRunner} from './runner';
import {superviseIfEnabled, updateChecker} from './self-update';

const env = (name: string) => process.env[name]?.trim() || undefined;
const LOCALHOST_ALIAS = env('LOCALHOST_ALIAS');
const reachable = (url: string) => (LOCALHOST_ALIAS ? url.replace(/^(https?:\/\/)(localhost|127\.0\.0\.1)(?=[:/]|$)/i, `$1${LOCALHOST_ALIAS}`) : url);
const API_URL = env('API_URL') && reachable(env('API_URL')!.replace(/\/$/, ''));
const TOKEN = env('BRIDGE_TOKEN');
const HOSTNAME = env('BRIDGE_HOSTNAME') ?? hostname();

if (!API_URL || !TOKEN) {
  console.error('API_URL and BRIDGE_TOKEN are required');
  process.exit(1);
}

const log = (message: string) => console.log(new Date().toISOString(), message);
await superviseIfEnabled({agentUrl: `${API_URL}/bridge/agent.js`, log});
const onBridgeVersion = await updateChecker(log);
const runner = new BridgeRunner({apiUrl: API_URL, token: TOKEN, hostname: HOSTNAME, log, onBridgeVersion});

log(`Security bridge v${BRIDGE_VERSION} on ${HOSTNAME} → ${API_URL}`);
for (;;) {
  let wait = 10_000;
  try {
    wait = await runner.tick();
  } catch (e) {
    log(errorMessage(e));
  }
  await runner.sleep(wait);
}
