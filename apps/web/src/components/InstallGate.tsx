import {useLocation} from 'wouter';
import {INSTALL_GATE_DISABLED} from '../config';
import {useEffect, useState, type ReactNode} from 'react';
import {installPlatform, isStandalone, useInstallPrompt} from '../lib/client';
import {AuthCard, Button, CopyCell, ListSection} from '@ex-operato/design-kit';

const OPEN_PATHS = ['/reset-password'];

function useStandalone() {
  const [standalone, setStandalone] = useState(isStandalone);
  useEffect(() => {
    const mq = window.matchMedia('(display-mode: standalone)');
    const update = () => setStandalone(isStandalone());
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return standalone;
}

function Steps(p: {children: ReactNode}) {
  return <ol className="install-steps">{p.children}</ol>;
}

const ShareIcon = () => (
  <svg className="install-share" viewBox="0 0 20 24" aria-label="Share" role="img">
    <path
      d="M10 2v13M5.5 6.5 10 2l4.5 4.5M6 10H3v12h14V10h-3"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

function Instructions() {
  const {canPrompt, installed, promptInstall} = useInstallPrompt();
  const platform = installPlatform();
  const here = window.location.href;

  if (installed) return <p className="install-note">Installed. Open MySecurity from your Home Screen or app list to continue.</p>;

  switch (platform) {
    case 'ios-safari':
      return (
        <Steps>
          <li>
            Tap <ShareIcon /> <b>Share</b> in the toolbar.
          </li>
          <li>
            Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.
          </li>
          <li>Open MySecurity from your Home Screen and sign in there.</li>
        </Steps>
      );
    case 'ios-other':
      return (
        <>
          <p className="install-note">This app’s browser can’t install MySecurity. Open this page in Safari instead:</p>
          <ListSection>
            <CopyCell label="Link" value={here} />
          </ListSection>
        </>
      );
    case 'android':
    case 'desktop-chromium':
      return canPrompt ? (
        <Button block onClick={() => void promptInstall()}>
          Install MySecurity
        </Button>
      ) : (
        <Steps>
          <li>
            Open the browser menu (<b>⋮</b>).
          </li>
          <li>
            Choose <b>{platform === 'android' ? 'Add to Home screen' : 'Install MySecurity'}</b>, or <b>Install app</b>.
          </li>
          <li>Open MySecurity from your {platform === 'android' ? 'Home screen' : 'apps'} and sign in there.</li>
        </Steps>
      );
    case 'desktop-safari':
      return (
        <Steps>
          <li>
            In the menu bar, choose <b>File → Add to Dock</b>.
          </li>
          <li>Open MySecurity from the Dock and sign in there.</li>
        </Steps>
      );
    default:
      return (
        <>
          <p className="install-note">This browser can’t install MySecurity. Open this page in Chrome, Edge or Safari:</p>
          <ListSection>
            <CopyCell label="Link" value={here} />
          </ListSection>
        </>
      );
  }
}

export function InstallGate(p: {children: ReactNode}) {
  const [path] = useLocation();
  const standalone = useStandalone();
  if (standalone || INSTALL_GATE_DISABLED || OPEN_PATHS.includes(path)) return p.children;

  const invite = path.match(/^\/join\/([^/]+)$/)?.[1];
  return (
    <AuthCard
      logo={<img src="/logo.svg" alt="MySecurity" />}
      title="Install MySecurity"
      lede="MySecurity runs as an app on your device, so alerts reach you as notifications even when it’s closed."
    >
      <Instructions />
      {invite && (
        <>
          <p className="install-note">
            Then, in the app, open your profile menu, choose <b>Join a Home</b> and paste this invite:
          </p>
          <ListSection>
            <CopyCell label="Invite" value={window.location.href} />
          </ListSection>
        </>
      )}
    </AuthCard>
  );
}
