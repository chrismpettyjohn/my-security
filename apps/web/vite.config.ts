import {readFileSync} from 'node:fs';
import react from '@vitejs/plugin-react';
import {createRequire} from 'node:module';
import {defineConfig, type Plugin} from 'vite';

function kitServiceWorker(): Plugin {
  const source = () => readFileSync(createRequire(import.meta.url).resolve('@ex-operato/api-kit/sw.js'), 'utf8');
  return {
    name: 'kit-service-worker',
    configureServer(server) {
      server.middlewares.use('/sw.js', (_req, res) => {
        res.setHeader('content-type', 'text/javascript');
        res.setHeader('cache-control', 'no-cache');
        res.end(source());
      });
    },
    generateBundle() {
      this.emitFile({type: 'asset', fileName: 'sw.js', source: source()});
    },
  };
}

export default defineConfig({
  plugins: [react(), kitServiceWorker()],
  envPrefix: ['VITE_', 'DISABLE_SIGNUP'],
  server: {host: 'localhost', port: 5174, strictPort: true},
});
