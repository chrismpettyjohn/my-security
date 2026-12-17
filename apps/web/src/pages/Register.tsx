import {useState} from 'react';
import {setCurrentHome} from '../lib/home';
import {AuthForm} from '../components/AuthForm';
import {Link, Redirect, useLocation} from 'wouter';
import {api, register, useAuth} from '../lib/client';
import {afterSignInPath, pendingInvite} from '../lib/invite';
import {Button, Field, useAction, useResource} from '@ex-operato/design-kit';
import {HOME_NAME_MAX, PASSWORD_MIN, type HomeNameInput, type InvitePreview, type JoinedHome} from '@security/shared';

type Step = 1 | 2 | 3;

const TITLES: Record<Step, string> = {
  1: 'What’s Your First Name?',
  2: 'Email and Password',
  3: 'Name Your Family',
};

const LEDES: Record<Step, string> = {
  1: 'This is how your family will see you.',
  2: 'You’ll use these to sign in.',
  3: 'Everyone you invite will see this name.',
};

export default function Register() {
  const [, nav] = useLocation();
  const signedIn = useAuth(s => !!s.token);
  const {busy, error, run} = useAction();
  const [inviteToken] = useState(pendingInvite.get);
  const invite = useResource(inviteToken, t => api<InvitePreview>(`/family/invites/preview/${encodeURIComponent(t)}`));
  const steps = inviteToken ? 2 : 3;
  const [step, setStep] = useState<Step>(1);
  const [name, setName] = useState('');
  const [typedEmail, setEmail] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [family, setFamily] = useState('');
  const email = typedEmail ?? invite.data?.email ?? '';
  if (signedIn && !busy) return <Redirect to={afterSignInPath()} replace />;

  const home = invite.data?.homeName;
  const lede = step === 1 && home ? `This is how ${home} will see you.` : LEDES[step];

  const next = () => {
    if (step === 2 && !family) setFamily(`${name.trim()}'s Family`.slice(0, HOME_NAME_MAX));
    setStep((step + 1) as Step);
  };

  const finish = () =>
    run(async () => {
      try {
        await register({email: email.trim(), displayName: name.trim(), password});
      } catch (e) {
        setStep(2); // almost always the email or password
        throw e;
      }
      if (inviteToken) {
        const {ownerId} = await api<JoinedHome>('/family/join', {body: {token: inviteToken}});
        pendingInvite.clear();
        setCurrentHome(ownerId);
        return nav('/', {replace: true});
      }
      const body: HomeNameInput = {name: family.trim()};
      await api('/home/name', {method: 'PATCH', body});
      nav(afterSignInPath(), {replace: true});
    });

  const back = (
    <Button block type="button" variant="secondary" onClick={() => setStep((step - 1) as Step)}>
      Back
    </Button>
  );

  return (
    <AuthForm
      key={step}
      title={TITLES[step]}
      lede={
        <>
          <StepDots step={step} steps={steps} />
          {lede}
        </>
      }
      error={error}
      busy={busy}
      submit={step < steps ? 'Next' : inviteToken ? 'Create Account and Join' : 'Create Account'}
      onSubmit={step < steps ? next : finish}
      secondary={
        step === 1 ? (
          <Link href="/login" className="dk-btn secondary block">
            Sign In
          </Link>
        ) : (
          back
        )
      }
    >
      {step === 1 && (
        <Field
          label="First name"
          name="name"
          autoComplete="given-name"
          maxLength={80}
          required
          autoFocus
          value={name}
          onChange={e => setName(e.target.value)}
        />
      )}
      {step === 2 && (
        <>
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="username"
            required
            autoFocus
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={PASSWORD_MIN}
            required
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
        </>
      )}
      {step === 3 && (
        <Field
          label="Family name"
          name="family"
          maxLength={HOME_NAME_MAX}
          required
          autoFocus
          value={family}
          onChange={e => setFamily(e.target.value)}
        />
      )}
    </AuthForm>
  );
}

function StepDots({step, steps}: {step: Step; steps: number}) {
  return (
    <span className="auth-steps" role="img" aria-label={`Step ${step} of ${steps}`}>
      {Array.from({length: steps}, (_, i) => (
        <span key={i} className={i + 1 <= step ? 'on' : undefined} />
      ))}
    </span>
  );
}
