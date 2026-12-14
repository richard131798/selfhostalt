import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  accountId: 'YOUR_CLOUDFLARE_ACCOUNT_ID',
  worker: {
    name: 'selfhostalt',
    entrypoint: './src/worker.ts',
    compatibilityDate: '2026-11-25',
    domains: ['selfhostalt.com', 'www.selfhostalt.com'],
    assets: {
      runWorkerFirst: true,
      notFoundHandling: '404-page',
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({
        id: 'e25f3ff0-d76c-4f7f-9f7e-697c61a55e71',
        name: 'selfhostalt-db',
      }),
      ADMIN_PASSWORD: bindings.secret(),
      SESSION_SECRET: bindings.secret(),
      RESEND_API_KEY: bindings.secret(),
    },
  },
});
