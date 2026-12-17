import {useState} from 'react';
import {PASSWORD_MIN} from '@security/shared';
import {changePassword, useAuth} from '../lib/client';
import {Cell, ListSection, Sheet, useAction} from '@ex-operato/design-kit';

function ChangePasswordSheet(p: {open: boolean; onClose: () => void}) {
  const {busy, error, setError, run} = useAction();
  const [done, setDone] = useState(false);
  const close = () => {
    p.onClose();
    setDone(false);
    setError('');
  };

  const submit = (form: HTMLFormElement) =>
    run(async () => {
      const data = new FormData(form);
      const password = String(data.get('password'));
      if (password !== String(data.get('confirm'))) throw new Error('The new passwords don’t match.');
      await changePassword({current: String(data.get('current')), password});
      form.reset();
      setDone(true);
    });

  return (
    <Sheet
      open={p.open}
      title="Change Password"
      onClose={close}
      onCancel={close}
      cancelLabel={done ? 'Done' : 'Cancel'}
      locked={busy}
      done={
        done ? null : (
          <button type="submit" form="change-password" disabled={busy}>
            Save
          </button>
        )
      }
    >
      {done ? (
        <ListSection foot="You’re signed out everywhere else. Sign in again there with the new password.">
          <Cell title="Password changed" />
        </ListSection>
      ) : (
        <form
          id="change-password"
          onSubmit={e => {
            e.preventDefault();
            void submit(e.currentTarget);
          }}
        >
          <ListSection
            foot={error ? <span className="dk-error">{error}</span> : `At least ${PASSWORD_MIN} characters. Other devices will be signed out.`}
          >
            <Cell>
              <input name="current" type="password" placeholder="Current password" autoComplete="current-password" required />
            </Cell>
            <Cell>
              <input name="password" type="password" placeholder="New password" autoComplete="new-password" minLength={PASSWORD_MIN} required />
            </Cell>
            <Cell>
              <input
                name="confirm"
                type="password"
                placeholder="Confirm new password"
                autoComplete="new-password"
                minLength={PASSWORD_MIN}
                required
              />
            </Cell>
          </ListSection>
        </form>
      )}
    </Sheet>
  );
}

export function AccountSection() {
  const me = useAuth(s => s.me);
  const [open, setOpen] = useState(false);
  if (!me) return null;
  return (
    <ListSection title="Account">
      <Cell title="Name" value={me.displayName} />
      <Cell title="Email" value={me.email} />
      <Cell action onClick={() => setOpen(true)}>
        Change Password
      </Cell>
      <ChangePasswordSheet open={open} onClose={() => setOpen(false)} />
    </ListSection>
  );
}
