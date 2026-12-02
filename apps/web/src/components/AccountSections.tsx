import {ago} from '../lib/format';
import {LINK_LABEL} from '../lib/labels';
import {api, runCommand} from '../lib/api';
import {createAction} from '../lib/action';
import {Glyph, IconTile, TILE} from '../lib/icons';
import type {AccountStatus} from '@security/shared';
import {createSignal, Show, type JSX} from 'solid-js';
import {FormSheet, Section, formValue} from '../lib/ui';

function StatusCell(p: {account: AccountStatus; tile: JSX.Element; name: string}) {
  const detail = () => {
    const a = p.account;
    if (a.status === 'error') return a.lastError ?? 'Error';
    if (a.status === 'ok') return [a.email, `checked ${ago(a.lastPollAt)}`].filter(Boolean).join(' · ');
    return LINK_LABEL[a.status];
  };
  return (
    <div class="cell">
      {p.tile}
      <span class="grow">
        <span class="title">{p.name}</span>
        <span class={`detail ${p.account.status === 'error' ? 'tl-error' : ''}`}>{detail()}</span>
      </span>
      <span
        class={`badge ${p.account.status === 'ok' ? 'ok' : p.account.status === 'error' ? 'bad' : p.account.status === 'unlinked' ? 'idle' : 'warn'}`}
      >
        {p.account.status === 'ok' ? 'Connected' : p.account.status === 'unlinked' ? 'Off' : p.account.status === 'error' ? 'Error' : 'Setup'}
      </span>
    </div>
  );
}

export function SimplisafeSection(p: {account: AccountStatus; bridgeOnline: boolean; onChange: () => void}) {
  const [url, setUrl] = createSignal<string | null>(null);
  const {busy, error, run} = createAction();

  const start = () => run(async () => setUrl((await api<{url: string}>('/simplisafe/start', {method: 'POST'})).url));
  const disconnect = () =>
    confirm('Disconnect SimpliSafe? History is kept.') &&
    run(async () => {
      await api('/simplisafe', {method: 'DELETE'});
      p.onChange();
    });

  return (
    <>
      <Section
        title="SimpliSafe"
        foot={
          <Show
            when={error()}
            fallback="SimpliSafe has no public API. This uses the same sign-in the SimpliSafe app uses, so it could stop working if SimpliSafe changes it."
          >
            <span class="error">{error()}</span>
          </Show>
        }
      >
        <StatusCell account={p.account} name="SimpliSafe" tile={<IconTile color={TILE.simplisafe}>{Glyph.shield()}</IconTile>} />
        <Show when={p.account.status === 'unlinked' || p.account.status === 'error' || p.account.status === 'awaiting_code'}>
          <button type="button" class="cell action" disabled={busy() || !p.bridgeOnline} onClick={start}>
            {p.bridgeOnline ? (p.account.status === 'unlinked' ? 'Connect SimpliSafe…' : 'Reconnect SimpliSafe…') : 'Install the bridge first'}
          </button>
        </Show>
        <Show when={p.account.status !== 'unlinked'}>
          <button type="button" class="cell action danger" disabled={busy()} onClick={disconnect}>
            Disconnect SimpliSafe
          </button>
        </Show>
      </Section>

      <Show when={url()}>
        {u => (
          <FormSheet
            open
            title="Connect SimpliSafe"
            onClose={() => {
              setUrl(null);
              p.onChange();
            }}
            onSubmit={async e => {
              await runCommand('/simplisafe/code', {code: formValue(e, 'code')});
              setUrl(null);
              p.onChange();
            }}
            foot={
              <>
                <b>1.</b>{' '}
                <a href={u()} target="_blank" rel="noopener">
                  Open the SimpliSafe login
                </a>{' '}
                and sign in. <b>2.</b> SimpliSafe then tries to open its app, which fails in a browser. Copy the address it tried to open (it starts
                with <span class="mono">com.simplisafe.mobile://</span>; in Chrome it is shown on the error page or in DevTools → Network). <b>3.</b>{' '}
                Paste it above and tap Done. The bridge finishes signing in from your home connection.
              </>
            }
          >
            <label class="cell">
              <input name="code" placeholder="com.simplisafe.mobile://…?code=…" autocomplete="off" required />
            </label>
          </FormSheet>
        )}
      </Show>
    </>
  );
}

export function BlinkSection(p: {account: AccountStatus; bridgeOnline: boolean; onChange: () => void}) {
  const [sheet, setSheet] = createSignal<'link' | 'pin' | null>(null);
  const {busy, error, run} = createAction();

  const disconnect = () =>
    confirm('Disconnect Blink? History is kept.') &&
    run(async () => {
      await api('/blink', {method: 'DELETE'});
      p.onChange();
    });

  return (
    <>
      <Section
        title="Blink"
        foot={
          <Show when={error()} fallback="Your Blink password is stored encrypted and only sent to your bridge.">
            <span class="error">{error()}</span>
          </Show>
        }
      >
        <StatusCell account={p.account} name="Blink" tile={<IconTile color={TILE.blink}>{Glyph.camera()}</IconTile>} />
        <Show when={p.account.status === 'pin_required'}>
          <button type="button" class="cell action" disabled={busy()} onClick={() => setSheet('pin')}>
            Enter Verification PIN…
          </button>
        </Show>
        <button type="button" class="cell action" disabled={busy() || !p.bridgeOnline} onClick={() => setSheet('link')}>
          {!p.bridgeOnline ? 'Install the bridge first' : p.account.status === 'unlinked' ? 'Connect Blink…' : 'Change Blink Sign-In…'}
        </button>
        <Show when={p.account.status !== 'unlinked'}>
          <button type="button" class="cell action danger" disabled={busy()} onClick={disconnect}>
            Disconnect Blink
          </button>
        </Show>
      </Section>

      <FormSheet
        open={sheet() === 'link'}
        title="Connect Blink"
        onClose={() => setSheet(null)}
        onSubmit={async e => {
          await api('/blink', {body: {email: formValue(e, 'email'), password: formValue(e, 'password')}});
          setSheet(null);
          p.onChange();
        }}
        foot="The bridge signs in from home. If Blink emails or texts you a PIN, enter it here once the status says so."
      >
        <label class="cell">
          <span class="label">Email</span>
          <input name="email" type="email" autocomplete="username" required />
        </label>
        <label class="cell">
          <span class="label">Password</span>
          <input name="password" type="password" autocomplete="current-password" required />
        </label>
      </FormSheet>

      <FormSheet
        open={sheet() === 'pin'}
        title="Blink Verification"
        onClose={() => setSheet(null)}
        onSubmit={async e => {
          await runCommand('/blink/pin', {pin: formValue(e, 'pin')});
          setSheet(null);
          p.onChange();
        }}
        foot="Enter the PIN Blink just sent you. The bridge checks it with Blink, which can take a few seconds."
      >
        <label class="cell">
          <span class="label">PIN</span>
          <input name="pin" inputmode="numeric" autocomplete="one-time-code" pattern="\d{4,8}" required />
        </label>
      </FormSheet>
    </>
  );
}
