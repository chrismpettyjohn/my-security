import {startAgent} from '@ex-operato/bridge-kit';
import {BRIDGE_VERSION, BridgeRunner} from './runner';

const agent = await startAgent({name: 'Security bridge', version: BRIDGE_VERSION, agentFile: 'agent.js'});
const runner = new BridgeRunner(agent);
await agent.run(() => runner.tick());
