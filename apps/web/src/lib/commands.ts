import {api, nextRealtime} from './client';
import type {CommandResultCode} from '@security/shared';

const COMMAND_CHECK_MS = 5_000;
const COMMAND_TIMEOUT_MS = 3 * 60_000;

export async function runCommand(path: string, body: unknown = {}): Promise<CommandResultCode | null> {
  const {commandId} = await api<{commandId: string}>(path, {body});
  const deadline = Date.now() + COMMAND_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await nextRealtime('command', e => e.id === commandId, COMMAND_CHECK_MS);
    const c = await api<{status: string; error: string | null; result: CommandResultCode | null}>(`/commands/${commandId}`);
    if (c.status === 'done') return c.result;
    if (c.status === 'failed') throw new Error(c.error ?? 'The bridge could not complete that');
  }
  throw new Error('The bridge has not picked this up yet. It will still run when the bridge checks in.');
}
