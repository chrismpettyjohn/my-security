import {useSearchParams} from 'wouter';
import {startSignIn} from '../lib/client';
import {AuthCard, Button, useAction} from '@ex-operato/design-kit';

export default function Login() {
  const [params] = useSearchParams();
  const {busy, error, run} = useAction();

  return (
    <AuthCard
      logo={<img src="/logo.svg" alt="MySecurity" />}
      title="MySecurity"
      lede="Sign in to see your SimpliSafe and Blink history."
      error={error || params.get('error')}
    >
      <Button block className="discord" disabled={busy} onClick={() => void run(startSignIn)}>
        Continue with Discord
      </Button>
    </AuthCard>
  );
}
