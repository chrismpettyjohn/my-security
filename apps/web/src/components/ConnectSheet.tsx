import {api} from '../lib/client';
import {runCommand} from '../lib/commands';
import {errorMessage} from '@security/shared';
import {useRef, useState, type FormEvent} from 'react';
import {Cell, formValue, ListSection, Sheet} from '@ex-operato/design-kit';

type Phase = 'form' | 'signing_in' | 'code' | 'verifying' | 'success' | 'failure';

const STEPS = ['Sign in', 'Verify', 'Connected'] as const;

function stepOf(phase: Phase, failedAt: number): number {
  if (phase === 'failure') return failedAt;
  if (phase === 'code' || phase === 'verifying') return 1;
  if (phase === 'success') return 2;
  return 0;
}

function Steps(p: {phase: Phase; failedAt: number}) {
  const current = stepOf(p.phase, p.failedAt);
  const state = (i: number) => {
    if (p.phase === 'success' || i < current) return 'done';
    if (i > current) return 'todo';
    if (p.phase === 'failure') return 'failed';
    return p.phase === 'signing_in' || p.phase === 'verifying' ? 'working' : 'active';
  };
  return (
    <ol className="connect-steps">
      {STEPS.map((label, i) => (
        <li key={label} className={`connect-step ${state(i)}`}>
          <span className="connect-dot" />
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}

function Working(p: {title: string; detail: string}) {
  return (
    <div className="connect-status">
      <span className="connect-spinner" />
      <b>{p.title}</b>
      <span>{p.detail}</span>
    </div>
  );
}

export function Outcome(p: {ok: boolean; title: string; detail: string}) {
  return (
    <div className={`connect-status ${p.ok ? 'ok' : 'bad'}`}>
      <svg className="connect-mark" viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r="24" />
        <path d={p.ok ? 'M15 27l7 7 15-16' : 'M18 18l16 16M34 18L18 34'} />
      </svg>
      <b>{p.title}</b>
      <span>{p.detail}</span>
    </div>
  );
}

export interface Vendor {
  name: string;
  path: string;
  codeHint: string;
}

export function ConnectSheet(p: {open: boolean; onClose: () => void; vendor: Vendor; fallback?: {label: string; run: () => void}}) {
  const name = p.vendor.name;
  const [phase, setPhase] = useState<Phase>('form');
  const [error, setError] = useState('');
  const [failedAt, setFailedAt] = useState(0);
  const attempt = useRef(0);
  const loginForm = useRef<HTMLFormElement>(null);
  const codeForm = useRef<HTMLFormElement>(null);

  const [wasOpen, setWasOpen] = useState(p.open);
  if (wasOpen !== p.open) {
    setWasOpen(p.open);
    if (p.open) {
      setPhase('form');
      setError('');
    }
  }

  const locked = phase !== 'form' && phase !== 'success';

  async function step(working: Phase, path: string, body: unknown, next: (result: string | null) => Phase) {
    const mine = ++attempt.current;
    setFailedAt(stepOf(working, 0));
    setPhase(working);
    try {
      const result = await runCommand(path, body);
      if (mine === attempt.current) setPhase(next(result));
    } catch (e) {
      if (mine !== attempt.current) return;
      setError(errorMessage(e));
      setPhase('failure');
    }
  }

  const login = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void step(
      'signing_in',
      `${p.vendor.path}/login`,
      {email: formValue(e, 'email'), password: String(new FormData(e.currentTarget).get('password') ?? '')},
      r => (r === 'two_factor_required' ? 'code' : 'success'),
    );
  };

  const verify = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void step('verifying', `${p.vendor.path}/2fa`, {code: formValue(e, 'code')}, () => 'success');
  };

  const close = async () => {
    if (locked && phase !== 'failure' && !confirm(`Stop connecting? ${name} will be disconnected.`)) return;
    attempt.current++;
    if (!locked) return p.onClose();
    await api(p.vendor.path, {method: 'DELETE'}).catch(() => undefined);
    p.onClose();
  };

  const switchToFallback = async () => {
    attempt.current++;
    await api(p.vendor.path, {method: 'DELETE'}).catch(() => undefined);
    p.onClose();
    p.fallback?.run();
  };

  return (
    <Sheet
      open={p.open}
      title={`Connect ${name}`}
      onClose={() => void close()}
      onCancel={() => void close()}
      locked={locked}
      cancelLabel={phase === 'success' ? 'Done' : 'Cancel'}
      done={
        phase === 'form' ? (
          <button type="button" onClick={() => loginForm.current?.requestSubmit()}>
            Connect
          </button>
        ) : phase === 'code' ? (
          <button type="button" onClick={() => codeForm.current?.requestSubmit()}>
            Verify
          </button>
        ) : null
      }
    >
      <Steps phase={phase} failedAt={failedAt} />
      <div className="connect-body">
        {phase === 'form' && (
          <form ref={loginForm} onSubmit={login}>
            <ListSection foot="Your bridge signs in from your home connection. The password is used once and never stored.">
              <Cell>
                <input name="email" type="email" placeholder="Email" autoComplete="username" required />
              </Cell>
              <Cell>
                <input name="password" type="password" placeholder="Password" autoComplete="current-password" required />
              </Cell>
            </ListSection>
            <button hidden />
          </form>
        )}
        {phase === 'signing_in' && <Working title={`Connecting to ${name}…`} detail="Your bridge is signing in." />}
        {phase === 'code' && (
          <form ref={codeForm} onSubmit={verify}>
            <ListSection foot={p.vendor.codeHint}>
              <Cell>
                <input name="code" inputMode="numeric" autoComplete="one-time-code" placeholder="Verification code" required />
              </Cell>
            </ListSection>
            <button hidden />
          </form>
        )}
        {phase === 'verifying' && <Working title="Verifying…" detail={`Checking the code with ${name}.`} />}
        {phase === 'success' && <Outcome ok title={`${name} connected`} detail="Its systems will appear in a moment." />}
        {phase === 'failure' && (
          <>
            <Outcome ok={false} title={`Couldn’t connect ${name}`} detail={error} />
            <ListSection>
              <Cell action onClick={() => setPhase('form')}>
                Try again
              </Cell>
              {p.fallback && (
                <Cell action onClick={() => void switchToFallback()}>
                  {p.fallback.label}
                </Cell>
              )}
              <Cell danger onClick={() => void close()}>
                Cancel and disconnect {name}
              </Cell>
            </ListSection>
          </>
        )}
      </div>
    </Sheet>
  );
}
