export type Handler = (url: string, init: RequestInit) => unknown;

export const reply = (body: unknown, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});

export interface Call {
  url: string;
  method: string;
  body: Record<string, unknown> | null;
  headers: Record<string, string>;
}

export function stubFetch(handler: Handler): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({
      url,
      method: init.method ?? 'GET',
      body: typeof init.body === 'string' && init.body ? JSON.parse(init.body) : null,
      headers: (init.headers ?? {}) as Record<string, string>,
    });
    const out = await handler(url, init);
    return out instanceof Response ? out : reply(out ?? {});
  }) as typeof fetch;
  return calls;
}
