import {A} from '@solidjs/router';
import {api, runCommand} from '../lib/api';
import {createAction} from '../lib/action';
import {createStatus} from '../lib/status';
import {ago, duration} from '../lib/format';
import {Timeline} from '../components/Timeline';
import {Glyph, IconTile, TILE} from '../lib/icons';
import {PageHead, Section, Segmented} from '../lib/ui';
import {createEffect, createResource, For, Show} from 'solid-js';
import {CAUSE_LABEL, stateLabel, stateTone} from '../lib/labels';
import type {HistoryPage, PendingCommand, Status, SystemView} from '@security/shared';

const SS_MODES = ['off', 'home', 'away'] as const;
const RECENT = 15;

const pendingFor = (pending: PendingCommand[], prefix: string) => pending.find(c => c.target?.startsWith(`${prefix}:`));

function SyncBanner(p: {status: Status}) {
  const s = () => p.status;
  const ready = () => s().bridge && s().simplisafe.status === 'ok' && s().blink.status === 'ok';
  return (
    <div class="status-line">
      <Show
        when={ready()}
        fallback={
          <A href="/settings" class="alert-banner warn">
            <span class="grow">
              {!s().bridge
                ? 'Install the bridge to start syncing.'
                : s().simplisafe.status !== 'ok'
                  ? 'Connect SimpliSafe to start syncing.'
                  : 'Connect Blink to start syncing.'}{' '}
              Open Settings →
            </span>
          </A>
        }
      >
        <Show when={!s().bridge?.online}>
          <div class="alert-banner">
            <span class="grow">The bridge has been offline since {ago(s().bridge?.lastSeenAt)}. Nothing is being synced or recorded.</span>
          </div>
        </Show>
        <Show
          when={s().openMismatch}
          fallback={
            <Show when={s().bridge?.online}>
              <div class="alert-banner good">
                <span class="grow">{s().settings.syncEnabled ? 'Blink matches SimpliSafe.' : 'Sync is off. Blink will not follow SimpliSafe.'}</span>
              </div>
            </Show>
          }
        >
          {m => (
            <div class="alert-banner">
              <span class="grow">
                Out of sync for {duration(m().openedAt, null)}: {CAUSE_LABEL[m().cause]}.{' '}
                {m()
                  .networks.map(n => `${n.name} is ${stateLabel(n.actual).toLowerCase()}`)
                  .join(', ')}
                {m().expected ? `, expected ${stateLabel(m().expected).toLowerCase()}.` : '.'}
              </span>
            </div>
          )}
        </Show>
      </Show>
    </div>
  );
}

export default function Dashboard() {
  const [status, refetch] = createStatus();
  const [recent, {refetch: refetchRecent}] = createResource(() => api<HistoryPage>(`/history?limit=${RECENT}`));
  const {busy, error, run} = createAction();

  createEffect(() => {
    if (status()) void refetchRecent();
  });

  const control = (path: string, body: unknown) =>
    run(async () => {
      const done = runCommand(path, body);
      setTimeout(() => void refetch(), 300);
      await done;
      await refetch();
    });

  const simplisafe = () => status()?.systems.filter(s => s.kind === 'simplisafe') ?? [];
  const networks = () => status()?.systems.filter(s => s.kind === 'blink_network') ?? [];
  const pending = () => status()?.pending ?? [];

  return (
    <div>
      <PageHead
        title="Dashboard"
        sub={
          status()?.bridge ? `Bridge ${status()!.bridge!.online ? 'online' : 'offline'} · checked in ${ago(status()!.bridge!.lastSeenAt)}` : undefined
        }
      />
      <Show when={status()}>{s => <SyncBanner status={s()} />}</Show>
      <Show when={error()}>
        <p class="error" style={{'margin-bottom': '16px'}}>
          {error()}
        </p>
      </Show>

      <Show when={simplisafe().length}>
        <Section
          title={
            <span class="st">
              <IconTile color={TILE.simplisafe}>{Glyph.shield()}</IconTile>
              SimpliSafe
            </span>
          }
        >
          <For each={simplisafe()}>
            {(sys: SystemView) => (
              <div class="cell">
                <span class="grow">
                  <span class="title">{sys.name}</span>
                  <span class="detail">
                    {pendingFor(pending(), sys.externalId) ? 'Changing…' : `${stateLabel(sys.state)} since ${ago(sys.stateSince)}`}
                    {simplisafe().length > 1 && sys.synced ? ' · drives Blink' : ''}
                  </span>
                </span>
                <Segmented
                  value={SS_MODES.includes(sys.state as never) ? (sys.state as (typeof SS_MODES)[number]) : null}
                  options={SS_MODES}
                  disabled={busy() || !status()?.bridge?.online}
                  onChange={state => confirm(`Set SimpliSafe to ${state}?`) && control('/control/simplisafe', {state})}
                />
              </div>
            )}
          </For>
        </Section>
      </Show>

      <Show when={networks().length}>
        <Section
          title={
            <span class="st">
              <IconTile color={TILE.blink}>{Glyph.camera()}</IconTile>
              Blink
            </span>
          }
          foot={networks().some(n => !n.synced) ? 'Networks not synced ignore SimpliSafe. Choose which follow it in Settings.' : undefined}
        >
          <For each={networks()}>
            {(n: SystemView) => (
              <div class="cell">
                <span class="grow">
                  <span class="title">{n.name}</span>
                  <span class="detail">
                    {pendingFor(pending(), n.id) ? 'Changing…' : `${stateLabel(n.state)} since ${ago(n.stateSince)}`}
                    {n.synced ? '' : ' · not synced'}
                  </span>
                </span>
                <span class={`badge ${stateTone(n.state)}`}>{stateLabel(n.state)}</span>
                <span class="controls">
                  <button
                    type="button"
                    class="btn gray"
                    disabled={busy() || !status()?.bridge?.online}
                    onClick={() => control(`/control/blink/${n.id}`, {armed: n.state !== 'armed'})}
                  >
                    {n.state === 'armed' ? 'Disarm' : 'Arm'}
                  </button>
                </span>
              </div>
            )}
          </For>
        </Section>
      </Show>

      <div class="section-title">Recent activity</div>
      <Timeline entries={recent()?.entries ?? []} empty="Nothing recorded yet. Changes appear here once the bridge is reporting." />
      <Show when={(recent()?.entries.length ?? 0) >= RECENT}>
        <A href="/history" class="btn gray more-btn">
          Full history
        </A>
      </Show>
    </div>
  );
}
