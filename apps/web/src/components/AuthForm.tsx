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
        <Button block type="submit" disabled={p.busy}>
          {p.submit}
        </Button>
      </form>
      {p.links && <div className="auth-links">{p.links}</div>}
    </AuthCard>
  );
}

export const field = (data: FormData, name: string) => String(data.get(name) ?? '');
