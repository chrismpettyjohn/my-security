import {api} from '../lib/api';
import {For, Show} from 'solid-js';
import {createStatus} from '../lib/status';
import {BridgeSection} from '../components/BridgeSection';
import {NotificationSection} from '../components/NotificationSection';
import type {Settings as SettingsT, SystemView} from '@security/shared';
import {BlinkSection, SimplisafeSection} from '../components/AccountSections';
import {Cell, createAction, ListSection, PageHead, Toggle} from '@ex-operato/design-kit';

const POLL_OPTIONS = [5, 10, 15, 30, 60];

export default function Settings() {
  const [status, refetch] = createStatus();
  const {busy, error, run} = createAction();

  const save = (input: Partial<SettingsT>) =>
    run(async () => {
      await api('/settings', {method: 'PATCH', body: input});
      await refetch();
    });
  const setSynced = (s: SystemView, synced: boolean) =>
    run(async () => {
      await api(`/systems/${s.id}`, {method: 'PATCH', body: {synced}});
      await refetch();
    });

  const online = () => !!status()?.bridge?.online;
  const ssSystems = () => status()?.systems.filter(s => s.kind === 'simplisafe') ?? [];
  const networks = () => status()?.systems.filter(s => s.kind === 'blink_network') ?? [];

  return (
    <div>
      <PageHead title="Settings" />
      <Show when={status()}>
        {s => (
          <>
            <BridgeSection bridge={s().bridge} onChange={() => void refetch()} />
            <SimplisafeSection account={s().simplisafe} bridgeOnline={online()} onChange={() => void refetch()} />
            <BlinkSection account={s().blink} bridgeOnline={online()} onChange={() => void refetch()} />
            <NotificationSection />

            <ListSection
              title="Sync"
              foot={
                <Show
                  when={error()}
                  fallback="When SimpliSafe is set to Home or Away, the synced Blink networks are armed; when it is Off, they are disarmed. The bridge applies this itself, so it keeps working if this server is down."
                >
                  <span class="dk-error">{error()}</span>
                </Show>
              }
            >
              <Cell
                title="Keep Blink in step with SimpliSafe"
                trailing={
                  <Toggle
                    label="Keep Blink in step with SimpliSafe"
                    checked={s().settings.syncEnabled}
                    disabled={busy()}
                    onChange={syncEnabled => save({syncEnabled})}
                  />
                }
              />
              <Cell
                title="Check every"
                trailing={
                  <select
                    aria-label="Check every"
                    value={s().settings.pollSeconds}
                    disabled={busy()}
                    onChange={e => save({pollSeconds: Number(e.currentTarget.value)})}
                  >
                    <For each={POLL_OPTIONS}>{n => <option value={n}>{n} seconds</option>}</For>
                  </select>
                }
              />
            </ListSection>

            <Show when={ssSystems().length > 1}>
              <ListSection title="SimpliSafe system to follow">
                <For each={ssSystems()}>
                  {sys => <Cell title={sys.name} checked={sys.synced} disabled={busy()} onClick={() => !sys.synced && setSynced(sys, true)} />}
                </For>
              </ListSection>
            </Show>

            <Show when={networks().length}>
              <ListSection
                title="Blink networks that follow SimpliSafe"
                foot="Networks switched off here are left alone by sync and are not checked for mismatches."
              >
                <For each={networks()}>
                  {n => (
                    <Cell title={n.name} trailing={<Toggle label={n.name} checked={n.synced} disabled={busy()} onChange={v => setSynced(n, v)} />} />
                  )}
                </For>
              </ListSection>
            </Show>
          </>
        )}
      </Show>
    </div>
  );
}
