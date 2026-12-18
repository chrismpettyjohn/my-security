import {UserMenu} from './UserMenu';
import {HomeMenu} from './HomeMenu';
import type {ReactNode} from 'react';
import {Redirect} from 'wouter';
import {useAuth} from '../lib/client';
import {PushPrompt} from './PushPrompt';
import {useCurrentHome} from '../lib/home';
import {Brand, Container, Navbar} from '@ex-operato/design-kit';

export function Layout(props: {children: ReactNode}) {
  const token = useAuth(s => s.token);
  const home = useCurrentHome(s => s.home);
  if (!token) return <Redirect to="/login" replace />;
  return (
    <>
      <Navbar
        tone="tinted"
        tint="#5e5ce6"
        brand={<Brand href="/" mark={<img src="/logo.svg" alt="" />} name="MySecurity" />}
      >
        <HomeMenu />
        <UserMenu />
      </Navbar>
      <Container key={home ?? ''}>{props.children}</Container>
      <PushPrompt />
    </>
  );
}
