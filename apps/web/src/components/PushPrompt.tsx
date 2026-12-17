import {useState} from 'react';
import {Glyph, TILE} from './icons';
import {INSTALL_GATE_DISABLED} from '../config';
import {enablePush, isStandalone, usePush} from '../lib/client';
import {IconTile, Sheet, SheetHero, useAction} from '@ex-operato/design-kit';

const DISMISSED = 'security.pushPromptDismissed';

export function PushPrompt() {
  const support = usePush(s => s.support);
  const subscribed = usePush(s => s.subscribed);
  const available = usePush(s => s.available);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED) === '1');
  const {busy, error, run} = useAction();

  const open =
    !dismissed &&
    (isStandalone() || INSTALL_GATE_DISABLED) &&
    available === true &&
    support === 'ok' &&
    subscribed === false &&
    Notification.permission === 'default';

  const close = () => {
    localStorage.setItem(DISMISSED, '1');
    setDismissed(true);
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      onCancel={close}
      cancelLabel="Not Now"
      done={
        <button type="button" disabled={busy} onClick={() => void run(async () => (await enablePush(), close()))}>
          Turn On
        </button>
      }
    >
      <SheetHero
        art={
          <IconTile color={TILE.notifications} size={56}>
            {Glyph.bell()}
          </IconTile>
        }
        title="Turn On Notifications"
        sub="Get an alert on this device when your systems drift apart, a bridge goes offline, or an alarm goes off. You can change this in Settings."
      >
        {error && <p className="dk-error">{error}</p>}
      </SheetHero>
    </Sheet>
  );
}
