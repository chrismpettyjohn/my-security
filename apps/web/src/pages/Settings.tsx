import {homeApi} from '../lib/home';
import {useStatus} from '../lib/status';
import {BridgeSection} from '../components/BridgeSection';
import {FamilySection} from '../components/FamilySection';
import {AccountSection} from '../components/AccountSection';
import {NotificationSection} from '../components/NotificationSection';
import {BlinkSection, SimplisafeSection} from '../components/AccountSections';
import {Cell, ListSection, PageHead, Toggle, useAction} from '@ex-operato/design-kit';
import {HOME_ROLE_RANK, type Settings as SettingsT, type SystemView} from '@security/shared';

const POLL_OPTIONS = [5, 10, 15, 30, 60];

export default function Settings() {
  const {data: s, refetch} = useStatus();
  const {busy, error, run} = useAction();

  const save = (input: Partial<SettingsT>) =>
    run(async () => {
      await homeApi('/settings', {method: 'PATCH', body: input});
      await refetch();
    });
  const setSynced = (sys: SystemView, synced: boolean) =>
    run(async () => {
      await homeApi(`/systems/${sys.id}`, {method: 'PATCH', body: {synced}});
      await refetch();
    });

  const online = !!s?.bridge?.online;
  const ssSystems = s?.systems.filter(x => x.kind === 'simplisafe') ?? [];
  const networks = s?.systems.filter(x => x.kind === 'blink_network') ?? [];
  const changed = () => void refetch();
  const isOwner = s?.role === 'owner';
  const isAdmin = !!s && HOME_ROLE_RANK[s.role] >= HOME_ROLE_RANK.admin;

  return (
    <div>
      <PageHead title="Settings" />
      {s && (
        <>
          {isOwner && (
            <>
              <BridgeSection bridge={s.bridge} onChange={changed} />
              <SimplisafeSection account={s.simplisafe} bridgeOnline={online} onChange={changed} />
              <BlinkSection account={s.blink} bridgeOnline={online} onChange={changed} />
            </>
          )}
          <FamilySection role={s.role} />
          <NotificationSection />
          <AccountSection />

          {isAdmin && (
            <ListSection
              title="Sync"
              foot={
                error ? (
                  <span className="dk-error">{error}</span>
                ) : (
                  'When SimpliSafe is set to Home or Away, the synced Blink networks are armed; when it is Off, they are disarmed. The bridge applies this itself, so it keeps working if this server is down.'
                )
              }
            >
              <Cell
                title="Keep Blink in step with SimpliSafe"
                trailing={
                  <Toggle
                    label="Keep Blink in step with SimpliSafe"
                    checked={s.settings.syncEnabled}
                    disabled={busy}
                    onChange={syncEnabled => save({syncEnabled})}
                  />
                }
              />
              <Cell
                title="Check every"
                trailing={
                  <select
                    aria-label="Check every"
                    value={s.settings.pollSeconds}
                    disabled={busy}
                    onChange={e => save({pollSeconds: Number(e.currentTarget.value)})}
                  >
                    {POLL_OPTIONS.map(n => (
                      <option key={n} value={n}>
                        {n} seconds
                      </option>
                    ))}
                  </select>
                }
              />
            </ListSection>
          )}

          {isAdmin && ssSystems.length > 1 && (
            <ListSection title="SimpliSafe system to follow">
              {ssSystems.map(sys => (
                <Cell key={sys.id} title={sys.name} checked={sys.synced} disabled={busy} onClick={() => !sys.synced && setSynced(sys, true)} />
              ))}
            </ListSection>
          )}

          {isAdmin && networks.length > 0 && (
            <ListSection
              title="Blink networks that follow SimpliSafe"
              foot="Networks switched off here are left alone by sync and are not checked for mismatches."
            >
              {networks.map(n => (
                <Cell
                  key={n.id}
                  title={n.name}
                  trailing={<Toggle label={n.name} checked={n.synced} disabled={busy} onChange={v => setSynced(n, v)} />}
                />
              ))}
            </ListSection>
          )}
        </>
      )}
    </div>
  );
}
