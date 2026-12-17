import '@ex-operato/design-kit/styles.css';
import './styles.css';
import Join from './pages/Join';
import Login from './pages/Login';
import {client} from './lib/client';
import History from './pages/History';
import Settings from './pages/Settings';
import Dashboard from './pages/Dashboard';
import {Layout} from './components/Layout';
import {StrictMode, useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import AuthCallback from './pages/AuthCallback';
import Notifications from './pages/Notifications';
import {interceptLinks} from '@ex-operato/design-kit';
import {Redirect, Route, Switch, useLocation} from 'wouter';

function Links() {
  const [, navigate] = useLocation();
  useEffect(() => interceptLinks(navigate), [navigate]);
  return null;
}

client.start();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Links />
    <Switch>
      <Route path="/login" component={Login} />
      <Route path="/auth/callback" component={AuthCallback} />
      <Route path="/join/:token" component={Join} />
      <Route>
        <Layout>
          <Switch>
            <Route path="/" component={Dashboard} />
            <Route path="/history" component={History} />
            <Route path="/settings" component={Settings} />
            <Route path="/notifications" component={Notifications} />
            <Route>
              <Redirect to="/" replace />
            </Route>
          </Switch>
        </Layout>
      </Route>
    </Switch>
  </StrictMode>,
);
