import '@ex-operato/design-kit/styles.css';
import './styles.css';
import Login from './pages/Login';
import {render} from 'solid-js/web';
import History from './pages/History';
import Settings from './pages/Settings';
import Dashboard from './pages/Dashboard';
import {Layout} from './components/Layout';
import {startRealtime} from './lib/realtime';
import {watchUnread} from './lib/notifications';
import AuthCallback from './pages/AuthCallback';
import Notifications from './pages/Notifications';
import {Navigate, Route, Router} from '@solidjs/router';

startRealtime();
watchUnread();

render(
  () => (
    <Router>
      <Route path="/login" component={Login} />
      <Route path="/auth/callback" component={AuthCallback} />
      <Route path="/" component={Layout}>
        <Route path="/" component={Dashboard} />
        <Route path="/history" component={History} />
        <Route path="/settings" component={Settings} />
        <Route path="/notifications" component={Notifications} />
        <Route path="*" component={() => <Navigate href="/" />} />
      </Route>
    </Router>
  ),
  document.getElementById('root')!,
);
