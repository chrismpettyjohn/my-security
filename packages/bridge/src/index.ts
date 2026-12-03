import {createHash} from 'node:crypto';
import {readdir, stat} from 'node:fs/promises';

const ENTRY = `${import.meta.dir}/agent.ts`;
const WATCH_DIRS = [import.meta.dir, `${import.meta.dir}/../../shared/src`];
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

let cached: {key: string; source: Promise<string>} | undefined;

async function build(): Promise<string> {
  const out = await Bun.build({entrypoints: [ENTRY], target: 'bun', minify: false});
  if (!out.success || !out.outputs[0]) throw new Error(`Bridge bundle failed: ${out.logs.map(l => l.message).join('; ')}`);
  return out.outputs[0].text();
}

async function sourceKey(): Promise<string> {
  if (IS_PRODUCTION) return '';
  const parts: string[] = [];
  for (const dir of WATCH_DIRS) {
    const files = await readdir(dir, {recursive: true}).catch(() => []);
    for (const f of files.sort()) {
      const s = await stat(`${dir}/${f}`).catch(() => null);
      if (s?.isFile()) parts.push(`${dir}/${f}:${s.mtimeMs}:${s.size}`);
    }
  }
  return parts.join('|');
}

export async function agentSource(): Promise<string> {
  const key = await sourceKey();
  if (cached?.key !== key) {
    const source = build().catch(e => {
      if (cached?.source === source) cached = undefined;
      throw e;
    });
    cached = {key, source};
  }
  return cached.source;
}

export const agentVersion = async () =>
  createHash('sha256')
    .update(await agentSource())
    .digest('hex')
    .slice(0, 12);
