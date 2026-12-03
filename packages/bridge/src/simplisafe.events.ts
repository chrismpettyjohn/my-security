import {errorMessage} from '@security/shared';

const URL = 'wss://socketlink.prd.aser.simplisafe.com';
const SILENCE_MS = 5 * 60_000;
const PING_MS = 25_000;
const STABLE_MS = 60_000;
const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 60_000;

export interface SimplisafeEventAuth {
  token: string;
  userId: string;
}

export interface SimplisafeEvent {
  systemId: string;
  cid: number;
  info: string;
}

type Log = (message: string) => void;

export class SimplisafeEvents {
  private ws: WebSocket | null = null;
  private stopped = false;
  private retryMs = RETRY_MIN_MS;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private silenceTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private connected = false;
  private openedAt = 0;

  constructor(
    private readonly auth: () => Promise<SimplisafeEventAuth>,
    private readonly onEvent: (event: SimplisafeEvent) => void,
    private readonly log: Log,
    private readonly userAgent: string,
  ) {
    void this.connect();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    clearTimeout(this.silenceTimer);
    clearInterval(this.pingTimer);
    this.ws?.close();
    this.ws = null;
  }

  private async connect() {
    if (this.stopped) return;
    let auth: SimplisafeEventAuth;
    try {
      auth = await this.auth();
    } catch (e) {
      this.log(`SimpliSafe live events: could not authenticate (${errorMessage(e)})`);
      return this.retry();
    }
    if (this.stopped) return;

    const ws = new WebSocket(URL);
    this.ws = ws;

    ws.addEventListener('open', () => {
      const now = new Date();
      ws.send(
        JSON.stringify({
          datacontenttype: 'application/json',
          type: 'com.simplisafe.connection.identify',
          time: now.toISOString(),
          id: `ts:${now.getTime()}`,
          specversion: '1.0',
          source: this.userAgent,
          data: {auth: {schema: 'bearer', token: auth.token}, join: [`uid:${auth.userId}`]},
        }),
      );
      this.connected = true;
      this.openedAt = Date.now();
      this.log('SimpliSafe live events connected');
      this.resetSilence();
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => ws.readyState === WebSocket.OPEN && (ws as WebSocket & {ping(): void}).ping(), PING_MS);
    });

    ws.addEventListener('message', e => {
      this.resetSilence();
      const msg = parseMessage(e.data);
      if (msg?.type === 'com.simplisafe.service.error') this.log(`SimpliSafe live events error: ${msg.data?.message ?? 'unknown'}`);
      const event = msg && toEvent(msg);
      if (event) this.onEvent(event);
    });

    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.connected) this.log('SimpliSafe live events disconnected');
      this.connected = false;
      if (Date.now() - this.openedAt > STABLE_MS) this.retryMs = RETRY_MIN_MS;
      clearTimeout(this.silenceTimer);
      clearInterval(this.pingTimer);
      this.retry();
    });

    ws.addEventListener('error', () => ws.close());
  }

  private resetSilence() {
    clearTimeout(this.silenceTimer);
    this.silenceTimer = setTimeout(() => this.ws?.close(), SILENCE_MS);
  }

  private retry() {
    if (this.stopped) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.connect(), this.retryMs);
    this.retryMs = Math.min(RETRY_MAX_MS, this.retryMs * 2);
  }
}

interface Message {
  type?: string;
  data?: {sid?: number | string; eventCid?: number; info?: string; message?: string};
}

function parseMessage(raw: unknown): Message | null {
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as Message;
  } catch {
    return null;
  }
}

function toEvent(msg: Message): SimplisafeEvent | null {
  if (msg.type !== 'com.simplisafe.event.standard' || msg.data?.sid === undefined) return null;
  return {systemId: String(msg.data.sid), cid: Number(msg.data.eventCid), info: msg.data.info ?? ''};
}
