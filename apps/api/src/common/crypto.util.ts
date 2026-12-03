import {env} from '../config';
import {createSecretBox} from 'my-api-kit';

export const {encryptSecret, decryptSecret} = createSecretBox(env.encryptionKey);
