import {Link} from 'wouter';
import {useStatus} from '../lib/status';
import {useEffect, useState} from 'react';
import {runCommand} from '../lib/commands';
import {ago, duration} from '../lib/format';
import {CAUSE_LABEL, stateLabel, stateTone} from '../lib/labels';
import type {PendingCommand, Status, SystemView} from '@security/shared';
import {Alert, Badge, Cell, cx, ListSection, PageHead, Toggle, useAction} from '@ex-operato/design-kit';

const TOGGLE_TIMEOUT_MS = 60_000;

const isArmed = (sys: SystemView) => sys.state === 'home' || sys.state === 'away';

const isOn = (sys: SystemView) => sys.state === 'home' || sys.state === 'away' || sys.state === 'armed';

function ArmState(p: {sys: SystemView; arming?: boolean | null}) {
  const st = p.sys.state;
  if (p.arming != null) return <Badge className="toggling">{p.arming ? 'Arming…' : 'Disarming…'}</Badge>;
  if (!(isOn(p.sys) || st === 'off' || st === 'disarmed')) return <Badge tone={stateTone(st)}>{stateLabel(st)}</Badge>;
  return <Badge tone={isOn(p.sys) ? 'ok' : 'neutral'}>{isOn(p.sys) ? 'Armed' : 'Disarmed'}</Badge>;
}

const isPending = (pending: PendingCommand[], system: SystemView) => pending.some(c => c.systemId === system.id);

function Problem({status: s}: {status: Status}) {
  const setup = !s.bridge
    ? 'Install the bridge to start syncing.'
    : s.simplisafe.status !== 'ok'
      ? 'Connect SimpliSafe to start syncing.'
      : s.blink.status !== 'ok'
        ? 'Connect Blink to start syncing.'
        : null;
  if (setup && s.role !== 'owner')
    return (
      <div className="status-line">
        <Alert tone="warn">This home isn’t fully set up yet. Ask its owner to finish setup in Settings.</Alert>
      </div>
    );
  if (setup)
    return (
      <div className="status-line">
        <Link href="/settings" className="alert-link">
          <Alert tone="warn">{setup} Open Settings →</Alert>
        </Link>
      </div>
    );
  if (!s.bridge?.online)
    return (
      <div className="status-line">
        <Alert tone="bad">Bridge offline since {ago(s.bridge?.lastSeenAt)}.</Alert>
      </div>
    );
  const m = s.openMismatch;
  if (!m) return null;
  return (
    <div className="status-line">
      <Alert tone="bad">
        Out of sync for {duration(m.openedAt, null)}: {CAUSE_LABEL[m.cause]}.
      </Alert>
    </div>
  );
}

export default function Dashboard() {
  const {data: status, refetch} = useStatus();
  const {error, run} = useAction();

  const [target, setTarget] = useState<boolean | null>(null);

  const setArmed = (on: boolean) => {
    if (target !== null) return;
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

  const simplisafe = status?.systems.filter(s => s.kind === 'simplisafe') ?? [];
  const networks = status?.systems.filter(s => s.kind === 'blink_network' && s.synced) ?? [];
  const pending = status?.pending ?? [];
  const offline = !status?.bridge?.online;
  const primary = simplisafe.find(s => s.synced) ?? simplisafe[0];
  const syncOn = !!status?.settings.syncEnabled;
  const expected = primary ? (isArmed(primary) ? 'armed' : 'disarmed') : null;
  const inSync = (n: SystemView) => n.state === expected;
  const allInSync = networks.every(inSync);

  const toggling = (sys: SystemView) => target !== null && isOn(sys) !== target && (sys.kind === 'simplisafe' ? sys.id === primary?.id : syncOn);
  const settled = target !== null && [...simplisafe, ...networks].every(s => !toggling(s));

  if (settled) setTarget(null);
  useEffect(() => {
    if (target === null) return;
    const giveUp = setTimeout(() => setTarget(null), TOGGLE_TIMEOUT_MS);
    return () => clearTimeout(giveUp);
  }, [target]);

  const syncLabel = (n: SystemView) =>
    toggling(n) ? 'Syncing…' : isPending(pending, n) ? 'Changing…' : !syncOn ? 'Sync off' : inSync(n) ? 'In sync' : 'Out of sync';

  return (
    <div>
      <PageHead title="Dashboard">
        {primary && (
          <span className={cx('arm-toggle', target !== null && 'toggling')} aria-busy={target !== null}>
            <Toggle
              label={isArmed(primary) ? 'Disarm SimpliSafe' : 'Arm SimpliSafe'}
              checked={target ?? isArmed(primary)}
              disabled={offline}
              onChange={setArmed}
            />
          </span>
        )}
      </PageHead>
      {status && <Problem status={status} />}
      {error && (
        <p className="dk-error" style={{marginBottom: '16px'}}>
          {error}
        </p>
      )}

      {(simplisafe.length > 0 || networks.length > 0) && (
        <ListSection>
          <Cell
            className="devices-head"
            title="Devices"
            value={
              syncOn &&
              networks.length > 0 &&
              target === null && <span className={allInSync ? undefined : 'tl-error'}>{allInSync ? 'In sync' : 'Out of sync'}</span>
            }
          />
          {simplisafe.map(sys => (
            <Cell
              key={sys.id}
              title={sys.name}
              detail={isPending(pending, sys) && !toggling(sys) ? 'Changing…' : 'SimpliSafe'}
              trailing={<ArmState sys={sys} arming={toggling(sys) ? target : null} />}
            />
          ))}
          {networks.map(n => (
            <Cell
              key={n.id}
              title={n.name}
              detail={<span className={syncOn && !inSync(n) && !toggling(n) ? 'tl-error' : undefined}>Blink · {syncLabel(n)}</span>}
              trailing={<ArmState sys={n} arming={toggling(n) ? target : null} />}
            />
          ))}
        </ListSection>
      )}
    </div>
  );
}
