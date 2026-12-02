import {BlinkClient} from './blink';
import {blinkTarget} from './sync-rule';
import {errorMessage, HttpError, request} from './http';
import {SimplisafeClient, type SimplisafeSystem} from './simplisafe';
import type {BridgeAction, BridgeConfig, BridgeSyncInput, BridgeSyncResult, SimplisafeState} from '@security/shared';

export const BRIDGE_VERSION = 1;
const DEFAULT_POLL_MS = 10_000;
const FOLLOW_UP_MS = 1_500;

type Command = BridgeSyncResult['commands'][number];
type Log = (message: string) => void;

export interface RunnerOptions {
  apiUrl: string;
  token: string;
  hostname: string;
  log?: Log;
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
  private readonly log: Log;

  constructor(private readonly options: RunnerOptions) {
    this.log = options.log ?? (m => console.log(new Date().toISOString(), m));
  }

  async tick(): Promise<number> {
    const hadCommands = this.commands.length > 0;
    await this.runCommands();
    await this.poll();
    await this.sync();
    return hadCommands || this.commands.length > 0 ? FOLLOW_UP_MS : this.config.pollMs;
  }

  private async runCommands() {
    const queue = this.commands;
    this.commands = [];
    for (const command of queue) {
      try {
        await this.execute(command);
        this.commandResults.push({id: command.id, ok: true});
      } catch (e) {
        this.log(`Command ${command.kind} failed: ${errorMessage(e)}`);
        this.commandResults.push({id: command.id, ok: false, error: errorMessage(e)});
      }
    }
  }

  private async execute(command: Command) {
    switch (command.kind) {
      case 'blink_pin':
        if (!this.blink) throw new Error('Blink is not linked');
        await this.blink.client.verifyPin(command.pin);
        this.log('Blink verification PIN accepted');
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
        this.log(`SimpliSafe set to ${command.state}`);
        return;
      case 'blink_set_armed': {
        if (!this.blink) throw new Error('Blink is not linked');
        const action = await this.applyBlink(command.networkId, command.armed, {commandId: command.id});
        if (!action.ok) throw new Error(action.error);
        return;
      }
    }
  }

  private async applyBlink(networkId: string, armed: boolean, extra: Pick<BridgeAction, 'trigger' | 'commandId'>): Promise<BridgeAction> {
    const started = Date.now();
    let error: string | undefined;
    try {
      await this.blink!.client.setArmed(networkId, armed);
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
    await this.pollBlink();
    if (systems) await this.applySyncRule(systems);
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
    if (!blink) return;
    try {
      const networks = await blink.listNetworks();
      this.report.blink = {status: 'ok', networks, session: blink.takeChangedSession()};
    } catch (e) {
      const status = blink.status === 'pin_required' ? 'pin_required' : 'error';
      this.report.blink = {status, error: errorMessage(e), networks: [], session: blink.takeChangedSession()};
    }
  }

  private async applySyncRule(systems: SimplisafeSystem[]) {
    const watched = systems.find(s => s.id === this.config.simplisafeSystemId) ?? systems[0];
    for (const s of systems) {
      const previous = this.lastSimplisafe.get(s.id);
      this.lastSimplisafe.set(s.id, s.state);
      if (s !== watched || !this.config.syncEnabled || !this.blink) continue;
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
      result = await request<BridgeSyncResult>('Sync', `${this.options.apiUrl}/bridge/sync`, {
        method: 'POST',
        headers: {authorization: `Bearer ${this.options.token}`, 'content-type': 'application/json'},
        body: JSON.stringify(body),
      });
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
    } else if (simplisafe) {
      this.simplisafe = {client: new SimplisafeClient(simplisafe), version: simplisafe.version};
      this.lastSimplisafe.clear();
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
