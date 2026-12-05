import {api} from '../lib/api';
import {ago} from '../lib/format';
import {Glyph, TILE} from './icons';
import {createSignal, Show} from 'solid-js';
import type {CreatedBridge, Status} from '@security/shared';
import {Button, Cell, CopyCell, createAction, IconTile, ListSection, Row, Sheet, StatusDot} from '@ex-operato/design-kit';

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
      <ListSection
        title={
          <Row gap={8}>
            <IconTile color={TILE.bridge}>{Glyph.plug()}</IconTile>
            Bridge
          </Row>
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
            <span class="dk-error">{error()}</span>
          </Show>
        }
      >
        <Show when={p.bridge}>
          {b => (
            <Cell
              lead={
                <>
                  <IconTile color={TILE.bridge}>{Glyph.plug()}</IconTile>
                  <StatusDot corner tone={b().online ? 'ok' : 'idle'} />
                </>
              }
              title={b().hostname ?? 'New bridge'}
              detail={b().lastSeenAt ? `${b().online ? 'Online' : 'Offline'} · checked in ${ago(b().lastSeenAt)}` : 'Waiting for first check-in'}
              trailing={
                <Button variant="gray" size="sm" disabled={busy()} onClick={remove}>
                  Remove
                </Button>
              }
            />
          )}
        </Show>
        <Cell action disabled={busy()} onClick={install}>
          {p.bridge ? 'Reinstall Bridge…' : 'Install Bridge…'}
        </Cell>
      </ListSection>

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
            <ListSection foot="Needs Docker. Run one of these on a computer at home that stays on. The command holds a secret token and is only shown once.">
              <CopyCell label="macOS / Linux" value={c().install.unix} />
              <CopyCell label="Windows (PowerShell)" value={c().install.windows} />
            </ListSection>
          </Sheet>
        )}
      </Show>
    </>
  );
}
