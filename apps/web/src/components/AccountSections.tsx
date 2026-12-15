import {ago} from '../lib/format';
import {api} from '../lib/client';
import {Glyph, TILE} from './icons';
import {LINK_LABEL} from '../lib/labels';
import {runCommand} from '../lib/commands';
import {useState, type ReactNode} from 'react';
import type {AccountStatus} from '@security/shared';
import {ConnectSheet, type Vendor} from './ConnectSheet';
import {Badge, Cell, FormSheet, formValue, IconTile, ListSection, useAction, type Tone} from '@ex-operato/design-kit';

interface Provider extends Vendor {
  tile: () => ReactNode;
  about: string;
}

const SIMPLISAFE: Provider = {
  name: 'SimpliSafe',
  path: '/simplisafe',
  codeHint: 'Enter the code SimpliSafe just texted you.',
  tile: () => <IconTile color={TILE.simplisafe}>{Glyph.shield()}</IconTile>,
  about: 'SimpliSafe has no public API. This uses the same sign-in as the SimpliSafe app, so it can stop working if SimpliSafe changes it.',
};

const BLINK: Provider = {
  name: 'Blink',
  path: '/blink',
  codeHint: 'Enter the code Blink just sent you by text or email.',
  tile: () => <IconTile color={TILE.blink}>{Glyph.camera()}</IconTile>,
  about: 'Blink has no public API. This uses the same sign-in as the Blink app, so it can stop working if Blink changes it.',
};

const SIMPLISAFE_SCHEME = 'com.simplisafe.mobile://';

function StatusCell(p: {account: AccountStatus; name: string; tile: ReactNode}) {
  const a = p.account;
  const detail = a.status === 'error' ? (a.lastError ?? 'Error') : a.status === 'ok' ? `Checked ${ago(a.lastPollAt)}` : LINK_LABEL[a.status];
  const tone = ({ok: 'ok', error: 'bad', unlinked: 'neutral', awaiting_code: 'warn'} as const satisfies Record<string, Tone>)[a.status];
  return (
    <Cell
      lead={p.tile}
      title={p.name}
      detail={<span className={p.account.status === 'error' ? 'tl-error' : undefined}>{detail}</span>}
      trailing={<Badge tone={tone}>{{ok: 'Connected', error: 'Error', unlinked: 'Off', awaiting_code: 'Setup'}[p.account.status]}</Badge>}
    />
  );
}

function SimplisafeBrowserSignIn(p: {url: string; onClose: () => void}) {
  return (
    <FormSheet
      open
      title="Sign in with your browser"
      onClose={p.onClose}
      onSubmit={async e => {
        await runCommand('/simplisafe/code', {code: formValue(e, 'code')});
        p.onClose();
      }}
      foot={
        <>
          Use Chrome on a computer. <b>1.</b>{' '}
          <a href="https://auth.simplisafe.com/v2/logout" target="_blank" rel="noopener">
            Sign out of SimpliSafe’s login page
          </a>{' '}
          first, since a leftover session makes it fail. <b>2.</b> Open View → Developer → JavaScript Console, then{' '}
          <a href={p.url} target="_blank" rel="noopener">
            open the SimpliSafe login
          </a>{' '}
          in that tab and sign in. <b>3.</b> The page then seems to do nothing, but the console shows “Failed to launch '
          <span className="dk-mono">{SIMPLISAFE_SCHEME}…?code=…</span>'”. Copy that address, paste it above and tap Done within a few minutes.
        </>
      }
    >
      <Cell>
        <input name="code" placeholder={`${SIMPLISAFE_SCHEME}…?code=…`} autoComplete="off" required />
      </Cell>
    </FormSheet>
  );
}

function AccountSection(p: {provider: Provider; account: AccountStatus; bridgeOnline: boolean; onChange: () => void; browser?: boolean}) {
  const [connecting, setConnecting] = useState(false);
  const [browserUrl, setBrowserUrl] = useState<string | null>(null);
  const {busy, error, run} = useAction();
  const name = p.provider.name;

  const disconnect = () =>
    confirm(`Disconnect ${name}? History is kept.`) &&
    run(async () => {
      await api(p.provider.path, {method: 'DELETE'});
      p.onChange();
    });
  const startBrowser = () => run(async () => setBrowserUrl((await api<{url: string}>(`${p.provider.path}/start`, {method: 'POST'})).url));

  return (
    <>
      <ListSection title={name} foot={error ? <span className="dk-error">{error}</span> : p.provider.about}>
        <StatusCell account={p.account} name={name} tile={p.provider.tile()} />
        <Cell action disabled={busy || !p.bridgeOnline} onClick={() => setConnecting(true)}>
          {!p.bridgeOnline ? 'Install the bridge first' : p.account.status === 'ok' ? `Reconnect ${name}…` : `Connect ${name}…`}
        </Cell>
        {p.account.status !== 'unlinked' && (
          <Cell danger disabled={busy} onClick={disconnect}>
            Disconnect {name}
          </Cell>
        )}
      </ListSection>
      <ConnectSheet
        open={connecting}
        vendor={p.provider}
        fallback={p.browser ? {label: 'Sign in with your browser instead', run: startBrowser} : undefined}
        onClose={() => {
          setConnecting(false);
          p.onChange();
        }}
      />
      {browserUrl && (
        <SimplisafeBrowserSignIn
          url={browserUrl}
          onClose={() => {
            setBrowserUrl(null);
            p.onChange();
          }}
        />
      )}
    </>
  );
}

type SectionProps = {account: AccountStatus; bridgeOnline: boolean; onChange: () => void};

export const SimplisafeSection = (p: SectionProps) => <AccountSection provider={SIMPLISAFE} browser {...p} />;

export const BlinkSection = (p: SectionProps) => <AccountSection provider={BLINK} {...p} />;
