import {signIn} from '../lib/client';
import {useAuth} from '../lib/client';
import {afterSignInPath} from '../lib/invite';
import {Link, Redirect, useLocation} from 'wouter';
import {AuthForm, field} from '../components/AuthForm';
import {Field, useAction} from '@ex-operato/design-kit';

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
      links={
        <>
          <Link href="/forgot-password">Forgot password, or used Discord before?</Link>
          <Link href="/register">Create an account</Link>
        </>
      }
    >
      <Field label="Email" name="email" type="email" autoComplete="username" required />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required />
    </AuthForm>
  );
}
