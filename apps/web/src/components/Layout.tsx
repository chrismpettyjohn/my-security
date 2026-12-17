import {UserMenu} from './UserMenu';
import {HomeMenu} from './HomeMenu';
import {Link, Redirect} from 'wouter';
import {useCurrentHome} from '../lib/home';
import {useEffect, type ReactNode} from 'react';
import {useAuth, reconnectDiscord} from '../lib/client';
import {Brand, Container, Navbar} from '@ex-operato/design-kit';

export function Layout(props: {children: ReactNode}) {
  const token = useAuth(s => s.token);
  const home = useCurrentHome(s => s.home);
  const discordAppInstalled = useAuth(s => s.me?.discordAppInstalled);
  useEffect(() => {
    if (discordAppInstalled === false) reconnectDiscord();
  }, [discordAppInstalled]);
  if (!token) return <Redirect to="/login" replace />;
  return (
    <>
      <Navbar
        tone="tinted"
        tint="#5e5ce6"
        brand={
          <>
            <Brand href="/" mark={<img src="/logo.svg" alt="" />} name="MySecurity" />
            <nav className="nav-links">
              <Link href="/">Dashboard</Link>
              <Link href="/history">History</Link>
            </nav>
          </>
        }
      >
        <HomeMenu />
        <UserMenu />
      </Navbar>
      <Container key={home ?? ''}>{props.children}</Container>
    </>
  );
}
