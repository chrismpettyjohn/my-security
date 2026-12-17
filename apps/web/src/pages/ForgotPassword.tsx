import {Link} from 'wouter';
import {useState} from 'react';
import {forgotPassword} from '../lib/client';
import {AuthForm, field} from '../components/AuthForm';
import {Field, useAction} from '@ex-operato/design-kit';

export default function ForgotPassword() {
  const {busy, error, run} = useAction();
  const [sentTo, setSentTo] = useState<string | null>(null);

  const submit = (data: FormData) =>
    run(async () => {
      const email = field(data, 'email');
      await forgotPassword(email);
      setSentTo(email);
    });

  if (sentTo)
    return (
      <AuthForm
        title="Check Your Email"
        lede={`If ${sentTo} has an account, we've sent it a link to set a password. The link works for an hour.`}
        busy={busy}
        submit="Send Again"
        onSubmit={() => void run(() => forgotPassword(sentTo))}
        error={error}
        links={<Link href="/login">Back to sign in</Link>}
      />
    );

  return (
    <AuthForm
      title="Set a Password"
      lede="Enter your email and we'll send you a link to set a new password. If you used to sign in with Discord, use the same email as your Discord account."
      error={error}
      busy={busy}
      submit="Email Me a Link"
      onSubmit={submit}
      links={<Link href="/login">Back to sign in</Link>}
    >
      <Field label="Email" name="email" type="email" autoComplete="username" required />
    </AuthForm>
  );
}
