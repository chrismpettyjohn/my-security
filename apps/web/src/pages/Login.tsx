import {signIn} from '../lib/client';
import {useAuth} from '../lib/client';
import {SIGNUP_DISABLED} from '../config';
import {afterSignInPath} from '../lib/invite';
import {Link, Redirect, useLocation} from 'wouter';
import {Field, useAction} from '@ex-operato/design-kit';
import {AuthForm, LabelWithLink, field} from '../components/AuthForm';

export default function Login() {
  const [, nav] = useLocation();
  const signedIn = useAuth(s => !!s.token);
  const {busy, error, run} = useAction();
  if (signedIn) return <Redirect to={afterSignInPath()} replace />;

  const submit = (data: FormData) =>
    run(async () => {
      await signIn({email: field(data, 'email'), password: field(data, 'password')});
      nav(afterSignInPath(), {replace: true});
    });

  return (
    <AuthForm
      title="MySecurity"
      lede="Sign in to see your SimpliSafe and Blink history."
      error={error}
      busy={busy}
      submit="Sign In"
      onSubmit={submit}
      secondary={
        SIGNUP_DISABLED ? undefined : (
          <Link href="/register" className="dk-btn secondary block">
            Create an Account
          </Link>
        )
      }
    >
      <Field label="Email" name="email" type="email" autoComplete="username" required />
      <Field
        label={<LabelWithLink label="Password" link={<Link href="/forgot-password">Forgot password?</Link>} />}
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
    </AuthForm>
  );
}
