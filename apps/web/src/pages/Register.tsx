import {afterSignInPath} from '../lib/invite';
import {PASSWORD_MIN} from '@security/shared';
import {register, useAuth} from '../lib/client';
import {Link, Redirect, useLocation} from 'wouter';
import {AuthForm, field} from '../components/AuthForm';
import {Field, useAction} from '@ex-operato/design-kit';

export default function Register() {
  const [, nav] = useLocation();
  const signedIn = useAuth(s => !!s.token);
  const {busy, error, run} = useAction();
  if (signedIn) return <Redirect to={afterSignInPath()} replace />;

  const submit = (data: FormData) =>
    run(async () => {
      await register({email: field(data, 'email'), displayName: field(data, 'name'), password: field(data, 'password')});
      nav(afterSignInPath(), {replace: true});
    });

  return (
    <AuthForm
      title="Create Account"
      error={error}
      busy={busy}
      submit="Create Account"
      onSubmit={submit}
      links={<Link href="/login">I already have an account</Link>}
    >
      <Field label="Name" name="name" autoComplete="name" maxLength={80} required />
      <Field label="Email" name="email" type="email" autoComplete="username" required />
      <Field
        label={`Password (at least ${PASSWORD_MIN} characters)`}
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={PASSWORD_MIN}
        required
      />
    </AuthForm>
  );
}
