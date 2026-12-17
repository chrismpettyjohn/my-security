import {useEffect, useRef} from 'react';
import {pendingInvite} from '../lib/invite';
import {useLocation, useSearchParams} from 'wouter';
import {finishSignIn, refetchUnread} from '../lib/client';

export default function AuthCallback() {
  const [, nav] = useLocation();
  const [params] = useSearchParams();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        await finishSignIn(params);
        void refetchUnread();
        const invite = pendingInvite.get();
        nav(invite ? `/join/${invite}` : '/', {replace: true});
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Discord sign-in failed.';
        nav(`/login?error=${encodeURIComponent(msg)}`, {replace: true});
      }
    })();
  }, [nav, params]);

  return (
    <div className="dk-auth">
      <div className="dk-auth-card">
        <p>Signing you in…</p>
      </div>
    </div>
  );
}
