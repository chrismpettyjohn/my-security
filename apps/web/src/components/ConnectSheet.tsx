import {api, runCommand} from '../lib/api';
import {errorMessage} from '@security/shared';
import {Cell, formValue, ListSection, Sheet} from '@ex-operato/design-kit';
import {createEffect, createSignal, For, Match, on, Show, Switch} from 'solid-js';

type Phase = 'form' | 'signing_in' | 'code' | 'verifying' | 'success' | 'failure';

const STEPS = ['Sign in', 'Verify', 'Connected'] as const;

function stepOf(phase: Phase, failedAt: number): number {
  if (phase === 'failure') return failedAt;
  if (phase === 'code' || phase === 'verifying') return 1;
  if (phase === 'success') return 2;
  return 0;
}

function Steps(p: {phase: Phase; failedAt: number}) {
  const current = () => stepOf(p.phase, p.failedAt);
  const state = (i: number) => {
    if (p.phase === 'success' || i < current()) return 'done';
    if (i > current()) return 'todo';
    if (p.phase === 'failure') return 'failed';
    return p.phase === 'signing_in' || p.phase === 'verifying' ? 'working' : 'active';
  };
  return (
    <ol class="connect-steps">
      <For each={STEPS}>
        {(label, i) => (
          <li class={`connect-step ${state(i())}`}>
            <span class="connect-dot" />
            <span>{label}</span>
          </li>
        )}
      </For>
    </ol>
  );
}

function Working(p: {title: string; detail: string}) {
  return (
    <div class="connect-status">
      <span class="connect-spinner" />
      <b>{p.title}</b>
      <span>{p.detail}</span>
    </div>
  );
}

function Outcome(p: {ok: boolean; title: string; detail: string}) {
  return (
    <div class={`connect-status ${p.ok ? 'ok' : 'bad'}`}>
      <svg class="connect-mark" viewBox="0 0 52 52" aria-hidden="true">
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
  const name = () => p.vendor.name;
  const [phase, setPhase] = createSignal<Phase>('form');
  const [error, setError] = createSignal('');
  const [failedAt, setFailedAt] = createSignal(0);
  let attempt = 0;
  let loginForm!: HTMLFormElement;
  let codeForm!: HTMLFormElement;

  createEffect(
    on(
      () => p.open,
      open => {
        if (!open) return;
        attempt++;
        setPhase('form');
        setError('');
      },
    ),
  );

  const locked = () => phase() !== 'form' && phase() !== 'success';

  async function step(working: Phase, path: string, body: unknown, next: (result: string | null) => Phase) {
    const mine = ++attempt;
    setFailedAt(stepOf(working, 0));
    setPhase(working);
    try {
      const result = await runCommand(path, body);
      if (mine === attempt) setPhase(next(result));
    } catch (e) {
      if (mine !== attempt) return;
      setError(errorMessage(e));
      setPhase('failure');
    }
  }

  const login = (e: SubmitEvent) => {
    e.preventDefault();
    void step(
      'signing_in',
      `${p.vendor.path}/login`,
      {email: formValue(e, 'email'), password: String(new FormData(loginForm).get('password') ?? '')},
      r => (r === 'two_factor_required' ? 'code' : 'success'),
    );
  };

  const verify = (e: SubmitEvent) => {
    e.preventDefault();
    void step('verifying', `${p.vendor.path}/2fa`, {code: formValue(e, 'code')}, () => 'success');
  };

  const close = async () => {
    if (!locked()) return p.onClose();
    if (phase() !== 'failure' && !confirm(`Stop connecting? ${name()} will be disconnected.`)) return;
    attempt++;
    await api(p.vendor.path, {method: 'DELETE'}).catch(() => undefined);
    p.onClose();
  };

  const useFallback = async () => {
    attempt++;
    await api(p.vendor.path, {method: 'DELETE'}).catch(() => undefined);
    p.onClose();
    p.fallback?.run();
  };

  return (
    <Sheet
      open={p.open}
      title={`Connect ${name()}`}
      onClose={() => void close()}
      onCancel={() => void close()}
      locked={locked()}
      cancelLabel={phase() === 'success' ? 'Done' : 'Cancel'}
      done={
        <Switch>
          <Match when={phase() === 'form'}>
            <button type="button" onClick={() => loginForm.requestSubmit()}>
              Connect
            </button>
          </Match>
          <Match when={phase() === 'code'}>
            <button type="button" onClick={() => codeForm.requestSubmit()}>
              Verify
            </button>
          </Match>
        </Switch>
      }
    >
      <Steps phase={phase()} failedAt={failedAt()} />
      <div class="connect-body">
        <Switch>
          <Match when={phase() === 'form'}>
            <form ref={loginForm} onSubmit={login}>
              <ListSection foot="Your bridge signs in from your home connection. The password is used once and never stored.">
                <Cell>
                  <input name="email" type="email" placeholder="Email" autocomplete="username" required />
                </Cell>
                <Cell>
                  <input name="password" type="password" placeholder="Password" autocomplete="current-password" required />
                </Cell>
              </ListSection>
              <button hidden />
            </form>
          </Match>
          <Match when={phase() === 'signing_in'}>
            <Working title={`Connecting to ${name()}…`} detail="Your bridge is signing in. This takes up to one poll interval." />
          </Match>
          <Match when={phase() === 'code'}>
            <form ref={codeForm} onSubmit={verify}>
              <ListSection foot={p.vendor.codeHint}>
                <Cell>
                  <input name="code" inputmode="numeric" autocomplete="one-time-code" placeholder="Verification code" required />
                </Cell>
              </ListSection>
              <button hidden />
            </form>
          </Match>
          <Match when={phase() === 'verifying'}>
            <Working title="Verifying…" detail={`Checking the code with ${name()}.`} />
          </Match>
          <Match when={phase() === 'success'}>
            <Outcome ok title={`${name()} connected`} detail="Its systems will appear in a moment." />
          </Match>
          <Match when={phase() === 'failure'}>
            <Outcome ok={false} title={`Couldn’t connect ${name()}`} detail={error()} />
            <ListSection>
              <Cell action onClick={() => setPhase('form')}>
                Try again
              </Cell>
              <Show when={p.fallback}>
                {f => (
                  <Cell action onClick={() => void useFallback()}>
                    {f().label}
                  </Cell>
                )}
              </Show>
              <Cell danger onClick={() => void close()}>
                Cancel and disconnect {name()}
              </Cell>
            </ListSection>
          </Match>
        </Switch>
      </div>
    </Sheet>
  );
}
