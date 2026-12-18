import {Link} from 'wouter';
import {ago} from '../lib/format';
import type {Status} from '@security/shared';
import {Alert} from '@ex-operato/design-kit';

export function CameraProblem({status: s}: {status: Status}) {
  if (s.blink.status === 'unlinked')
    return s.role === 'owner' ? (
      <Link href="/settings" className="alert-link">
        <Alert tone="warn">Connect Blink to see your cameras. Open Settings →</Alert>
      </Link>
    ) : (
      <Alert tone="warn">Blink isn’t connected in this home yet. Ask its owner to connect it in Settings.</Alert>
    );
  if (!s.bridge?.online) return <Alert tone="bad">Bridge offline since {ago(s.bridge?.lastSeenAt)}. Previews and clips need the bridge.</Alert>;
  return null;
}
