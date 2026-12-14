import {useAuth} from '../lib/api';
import {UserMenu} from './UserMenu';
import {Link, Redirect} from 'wouter';
import {reconnectDiscord} from '../lib/signin';
import {useEffect, type ReactNode} from 'react';
import {Brand, Container, Navbar} from '@ex-operato/design-kit';

export function Layout(props: {children: ReactNode}) {
  const token = useAuth(s => s.token);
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
        <UserMenu />
      </Navbar>
      <Container>{props.children}</Container>
    </>
  );
}
