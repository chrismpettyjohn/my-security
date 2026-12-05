import {A} from '@solidjs/router';
import {runCommand} from '../lib/api';
import {createStatus} from '../lib/status';
import {ago, duration} from '../lib/format';
import {CAUSE_LABEL, stateLabel, stateTone} from '../lib/labels';
import type {PendingCommand, Status, SystemView} from '@security/shared';
import {createEffect, createSignal, For, onCleanup, Show} from 'solid-js';
import {Alert, Badge, Cell, createAction, ListSection, PageHead, Toggle} from '@ex-operato/design-kit';

const TOGGLE_TIMEOUT_MS = 60_000;
const FAST_REFRESH_MS = 1_000;

const isArmed = (sys: SystemView) => sys.state === 'home' || sys.state === 'away';

const isOn = (sys: SystemView) => sys.state === 'home' || sys.state === 'away' || sys.state === 'armed';

const ArmState = (p: {sys: SystemView; arming?: boolean | null}) => {
  const st = () => p.sys.state;
  const known = () => isOn(p.sys) || st() === 'off' || st() === 'disarmed';
  return (
    <Show when={p.arming == null} fallback={<Badge class="toggling">{p.arming ? 'Arming…' : 'Disarming…'}</Badge>}>
      <Show when={known()} fallback={<Badge tone={stateTone(st())}>{stateLabel(st())}</Badge>}>
        <Badge tone={isOn(p.sys) ? 'ok' : 'neutral'}>{isOn(p.sys) ? 'Armed' : 'Disarmed'}</Badge>
      </Show>
    </Show>
  );
};

const isPending = (pending: PendingCommand[], system: SystemView) => pending.some(c => c.systemId === system.id);

function Problem(p: {status: Status}) {
  const s = () => p.status;
  const setup = () =>
    !s().bridge
      ? 'Install the bridge to start syncing.'
      : s().simplisafe.status !== 'ok'
        ? 'Connect SimpliSafe to start syncing.'
        : s().blink.status !== 'ok'
          ? 'Connect Blink to start syncing.'
          : null;
  return (
    <Show
      when={!setup()}
      fallback={
        <div class="status-line">
          <A href="/settings" class="alert-link">
            <Alert tone="warn">{setup()} Open Settings →</Alert>
          </A>
        </div>
      }
    >
      <Show
        when={s().bridge?.online}
        fallback={
          <div class="status-line">
            <Alert tone="bad">Bridge offline since {ago(s().bridge?.lastSeenAt)}.</Alert>
          </div>
        }
      >
        <Show when={s().openMismatch}>
          {m => (
            <div class="status-line">
              <Alert tone="bad">
                Out of sync for {duration(m().openedAt, null)}: {CAUSE_LABEL[m().cause]}.
              </Alert>
            </div>
          )}
        </Show>
      </Show>
    </Show>
  );
}

export default function Dashboard() {
  const [status, refetch] = createStatus();
  const {error, run} = createAction();

  const [target, setTarget] = createSignal<boolean | null>(null);

  const setArmed = (on: boolean) => {
    if (target() !== null) return;
    setTarget(on);
    void run(async () => {
      try {
        await runCommand('/control/simplisafe', {state: on ? 'home' : 'off'});
      } catch (e) {
        setTarget(null);
        throw e;
      }
      await refetch();
    });
  };

  const simplisafe = () => status()?.systems.filter(s => s.kind === 'simplisafe') ?? [];
  const networks = () => status()?.systems.filter(s => s.kind === 'blink_network' && s.synced) ?? [];
  const pending = () => status()?.pending ?? [];
  const offline = () => !status()?.bridge?.online;
  const primary = () => simplisafe().find(s => s.synced) ?? simplisafe()[0];
  const syncOn = () => !!status()?.settings.syncEnabled;
  const expected = () => (primary() ? (isArmed(primary()!) ? 'armed' : 'disarmed') : null);
  const inSync = (n: SystemView) => n.state === expected();
  const allInSync = () => networks().every(inSync);

  const toggling = (sys: SystemView) =>
    target() !== null && isOn(sys) !== target() && (sys.kind === 'simplisafe' ? sys.id === primary()?.id : syncOn());
  const settled = () => target() !== null && [...simplisafe(), ...networks()].every(s => !toggling(s));

  createEffect(() => settled() && setTarget(null));
  createEffect(() => {
    if (target() === null) return;
    const timer = setInterval(() => void refetch(), FAST_REFRESH_MS);
    const giveUp = setTimeout(() => setTarget(null), TOGGLE_TIMEOUT_MS);
    onCleanup(() => {
      clearInterval(timer);
      clearTimeout(giveUp);
    });
  });

  const syncLabel = (n: SystemView) =>
    toggling(n) ? 'Syncing…' : isPending(pending(), n) ? 'Changing…' : !syncOn() ? 'Sync off' : inSync(n) ? 'In sync' : 'Out of sync';

  return (
    <div>
      <PageHead title="Dashboard">
        <Show when={primary()}>
          {sys => (
            <span class="arm-toggle" classList={{toggling: target() !== null}} aria-busy={target() !== null}>
              <Toggle
                label={isArmed(sys()) ? 'Disarm SimpliSafe' : 'Arm SimpliSafe'}
                checked={target() ?? isArmed(sys())}
                disabled={offline()}
                onChange={setArmed}
              />
            </span>
          )}
        </Show>
      </PageHead>
      <Show when={status()}>{s => <Problem status={s()} />}</Show>
      <Show when={error()}>
        <p class="dk-error" style={{'margin-bottom': '16px'}}>
          {error()}
        </p>
      </Show>

      <Show when={simplisafe().length || networks().length}>
        <ListSection>
          <Cell
            class="devices-head"
            title="Devices"
            value={
              <Show when={syncOn() && networks().length && target() === null}>
                <span class={allInSync() ? undefined : 'tl-error'}>{allInSync() ? 'In sync' : 'Out of sync'}</span>
              </Show>
            }
          />
          <For each={simplisafe()}>
            {sys => (
              <Cell
                title={sys.name}
                detail={isPending(pending(), sys) && !toggling(sys) ? 'Changing…' : 'SimpliSafe'}
                trailing={<ArmState sys={sys} arming={toggling(sys) ? target() : null} />}
              />
            )}
          </For>
          <For each={networks()}>
            {n => (
              <Cell
                title={n.name}
                detail={<span class={syncOn() && !inSync(n) && !toggling(n) ? 'tl-error' : undefined}>Blink · {syncLabel(n)}</span>}
                trailing={<ArmState sys={n} arming={toggling(n) ? target() : null} />}
              />
            )}
          </For>
        </ListSection>
      </Show>
    </div>
  );
}
