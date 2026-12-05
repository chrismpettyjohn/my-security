import {env} from '../config';
import {createSecretBox} from '@ex-operato/api-kit';

export const {encryptSecret, decryptSecret} = createSecretBox(env.encryptionKey);
