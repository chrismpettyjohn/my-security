const TIMEOUT_MS = 15_000;

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function request<T>(label: string, url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {...init, signal: AbortSignal.timeout(TIMEOUT_MS)});
  const text = await res.text();
  if (!res.ok) throw new HttpError(res.status, `${label} failed: HTTP ${res.status} ${text.slice(0, 300)}`.trim());
  try {
    return (text ? JSON.parse(text) : {}) as T;
  } catch {
    return {} as T;
  }
}
