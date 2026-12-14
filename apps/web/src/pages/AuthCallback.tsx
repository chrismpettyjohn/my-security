import {useEffect, useRef} from 'react';
import {api, setToken} from '../lib/api';
import {OAUTH_STATE_KEY} from '../lib/signin';
import {storage} from '@ex-operato/design-kit';
import {refetchUnread} from '../lib/notifications';
import type {AuthResponse} from '@security/shared';
import {useLocation, useSearchParams} from 'wouter';

export default function AuthCallback() {
  const [, nav] = useLocation();
  const [params] = useSearchParams();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const fail = (msg: string) => nav(`/login?error=${encodeURIComponent(msg)}`, {replace: true});
    const code = params.get('code');
    const state = params.get('state');
    const error = params.get('error');
    const expected = storage.get(OAUTH_STATE_KEY);
    storage.set(OAUTH_STATE_KEY, null);
    if (error) return fail(error === 'access_denied' ? 'Discord sign-in was cancelled.' : 'Discord sign-in failed.');
    if (!code || !state || state !== expected) return fail('Sign-in expired. Please try again.');
    api<AuthResponse>('/auth/discord', {body: {code}}).then(
      r => {
        setToken(r.token);
        void refetchUnread();
        nav('/', {replace: true});
      },
      e => fail(e instanceof Error ? e.message : 'Discord sign-in failed.'),
    );
  }, []);

  return (
    <div className="dk-auth">
      <div className="dk-auth-card">
        <p>Signing you in…</p>
      </div>
    </div>
  );
}
