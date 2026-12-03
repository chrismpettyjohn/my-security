import {createHash} from 'node:crypto';

let cached: Promise<string> | undefined;

async function build(): Promise<string> {
  const out = await Bun.build({entrypoints: [`${import.meta.dir}/agent.ts`], target: 'bun', minify: false});
  if (!out.success || !out.outputs[0]) throw new Error(`Bridge bundle failed: ${out.logs.map(l => l.message).join('; ')}`);
  return out.outputs[0].text();
}

export function agentSource(): Promise<string> {
  cached ??= build().catch(e => {
    cached = undefined;
    throw e;
  });
  return cached;
}

export const agentVersion = async () =>
  createHash('sha256')
    .update(await agentSource())
    .digest('hex')
    .slice(0, 12);
