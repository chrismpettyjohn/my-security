import {useState} from 'react';
import {useLocation} from 'wouter';
import {inviteToken} from '../lib/invite';
import {Cell, ListSection, Sheet} from '@ex-operato/design-kit';

export function JoinHomeSheet(p: {open: boolean; onClose: () => void}) {
  const [, nav] = useLocation();
  const [text, setText] = useState('');
  const token = inviteToken(text);
  const join = () => {
    if (!token) return;
    p.onClose();
    setText('');
    nav(`/join/${token}`);
  };

  return (
    <Sheet
      open={p.open}
      title="Join a Home"
      onClose={p.onClose}
      onCancel={p.onClose}
      done={
        <button type="button" disabled={!token} onClick={join}>
          Join
        </button>
      }
    >
      <form
        onSubmit={e => {
          e.preventDefault();
          join();
        }}
      >
        <ListSection
          foot={text && !token ? <span className="dk-error">That doesn’t look like an invite link.</span> : 'Paste the invite link someone sent you.'}
        >
          <Cell>
            <input
              aria-label="Invite link"
              placeholder="https://…/join/…"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              value={text}
              onChange={e => setText(e.currentTarget.value)}
            />
          </Cell>
        </ListSection>
        <button hidden />
      </form>
    </Sheet>
  );
}
