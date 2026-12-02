import {api} from '../lib/api';
import {ago} from '../lib/format';
import {createAction} from '../lib/action';
import {createSignal, Show} from 'solid-js';
import {Glyph, IconTile, TILE} from '../lib/icons';
import {CopyCell, Section, Sheet} from '../lib/ui';
import type {CreatedBridge, Status} from '@security/shared';

export function BridgeSection(p: {bridge: Status['bridge']; onChange: () => void}) {
  const [created, setCreated] = createSignal<CreatedBridge | null>(null);
  const {busy, error, run} = createAction();

  const install = () =>
    (!p.bridge || confirm('Installing a new bridge disconnects the current one. Continue?')) &&
    run(async () => setCreated(await api<CreatedBridge>('/bridge', {method: 'POST'})));
  const remove = () =>
    confirm('Remove the bridge? Syncing and history stop until a new one is installed.') &&
    run(async () => {
      await api('/bridge', {method: 'DELETE'});
      p.onChange();
    });

  return (
    <>
      <Section
        title={
          <span class="st">
            <IconTile color={TILE.bridge}>{Glyph.plug()}</IconTile>
            Bridge
          </span>
        }
        foot={
          <Show
            when={error()}
            fallback={
              <>
                SimpliSafe and Blink only accept requests from home internet connections, so a small bridge runs in Docker on a computer at home. It
                signs in with the credentials you enter here, polls both systems, keeps Blink in step with SimpliSafe, and reports everything back.
              </>
            }
          >
            <span class="error">{error()}</span>
          </Show>
        }
      >
        <Show when={p.bridge}>
          {b => (
            <div class="cell">
              <span class="tile-wrap">
                <IconTile color={TILE.bridge}>{Glyph.plug()}</IconTile>
                <span class={`dot mini ${b().online ? '' : 'idle'}`} />
              </span>
              <span class="grow">
                <span class="title">{b().hostname ?? 'New bridge'}</span>
                <span class="detail">
                  {b().lastSeenAt ? `${b().online ? 'Online' : 'Offline'} · checked in ${ago(b().lastSeenAt)}` : 'Waiting for first check-in'}
                </span>
              </span>
              <button type="button" class="btn gray" disabled={busy()} onClick={remove}>
                Remove
              </button>
            </div>
          )}
        </Show>
        <button type="button" class="cell action" disabled={busy()} onClick={install}>
          {p.bridge ? 'Reinstall Bridge…' : 'Install Bridge…'}
        </button>
      </Section>

      <Show when={created()}>
        {c => (
          <Sheet
            open
            title="Install Bridge"
            onClose={() => {
              setCreated(null);
              p.onChange();
            }}
          >
            <Section foot="Needs Docker. Run one of these on a computer at home that stays on. The command holds a secret token and is only shown once.">
              <CopyCell label="macOS / Linux" value={c().install.unix} />
              <CopyCell label="Windows (PowerShell)" value={c().install.windows} />
            </Section>
          </Sheet>
        )}
      </Show>
    </>
  );
}
