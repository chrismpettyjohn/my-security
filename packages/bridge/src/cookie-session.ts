import {errorMessage} from '@security/shared';

const TIMEOUT_MS = 15_000;

export interface BrowseInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

export const isRedirect = (status: number) => status >= 300 && status < 400;

function isExpiry(attr: string) {
  const [key, value = ''] = attr.split('=');
  if (key!.toLowerCase() === 'max-age') return Number(value) <= 0;
  if (key!.toLowerCase() === 'expires') return Date.parse(value) <= Date.now();
  return false;
}

export class CookieSession {
  private cookies = new Map<string, string>();

  constructor(
    private readonly label: string,
    private readonly userAgent: string,
  ) {}

  async fetch(url: string, init: BrowseInit = {}): Promise<Response> {
    const cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {'User-Agent': this.userAgent, ...init.headers, ...(cookie ? {Cookie: cookie} : {})},
      });
    } catch (e) {
      throw new Error(`${this.label} sign-in request failed: ${errorMessage(e)}`);
    }
    for (const c of res.headers.getSetCookie()) {
      const [pair, ...attrs] = c.split(';');
      const i = pair!.indexOf('=');
      if (i <= 0) continue;
      const name = pair!.slice(0, i).trim();
      const value = pair!.slice(i + 1).trim();
      if (!value || attrs.some(a => isExpiry(a.trim()))) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return res;
  }
}
