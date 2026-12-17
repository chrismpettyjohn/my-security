import type {FormEvent, ReactNode} from 'react';
import {AuthCard, Button} from '@ex-operato/design-kit';

export function AuthForm(p: {
  title: string;
  lede?: ReactNode;
  error?: ReactNode;
  busy: boolean;
  submit: string;
  onSubmit: (data: FormData) => void;
  children?: ReactNode;
  /** Shown to the left of the submit button, e.g. a link to the other auth page. */
  secondary?: ReactNode;
  links?: ReactNode;
}) {
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    p.onSubmit(new FormData(e.currentTarget));
  };
  return (
    <AuthCard logo={<img src="/logo.svg" alt="MySecurity" />} title={p.title} lede={p.lede} error={p.error}>
      <form className="auth-form" onSubmit={submit}>
        {p.children}
        <div className={p.secondary ? 'auth-actions' : 'auth-actions single'}>
          {p.secondary}
          <Button block type="submit" disabled={p.busy}>
            {p.submit}
          </Button>
        </div>
      </form>
      {p.links && <div className="auth-links">{p.links}</div>}
    </AuthCard>
  );
}

/** Field label with a link on its right edge, e.g. "Password · Forgot password?". */
export function LabelWithLink(p: {label: ReactNode; link: ReactNode}) {
  return (
    <span className="auth-label-row">
      <span>{p.label}</span>
      {p.link}
    </span>
  );
}

export const field = (data: FormData, name: string) => String(data.get(name) ?? '');
