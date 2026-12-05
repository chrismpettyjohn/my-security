import {blinkTarget} from './sync-rule';
import {BlinkClient} from './blink.client';
import type {Agent} from '@ex-operato/bridge-kit';
import {SimplisafeEvents, type SimplisafeEvent} from './simplisafe.events';
import {SimplisafeClient, USER_AGENT, type SimplisafeSystem} from './simplisafe.client';
import {
  BRIDGE_REPORT,
  BRIDGE_SYNC,
  errorMessage,
  type BridgeAction,
  type BridgeConfig,
  type BridgeSyncInput,
  type BridgeSyncResult,
  type CommandResultCode,
  type SimplisafeState,
} from '@security/shared';

export const BRIDGE_VERSION = 6;
const DEFAULT_POLL_MS = 10_000;
const FAST_MS = 1_000;
const SIMPLISAFE_FAST_MS = 8_000;
const BLINK_FAST_MS = 20_000;

type Command = NonNullable<BridgeSyncResult['commands']>[number];
type SetStateCommand = Extract<Command, {kind: 'simplisafe_set_state'}>;
type Link = Pick<Agent, 'publish' | 'on' | 'onReady' | 'wake' | 'log' | 'hostname'>;

export class BridgeRunner {
  private config: BridgeConfig = {syncEnabled: false, simplisafeSystemId: null, syncedNetworkIds: [], pollMs: DEFAULT_POLL_MS};
  private simplisafe: {client: SimplisafeClient; version: number} | null = null;
  private blink: {client: BlinkClient; version: number} | null = null;
  private commands: Command[] = [];
  private actions: BridgeAction[] = [];
  private commandResults: BridgeSyncInput['commandResults'] = [];
  private report: Pick<BridgeSyncInput, 'simplisafe' | 'blink'> = {};
  private lastSimplisafe = new Map<string, SimplisafeState>();
  private simplisafeSystems: SimplisafeSystem[] | null = null;
  private simplisafeSetThisTick = false;
  private blinkReadThisTick: BridgeSyncInput['blink'] | undefined;
  private events: SimplisafeEvents | null = null;
  private simplisafeFastUntil = 0;
  private blinkFastUntil = 0;
  private blinkExpected = new Map<string, boolean>();
  private inbox: BridgeSyncResult[] = [];
  private readonly log: Agent['log'];

  constructor(private readonly link: Link) {
    this.log = link.log;
    link.on<BridgeSyncResult>(BRIDGE_SYNC, result => {
      this.inbox.push(result);
      if (result.commands?.length || result.credentials || this.configChanged(result.config)) link.wake();
    });
    link.onReady(() => link.wake());
  }

  async tick(): Promise<number> {
    for (const result of this.inbox.splice(0)) this.apply(result);
    this.simplisafeSetThisTick = false;
    this.blinkReadThisTick = undefined;
    await this.runCommands();
    await this.poll();
    await this.sync();
    const now = Date.now();
    if (this.blinkExpected.size === 0) this.blinkFastUntil = 0;
    const fast = this.commands.length > 0 || this.inbox.length > 0 || now < this.simplisafeFastUntil || now < this.blinkFastUntil;
    if (!fast) this.blinkExpected.clear();
    return fast ? FAST_MS : this.config.pollMs;
  }

  private configChanged(config: BridgeConfig | undefined) {
    return !!config && JSON.stringify(config) !== JSON.stringify(this.config);
  }

  private wake() {
    this.link.wake();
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
        return this.setSimplisafe(command);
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

  private watchedSystemId(): string | undefined {
    const systems = this.simplisafeSystems ?? [];
    return (systems.find(s => s.id === this.config.simplisafeSystemId) ?? systems[0])?.id;
  }

  private async setSimplisafe(command: SetStateCommand) {
    const ss = this.simplisafe?.client;
    if (!ss?.linked) throw new Error('SimpliSafe is not linked');
    const previous = this.lastSimplisafe.get(command.systemId);
    const follows = this.config.syncEnabled && !!this.blink?.client.linked && this.watchedSystemId() === command.systemId;
    const target = follows ? blinkTarget(previous, command.state) : null;
    const networks = target ? this.config.syncedNetworkIds : [];
    if (target) {
      this.log(
        `SimpliSafe ${previous} → ${command.state}; ${target === 'armed' ? 'arming' : 'disarming'} ${networks.length} Blink network(s) alongside`,
      );
    }
    const trigger = {systemId: command.systemId, state: command.state};
    const [refused, actions] = await Promise.all([
      ss.setState(command.systemId, command.state).then(
        () => null,
        (e: unknown) => (e instanceof Error ? e : new Error(errorMessage(e))),
      ),
      Promise.all(networks.map(id => this.applyBlink(id, target === 'armed', {trigger}))).then(async done => {
        if (done.length) this.blinkReadThisTick = await this.readBlink();
        return done;
      }),
    ]);
    if (refused) {
      const undo = actions.filter(a => a.ok);
      for (const a of actions) delete a.trigger;
      this.blinkReadThisTick = undefined;
      if (undo.length) {
        this.log(`SimpliSafe refused (${refused.message}); undoing Blink`);
        await Promise.all(undo.map(a => this.applyBlink(a.networkId, a.action !== 'arm', {})));
      }
      throw refused;
    }
    this.simplisafeFastUntil = Date.now() + SIMPLISAFE_FAST_MS;
    this.log(`SimpliSafe set to ${command.state}`);
    if (previous !== undefined) this.lastSimplisafe.set(command.systemId, command.state);
    if (this.simplisafeSystems?.some(s => s.id === command.systemId)) {
      this.simplisafeSystems = this.simplisafeSystems.map(s => (s.id === command.systemId ? {...s, state: command.state} : s));
      this.simplisafeSetThisTick = true;
    }
  }

  private knownSimplisafe(): NonNullable<BridgeSyncInput['simplisafe']> {
    return {ok: true, systems: this.simplisafeSystems ?? [], tokens: this.simplisafe?.client.takeRotatedTokens()};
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
    if (this.simplisafeSetThisTick) {
      this.report.simplisafe = this.knownSimplisafe();
    } else {
      const systems = await this.pollSimplisafe();
      if (systems) await this.applySyncRule(systems);
    }
    this.report.blink = this.blinkReadThisTick ?? (await this.readBlink());
  }

  private async pollSimplisafe(): Promise<SimplisafeSystem[] | null> {
    const ss = this.simplisafe?.client;
    if (!ss?.linked) return null;
    try {
      const systems = await ss.listSystems();
      this.simplisafeSystems = systems;
      this.report.simplisafe = {ok: true, systems, tokens: ss.takeRotatedTokens()};
      return systems;
    } catch (e) {
      this.report.simplisafe = {ok: false, error: errorMessage(e), systems: [], tokens: ss.takeRotatedTokens()};
      return null;
    }
  }

  private async readBlink(): Promise<BridgeSyncInput['blink']> {
    const blink = this.blink?.client;
    if (!blink?.linked) return undefined;
    try {
      const networks = await blink.listNetworks();
      for (const n of networks) if (this.blinkExpected.get(n.id) === n.armed) this.blinkExpected.delete(n.id);
      return {ok: true, networks, tokens: blink.takeRotatedTokens()};
    } catch (e) {
      return {ok: false, error: errorMessage(e), networks: [], tokens: blink.takeRotatedTokens()};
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
      hostname: this.link.hostname,
      version: BRIDGE_VERSION,
      credVersions: {simplisafe: this.simplisafe?.version ?? null, blink: this.blink?.version ?? null},
      ...this.report,
      actions: this.actions,
      commandResults: this.commandResults,
    };
    if (!(await this.link.publish(BRIDGE_REPORT, body))) return;
    this.actions = this.actions.filter(a => !body.actions.includes(a));
    this.commandResults = this.commandResults.filter(r => !body.commandResults.includes(r));
  }

  private apply(result: BridgeSyncResult) {
    if (result.config) this.config = result.config;
    const {simplisafe, blink} = result.credentials ?? {};
    const sameSimplisafe = !!simplisafe && simplisafe.version === this.simplisafe?.version;
    if (simplisafe === null) {
      if (this.simplisafe) this.log('SimpliSafe unlinked');
      this.simplisafe = null;
      this.simplisafeSystems = null;
      this.lastSimplisafe.clear();
      this.events?.stop();
      this.events = null;
    } else if (simplisafe && !sameSimplisafe) {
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
    const sameBlink = !!blink && blink.version === this.blink?.version;
    if (blink === null) {
      if (this.blink) this.log('Blink unlinked');
      this.blink = null;
    } else if (blink && !sameBlink) {
      this.blink = {client: new BlinkClient(blink), version: blink.version};
    }
    const known = new Set([...this.commands.map(c => c.id), ...this.commandResults.map(r => r.id)]);
    this.commands.push(...(result.commands ?? []).filter(c => !known.has(c.id)));
  }
}
