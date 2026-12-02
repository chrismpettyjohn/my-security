import {token} from './lib/api';
import Login from './pages/Login';
import {render} from 'solid-js/web';
import './styles.css';
import History from './pages/History';
import Settings from './pages/Settings';
import {Show, type JSX} from 'solid-js';
import {UserMenu} from './lib/UserMenu';
import Dashboard from './pages/Dashboard';
import AuthCallback from './pages/AuthCallback';
import {Router, Route, A, Navigate, type RouteSectionProps} from '@solidjs/router';

function Layout(props: RouteSectionProps) {
  return (
    <Show when={token()} fallback={<Navigate href="/login" />}>
      <header class="navbar">
        <div class="navbar-inner">
          <A href="/" class="brand">
            <span class="brand-badge">
              <img class="brand-mark" src="/logo.svg" alt="" />
            </span>
            MySecurity
          </A>
          <nav class="nav-links">
            <A href="/" end>
              Dashboard
            </A>
            <A href="/history">History</A>
          </nav>
          <UserMenu />
        </div>
      </header>
      <main>{props.children as JSX.Element}</main>
    </Show>
  );
}

render(
  () => (
    <Router>
      <Route path="/login" component={Login} />
      <Route path="/auth/callback" component={AuthCallback} />
      <Route path="/" component={Layout}>
        <Route path="/" component={Dashboard} />
        <Route path="/history" component={History} />
        <Route path="/settings" component={Settings} />
        <Route path="*" component={() => <Navigate href="/" />} />
      </Route>
    </Router>
  ),
  document.getElementById('root')!,
);
