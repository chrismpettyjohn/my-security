import {blinkTarget} from './sync-rule';
import {HttpError, request} from './http';
import {BlinkClient} from './blink.client';
import {SimplisafeEvents, type SimplisafeEvent} from './simplisafe.events';
import {SimplisafeClient, USER_AGENT, type SimplisafeSystem} from './simplisafe.client';
import {
  errorMessage,
  type BridgeAction,
  type BridgeConfig,
  type BridgeSyncInput,
  type BridgeSyncResult,
  type CommandResultCode,
  type SimplisafeState,
} from '@security/shared';

export const BRIDGE_VERSION = 4;
const DEFAULT_POLL_MS = 10_000;
const FAST_MS = 1_000;
const SIMPLISAFE_FAST_MS = 8_000;
const BLINK_FAST_MS = 20_000;

type Command = BridgeSyncResult['commands'][number];
type Log = (message: string) => void;

export interface RunnerOptions {
  apiUrl: string;
  token: string;
  hostname: string;
  log?: Log;
  onBridgeVersion?: (version: string | null) => void;
}

export class BridgeRunner {
  private config: BridgeConfig = {syncEnabled: false, simplisafeSystemId: null, syncedNetworkIds: [], pollMs: DEFAULT_POLL_MS};
  private simplisafe: {client: SimplisafeClient; version: number} | null = null;
  private blink: {client: BlinkClient; version: number} | null = null;
  private commands: Command[] = [];
  private actions: BridgeAction[] = [];
  private commandResults: BridgeSyncInput['commandResults'] = [];
  private report: Pick<BridgeSyncInput, 'simplisafe' | 'blink'> = {};
  private lastSimplisafe = new Map<string, SimplisafeState>();
  private tokenRejected = false;
  private events: SimplisafeEvents | null = null;
  private simplisafeFastUntil = 0;
  private blinkFastUntil = 0;
  private blinkExpected = new Map<string, boolean>();
  private wakeRequested = false;
  private wakeUp: (() => void) | null = null;
  private readonly log: Log;

  constructor(private readonly options: RunnerOptions) {
    this.log = options.log ?? (m => console.log(new Date().toISOString(), m));
  }

  async tick(): Promise<number> {
    this.wakeRequested = false;
    await this.runCommands();
    await this.poll();
    await this.sync();
    const now = Date.now();
    if (this.blinkExpected.size === 0) this.blinkFastUntil = 0;
    const fast = this.commands.length > 0 || now < this.simplisafeFastUntil || now < this.blinkFastUntil;
    if (!fast) this.blinkExpected.clear();
    return fast ? FAST_MS : this.config.pollMs;
  }

  sleep(ms: number): Promise<void> {
    if (this.wakeRequested) return Promise.resolve();
    return new Promise(resolve => {
      const timer = setTimeout(done, ms);
      function done() {
        clearTimeout(timer);
        resolve();
      }
      this.wakeUp = () => {
        this.wakeUp = null;
        done();
      };
    });
  }

  private wake() {
    this.wakeRequested = true;
    this.wakeUp?.();
  }

  private onSimplisafeEvent(event: SimplisafeEvent) {
    this.log(`SimpliSafe event ${event.cid} on ${event.systemId}${event.info ? `: ${event.info}` : ''}`);
    this.simplisafeFastUntil = Date.now() + SIMPLISAFE_FAST_MS;
    this.wake();
  }

  private async runCommands() {
    const queue = this.commands;
    this.commands = [];
    for (const command of queue) {
      try {
        const result = await this.execute(command);
        this.commandResults.push({id: command.id, ok: true, ...(result ? {result} : {})});
      } catch (e) {
        this.log(`Command ${command.kind} failed: ${errorMessage(e)}`);
        this.commandResults.push({id: command.id, ok: false, error: errorMessage(e)});
      }
    }
  }

  private async execute(command: Command): Promise<CommandResultCode | void> {
    switch (command.kind) {
      case 'blink_login': {
        if (!this.blink) throw new Error('Blink linking was not started');
        const result = await this.blink.client.login(command.email, command.password);
        if (result === 'two_factor_required') {
          this.log('Blink sent a verification code');
          return 'two_factor_required';
        }
        this.log('Blink linked');
        return;
      }
      case 'blink_2fa':
        if (!this.blink) throw new Error('Blink linking was not started');
        await this.blink.client.verifyTwoFactor(command.code);
        this.log('Blink linked');
        return;
      case 'simplisafe_login': {
        if (!this.simplisafe) throw new Error('SimpliSafe linking was not started');
        const result = await this.simplisafe.client.login(command.email, command.password);
        if (result === 'two_factor_required') {
          this.log('SimpliSafe sent a verification code');
          return 'two_factor_required';
        }
        this.lastSimplisafe.clear();
        this.log('SimpliSafe linked');
        return;
      }
      case 'simplisafe_2fa':
        if (!this.simplisafe) throw new Error('SimpliSafe linking was not started');
        await this.simplisafe.client.verifyTwoFactor(command.code);
        this.lastSimplisafe.clear();
        this.log('SimpliSafe linked');
        return;
      case 'simplisafe_code': {
        if (!this.simplisafe) throw new Error('SimpliSafe linking was not started');
        await this.simplisafe.client.exchangeCode(command.code, command.verifier);
        this.lastSimplisafe.clear();
        this.log('SimpliSafe linked');
        return;
      }
      case 'simplisafe_set_state':
        if (!this.simplisafe?.client.linked) throw new Error('SimpliSafe is not linked');
        await this.simplisafe.client.setState(command.systemId, command.state);
        this.simplisafeFastUntil = Date.now() + SIMPLISAFE_FAST_MS;
        this.log(`SimpliSafe set to ${command.state}`);
        return;
      case 'blink_set_armed': {
        if (!this.blink?.client.linked) throw new Error('Blink is not linked');
        const action = await this.applyBlink(command.networkId, command.armed, {commandId: command.id});
        if (!action.ok) throw new Error(action.error);
        return;
      }
      default:
        throw new Error(`This bridge does not support "${(command as {kind: string}).kind}". Reinstall the bridge from Settings to update it.`);
    }
  }

  private async applyBlink(networkId: string, armed: boolean, extra: Pick<BridgeAction, 'trigger' | 'commandId'>): Promise<BridgeAction> {
    const started = Date.now();
    let error: string | undefined;
    try {
      await this.blink!.client.setArmed(networkId, armed);
      this.blinkExpected.set(networkId, armed);
      this.blinkFastUntil = Date.now() + BLINK_FAST_MS;
    } catch (e) {
      error = errorMessage(e);
    }
    const action: BridgeAction = {
      at: new Date().toISOString(),
      networkId,
      action: armed ? 'arm' : 'disarm',
      ok: error === undefined,
      ...(error === undefined ? {} : {error}),
      latencyMs: Date.now() - started,
      ...extra,
    };
    this.actions.push(action);
    this.log(`Blink ${action.action} network ${networkId}: ${action.ok ? 'ok' : `FAILED (${error})`}`);
    return action;
  }

  private async poll() {
    this.report = {};
    const systems = await this.pollSimplisafe();
    if (systems) await this.applySyncRule(systems);
    await this.pollBlink();
  }

  private async pollSimplisafe(): Promise<SimplisafeSystem[] | null> {
    const ss = this.simplisafe?.client;
    if (!ss?.linked) return null;
    try {
      const systems = await ss.listSystems();
      this.report.simplisafe = {ok: true, systems, tokens: ss.takeRotatedTokens()};
      return systems;
    } catch (e) {
      this.report.simplisafe = {ok: false, error: errorMessage(e), systems: [], tokens: ss.takeRotatedTokens()};
      return null;
    }
  }

  private async pollBlink() {
    const blink = this.blink?.client;
    if (!blink?.linked) return;
    try {
      const networks = await blink.listNetworks();
      for (const n of networks) if (this.blinkExpected.get(n.id) === n.armed) this.blinkExpected.delete(n.id);
      this.report.blink = {ok: true, networks, tokens: blink.takeRotatedTokens()};
    } catch (e) {
      this.report.blink = {ok: false, error: errorMessage(e), networks: [], tokens: blink.takeRotatedTokens()};
    }
  }

  private async applySyncRule(systems: SimplisafeSystem[]) {
    const watched = systems.find(s => s.id === this.config.simplisafeSystemId) ?? systems[0];
    for (const s of systems) {
      const previous = this.lastSimplisafe.get(s.id);
      this.lastSimplisafe.set(s.id, s.state);
      if (s !== watched || !this.config.syncEnabled || !this.blink?.client.linked) continue;
      const target = blinkTarget(previous, s.state);
      if (!target) continue;
      this.log(
        `SimpliSafe ${previous} → ${s.state}; ${target === 'armed' ? 'arming' : 'disarming'} ${this.config.syncedNetworkIds.length} Blink network(s)`,
      );
      await Promise.all(this.config.syncedNetworkIds.map(id => this.applyBlink(id, target === 'armed', {trigger: {systemId: s.id, state: s.state}})));
    }
  }

  private async sync() {
    const body: BridgeSyncInput = {
      hostname: this.options.hostname,
      version: BRIDGE_VERSION,
      credVersions: {simplisafe: this.simplisafe?.version ?? null, blink: this.blink?.version ?? null},
      ...this.report,
      actions: this.actions,
      commandResults: this.commandResults,
    };
    let result: BridgeSyncResult;
    try {
      result = await request<BridgeSyncResult>(
        'Sync',
        `${this.options.apiUrl}/bridge/sync`,
        {
          method: 'POST',
          headers: {authorization: `Bearer ${this.options.token}`, 'content-type': 'application/json'},
          body: JSON.stringify(body),
        },
        res => res.ok && this.options.onBridgeVersion?.(res.headers.get('x-bridge-version')),
      );
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) {
        if (!this.tokenRejected) this.log('Bridge token was rejected. It may have been removed in Settings. Reinstall with a new token.');
        this.tokenRejected = true;
        return;
      }
      throw e;
    }
    this.tokenRejected = false;
    this.actions = this.actions.filter(a => !body.actions.includes(a));
    this.commandResults = this.commandResults.filter(r => !body.commandResults.includes(r));
    this.apply(result);
  }

  private apply(result: BridgeSyncResult) {
    this.config = result.config;
    const {simplisafe, blink} = result.credentials;
    if (simplisafe === null) {
      if (this.simplisafe) this.log('SimpliSafe unlinked');
      this.simplisafe = null;
      this.lastSimplisafe.clear();
      this.events?.stop();
      this.events = null;
    } else if (simplisafe) {
      const client = new SimplisafeClient(simplisafe);
      this.simplisafe = {client, version: simplisafe.version};
      this.lastSimplisafe.clear();
      this.events?.stop();
      this.events = client.linked
        ? new SimplisafeEvents(
            () => client.eventAuth(),
            e => this.onSimplisafeEvent(e),
            this.log,
            USER_AGENT,
          )
        : null;
    }
    if (blink === null) {
      if (this.blink) this.log('Blink unlinked');
      this.blink = null;
    } else if (blink) {
      this.blink = {client: new BlinkClient(blink), version: blink.version};
    }
    this.commands.push(...result.commands);
  }
}
