import Join from './pages/Join';
import '@ex-operato/design-kit/styles.css';
import './styles.css';
import Login from './pages/Login';
import {client} from './lib/client';
import History from './pages/History';
import Cameras from './pages/Cameras';
import Register from './pages/Register';
import Settings from './pages/Settings';
import {SIGNUP_DISABLED} from './config';
import Dashboard from './pages/Dashboard';
import {Layout} from './components/Layout';
import {StrictMode, useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import CameraDetail from './pages/CameraDetail';
import ResetPassword from './pages/ResetPassword';
import Notifications from './pages/Notifications';
import ForgotPassword from './pages/ForgotPassword';
import {InstallGate} from './components/InstallGate';
import {interceptLinks} from '@ex-operato/design-kit';
import {Redirect, Route, Switch, useLocation} from 'wouter';

function Links() {
  const [, navigate] = useLocation();
  useEffect(() => interceptLinks(navigate), [navigate]);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent<{type?: string; url?: string}>) => {
      if (e.data?.type === 'navigate' && e.data.url?.startsWith('/')) navigate(e.data.url);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [navigate]);
  return null;
}

const LoginRedirect = () => <Redirect to="/login" replace />;

client.start();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Links />
    <InstallGate>
      <Switch>
        <Route path="/login" component={Login} />
        <Route path="/register" component={SIGNUP_DISABLED ? LoginRedirect : Register} />
        <Route path="/forgot-password" component={ForgotPassword} />
        <Route path="/reset-password" component={ResetPassword} />
        <Route path="/join/:token" component={Join} />
        <Route>
          <Layout>
            <Switch>
              <Route path="/" component={Dashboard} />
              <Route path="/cameras" component={Cameras} />
              <Route path="/cameras/:id" component={CameraDetail} />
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
    </InstallGate>
  </StrictMode>,
);
