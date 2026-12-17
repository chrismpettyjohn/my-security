import {useLocation} from 'wouter';
import {Glyph, TILE} from './icons';
import {Outcome} from './ConnectSheet';
import {useState, type FormEvent} from 'react';
import {useAuth, useRealtime} from '../lib/client';
import {homeApi, setCurrentHome, useCurrentHome, useHomeKey} from '../lib/home';
import {HOME_ROLE_RANK, type CreatedInvite, type FamilyMember, type FamilyRole, type FamilyView, type HomeRole} from '@security/shared';
import {Avatar, Button, Cell, Field, IconTile, ListSection, Row, Segmented, Sheet, useAction, useResource} from '@ex-operato/design-kit';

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
            lead={<Avatar name={m.displayName} size={32} />}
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
            title={i.email || 'Pending invite'}
            detail={`Invited · ${ROLE_LABEL[i.role]} · expires ${new Date(i.expiresAt).toLocaleDateString([], {month: 'short', day: 'numeric'})}`}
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
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<CreatedInvite | null>(null);
  const {busy, error, run} = useAction();

  const send = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => setSent(await homeApi<CreatedInvite>('/family/invites', {body: {email: email.trim(), role}})));
  };
  const another = () => {
    setSent(null);
    setEmail('');
  };

  return (
    <Sheet open title="Invite to Family" onClose={p.onClose}>
      {sent ? (
        <div className="invite-sent">
          <Outcome
            ok
            title={`Invite sent to ${sent.email}`}
            detail={`They’ll join as ${ROLE_LABEL[role].toLowerCase()} once they accept. The invite expires in 7 days.`}
          />
          <Button block onClick={p.onClose}>
            Done
          </Button>
          <Button block variant="secondary" onClick={another}>
            Invite Someone Else
          </Button>
        </div>
      ) : (
        <form className="invite-form" onSubmit={send}>
          <Field
            label="Their email"
            name="email"
            type="email"
            autoComplete="off"
            inputMode="email"
            required
            autoFocus
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
          <ListSection foot={error ? <span className="dk-error">{error}</span> : ROLE_HELP[role]}>
            <Cell title="Role" trailing={<Segmented label="Role" value={role} options={ROLE_OPTIONS} onChange={setRole} />} />
          </ListSection>
          <Button block type="submit" disabled={busy}>
            {busy ? 'Sending…' : 'Send Invite'}
          </Button>
        </form>
      )}
    </Sheet>
  );
}
