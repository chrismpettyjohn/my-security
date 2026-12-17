import {useState} from 'react';
import {useLocation} from 'wouter';
import {Glyph, TILE} from './icons';
import {useAuth, useRealtime} from '../lib/client';
import {homeApi, setCurrentHome, useCurrentHome, useHomeKey} from '../lib/home';
import {HOME_ROLE_RANK, type CreatedInvite, type FamilyMember, type FamilyRole, type FamilyView, type HomeRole} from '@security/shared';
import {Avatar, Button, Cell, CopyCell, IconTile, ListSection, Row, Segmented, Sheet, useAction, useResource} from '@ex-operato/design-kit';

const ROLE_LABEL: Record<HomeRole, string> = {owner: 'Owner', admin: 'Admin', member: 'Member'};
const ROLE_OPTIONS = (['member', 'admin'] as const).map(value => ({value, label: ROLE_LABEL[value]}));
const ROLE_HELP: Record<FamilyRole, string> = {
  member: 'Members can see the home and arm or disarm it.',
  admin: 'Admins can also change sync settings and manage the family.',
};

export function FamilySection(p: {role: HomeRole}) {
  const me = useAuth(s => s.me?.id);
  const [, nav] = useLocation();
  const family = useResource(useHomeKey(), () => homeApi<FamilyView>('/family'));
  useRealtime('family', e => {
    if (e.home === useCurrentHome.getState().home) void family.refetch();
  });
  const {busy, error, run} = useAction();
  const [inviting, setInviting] = useState(false);
  const isAdmin = HOME_ROLE_RANK[p.role] >= HOME_ROLE_RANK.admin;

  const setRole = (m: FamilyMember, role: FamilyRole) =>
    run(async () => {
      await homeApi(`/family/members/${m.userId}`, {method: 'PATCH', body: {role}});
      await family.refetch();
    });
  const remove = (m: FamilyMember) =>
    confirm(`Remove ${m.displayName} from this home?`) &&
    run(async () => {
      await homeApi(`/family/members/${m.userId}`, {method: 'DELETE'});
      await family.refetch();
    });
  const leave = () =>
    me &&
    confirm('Leave this home? You will need a new invite to get back in.') &&
    run(async () => {
      await homeApi(`/family/members/${me}`, {method: 'DELETE'});
      setCurrentHome(me);
      nav('/');
    });
  const revoke = (id: string) =>
    run(async () => {
      await homeApi(`/family/invites/${id}`, {method: 'DELETE'});
      await family.refetch();
    });

  const f = family.data;
  return (
    <>
      <ListSection
        title={
          <Row gap={8}>
            <IconTile color={TILE.family}>{Glyph.people()}</IconTile>
            Family
          </Row>
        }
        foot={
          error ? (
            <span className="dk-error">{error}</span>
          ) : (
            'Everyone here can see this home, arm and disarm it, and gets its alerts. Admins can also change settings and invite people.'
          )
        }
      >
        {f?.members.map(m => (
          <Cell
            key={m.userId}
            lead={<Avatar name={m.displayName} src={m.avatarUrl} size={32} />}
            title={m.userId === me ? `${m.displayName} (you)` : m.displayName}
            detail={!isAdmin || m.role === 'owner' ? ROLE_LABEL[m.role] : undefined}
            trailing={
              isAdmin && m.role !== 'owner' ? (
                <Row gap={8}>
                  <select
                    aria-label={`${m.displayName}'s role`}
                    value={m.role}
                    disabled={busy}
                    onChange={e => setRole(m, e.currentTarget.value as FamilyRole)}
                  >
                    {ROLE_OPTIONS.map(o => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  {m.userId !== me && (
                    <Button variant="gray" size="sm" disabled={busy} onClick={() => remove(m)}>
                      Remove
                    </Button>
                  )}
                </Row>
              ) : undefined
            }
          />
        ))}
        {f?.invites.map(i => (
          <Cell
            key={i.id}
            title={`Pending invite · ${ROLE_LABEL[i.role]}`}
            detail={`Expires at ${new Date(i.expiresAt).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}`}
            trailing={
              <Button variant="gray" size="sm" disabled={busy} onClick={() => revoke(i.id)}>
                Revoke
              </Button>
            }
          />
        ))}
        {isAdmin && (
          <Cell action disabled={busy} onClick={() => setInviting(true)}>
            Invite to Family…
          </Cell>
        )}
        {p.role !== 'owner' && (
          <Cell danger disabled={busy} onClick={leave}>
            Leave This Home
          </Cell>
        )}
      </ListSection>

      {inviting && (
        <InviteSheet
          onClose={() => {
            setInviting(false);
            void family.refetch();
          }}
        />
      )}
    </>
  );
}

function InviteSheet(p: {onClose: () => void}) {
  const [role, setRole] = useState<FamilyRole>('member');
  const [created, setCreated] = useState<CreatedInvite | null>(null);
  const {busy, error, run} = useAction();

  const create = () => run(async () => setCreated(await homeApi<CreatedInvite>('/family/invites', {body: {role}})));

  return (
    <Sheet open title="Invite to Family" onClose={p.onClose}>
      {created ? (
        <ListSection foot={'Send this link to the person you’re inviting. It works once and expires in an hour.'}>
          <CopyCell label={`Invite as ${ROLE_LABEL[role]}`} value={created.url} />
        </ListSection>
      ) : (
        <ListSection foot={error ? <span className="dk-error">{error}</span> : ROLE_HELP[role]}>
          <Cell title="Role" trailing={<Segmented label="Role" value={role} options={ROLE_OPTIONS} onChange={setRole} />} />
          <Cell action disabled={busy} onClick={create}>
            Create Invite Link
          </Cell>
        </ListSection>
      )}
    </Sheet>
  );
}
