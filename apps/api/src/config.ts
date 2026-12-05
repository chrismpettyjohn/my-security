import {kitOptionsFromEnv, readKitEnv} from '@ex-operato/api-kit';

export const env = readKitEnv({port: 3001, webUrl: 'http://localhost:5174'});
export const kitOptions = kitOptionsFromEnv(env, 'MySecurity', {embedColor: 0x28b446});
export const BRIDGE_OFFLINE_CHECKS_DISABLED = !env.isProduction && process.env.DISABLE_BRIDGE_OFFLINE_CHECKS === 'true';
