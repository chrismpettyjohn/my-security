import {api} from '../lib/api';
import {Icon} from '../lib/icons';
import {For, Show} from 'solid-js';
import {createAction} from '../lib/action';
import {createStatus} from '../lib/status';
import {PageHead, Section} from '../lib/ui';
import {BridgeSection} from '../components/BridgeSection';
import type {Settings as SettingsT, SystemView} from '@security/shared';
import {BlinkSection, SimplisafeSection} from '../components/AccountSections';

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

            <Section
              title="Sync"
              foot={
                <Show
                  when={error()}
                  fallback="When SimpliSafe is set to Home or Away, the synced Blink networks are armed; when it is Off, they are disarmed. The bridge applies this itself, so it keeps working if this server is down."
                >
                  <span class="error">{error()}</span>
                </Show>
              }
            >
              <label class="cell">
                <span class="grow">
                  <span class="title">Keep Blink in step with SimpliSafe</span>
                </span>
                <input
                  type="checkbox"
                  class="switch"
                  checked={s().settings.syncEnabled}
                  disabled={busy()}
                  onChange={e => save({syncEnabled: e.currentTarget.checked})}
                />
              </label>
              <label class="cell">
                <span class="grow">
                  <span class="title">Check every</span>
                </span>
                <select value={s().settings.pollSeconds} disabled={busy()} onChange={e => save({pollSeconds: Number(e.currentTarget.value)})}>
                  <For each={POLL_OPTIONS}>{n => <option value={n}>{n} seconds</option>}</For>
                </select>
              </label>
            </Section>

            <Show when={ssSystems().length > 1}>
              <Section title="SimpliSafe system to follow">
                <For each={ssSystems()}>
                  {sys => (
                    <button type="button" class="cell" disabled={busy()} onClick={() => !sys.synced && setSynced(sys, true)}>
                      <span class="grow">
                        <span class="title">{sys.name}</span>
                      </span>
                      <Show when={sys.synced}>{Icon.check()}</Show>
                    </button>
                  )}
                </For>
              </Section>
            </Show>

            <Show when={networks().length}>
              <Section
                title="Blink networks that follow SimpliSafe"
                foot="Networks switched off here are left alone by sync and are not checked for mismatches."
              >
                <For each={networks()}>
                  {n => (
                    <label class="cell">
                      <span class="grow">
                        <span class="title">{n.name}</span>
                      </span>
                      <input
                        type="checkbox"
                        class="switch"
                        checked={n.synced}
                        disabled={busy()}
                        onChange={e => setSynced(n, e.currentTarget.checked)}
                      />
                    </label>
                  )}
                </For>
              </Section>
            </Show>
          </>
        )}
      </Show>
    </div>
  );
}
