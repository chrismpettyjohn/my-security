import {A} from '@solidjs/router';
import {api, runCommand} from '../lib/api';
import {createStatus} from '../lib/status';
import {ago, duration} from '../lib/format';
import {Glyph, TILE} from '../components/icons';
import {Timeline} from '../components/Timeline';
import {createResource, For, Show} from 'solid-js';
import {CAUSE_LABEL, stateLabel, stateTone} from '../lib/labels';
import type {HistoryPage, PendingCommand, Status, SystemView} from '@security/shared';
import {Alert, Badge, Button, Cell, createAction, IconTile, ListSection, PageHead, Row, Segmented, Stack} from 'my-design-kit';

const SS_MODES = ['off', 'home', 'away'] as const;
type SsMode = (typeof SS_MODES)[number];
const SS_OPTIONS = SS_MODES.map(m => ({value: m, label: stateLabel(m)}));
const RECENT = 15;

const pendingFor = (pending: PendingCommand[], system: SystemView) => pending.find(c => c.systemId === system.id);

function SyncBanner(p: {status: Status}) {
  const s = () => p.status;
  const ready = () => s().bridge && s().simplisafe.status === 'ok' && s().blink.status === 'ok';
  return (
    <Stack gap={8} class="status-line">
      <Show
        when={ready()}
        fallback={
          <A href="/settings" class="alert-link">
            <Alert tone="warn">
              {!s().bridge
                ? 'Install the bridge to start syncing.'
                : s().simplisafe.status !== 'ok'
                  ? 'Connect SimpliSafe to start syncing.'
                  : 'Connect Blink to start syncing.'}{' '}
              Open Settings →
            </Alert>
          </A>
        }
      >
        <Show when={!s().bridge?.online}>
          <Alert tone="bad">The bridge has been offline since {ago(s().bridge?.lastSeenAt)}. Nothing is being synced or recorded.</Alert>
        </Show>
        <Show
          when={s().openMismatch}
          fallback={
            <Show when={s().bridge?.online}>
              <Alert tone="ok">{s().settings.syncEnabled ? 'Blink matches SimpliSafe.' : 'Sync is off. Blink will not follow SimpliSafe.'}</Alert>
            </Show>
          }
        >
          {m => (
            <Alert tone="bad">
              Out of sync for {duration(m().openedAt, null)}: {CAUSE_LABEL[m().cause]}.{' '}
              {m()
                .networks.map(n => `${n.name} is ${stateLabel(n.actual).toLowerCase()}`)
                .join(', ')}
              {m().expected ? `, expected ${stateLabel(m().expected).toLowerCase()}.` : '.'}
            </Alert>
          )}
        </Show>
      </Show>
    </Stack>
  );
}

const SectionTitle = (p: {tile: keyof typeof TILE; glyph: keyof typeof Glyph; children: string}) => (
  <Row gap={8}>
    <IconTile color={TILE[p.tile]}>{Glyph[p.glyph]()}</IconTile>
    {p.children}
  </Row>
);

export default function Dashboard() {
  const [status, refetch] = createStatus();
  const [recent] = createResource(status, () => api<HistoryPage>(`/history?limit=${RECENT}`));
  const {busy, error, run} = createAction();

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
  const locked = () => busy() || !status()?.bridge?.online;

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
        <p class="dk-error" style={{'margin-bottom': '16px'}}>
          {error()}
        </p>
      </Show>

      <Show when={simplisafe().length}>
        <ListSection
          title={
            <SectionTitle tile="simplisafe" glyph="shield">
              SimpliSafe
            </SectionTitle>
          }
        >
          <For each={simplisafe()}>
            {(sys: SystemView) => (
              <Cell
                title={sys.name}
                detail={
                  <>
                    {pendingFor(pending(), sys) ? 'Changing…' : `${stateLabel(sys.state)} since ${ago(sys.stateSince)}`}
                    {simplisafe().length > 1 && sys.synced ? ' · drives Blink' : ''}
                  </>
                }
                trailing={
                  <Segmented
                    label={`${sys.name} mode`}
                    value={sys.state as SsMode}
                    options={SS_OPTIONS}
                    disabled={locked()}
                    onChange={state => confirm(`Set SimpliSafe to ${state}?`) && control('/control/simplisafe', {state})}
                  />
                }
              />
            )}
          </For>
        </ListSection>
      </Show>

      <Show when={networks().length}>
        <ListSection
          title={
            <SectionTitle tile="blink" glyph="camera">
              Blink
            </SectionTitle>
          }
          foot={networks().some(n => !n.synced) ? 'Networks not synced ignore SimpliSafe. Choose which follow it in Settings.' : undefined}
        >
          <For each={networks()}>
            {(n: SystemView) => (
              <Cell
                title={n.name}
                detail={
                  <>
                    {pendingFor(pending(), n) ? 'Changing…' : `${stateLabel(n.state)} since ${ago(n.stateSince)}`}
                    {n.synced ? '' : ' · not synced'}
                  </>
                }
                trailing={
                  <>
                    <Badge tone={stateTone(n.state)}>{stateLabel(n.state)}</Badge>
                    <Button
                      variant="gray"
                      size="sm"
                      disabled={locked()}
                      onClick={() => control(`/control/blink/${n.id}`, {armed: n.state !== 'armed'})}
                    >
                      {n.state === 'armed' ? 'Disarm' : 'Arm'}
                    </Button>
                  </>
                }
              />
            )}
          </For>
        </ListSection>
      </Show>

      <div class="dk-list-title">Recent activity</div>
      <Timeline entries={recent()?.entries ?? []} empty="Nothing recorded yet. Changes appear here once the bridge is reporting." />
      <Show when={(recent()?.entries.length ?? 0) >= RECENT}>
        <Button variant="gray" href="/history" class="more-btn">
          Full history
        </Button>
      </Show>
    </div>
  );
}
