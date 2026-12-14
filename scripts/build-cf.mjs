import path from 'node:path';
import fs from 'node:fs/promises';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const root = process.cwd();
const outRoot = path.join(root, '.cloudflare', 'output', 'v1');
const workerDir = path.join(outRoot, 'workers', 'default');
const bundleDir = path.join(workerDir, 'bundle');
const assetsDir = path.join(workerDir, 'assets');

await fs.rm(outRoot, { recursive: true, force: true });
await fs.mkdir(bundleDir, { recursive: true });

// 1. Bundle src/worker.ts into single ESM Worker module
await build({
  entryPoints: [path.join(root, 'src', 'worker.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  outfile: path.join(bundleDir, 'index.js'),
  minify: true,
});

// 2. Copy dist/ static assets into .cloudflare/output/v1/workers/default/assets
await fs.cp(path.join(root, 'dist'), assetsDir, { recursive: true, dereference: true });

// 3. Write root config.json
await fs.writeFile(
  path.join(outRoot, 'config.json'),
  JSON.stringify(
    {
      settings: {
        accountId: 'YOUR_CLOUDFLARE_ACCOUNT_ID',
      },
      buildContext: {
        isPreview: false,
      },
    },
    null,
    2
  )
);

// 4. Write workers/default/worker.config.json
await fs.writeFile(
  path.join(workerDir, 'worker.config.json'),
  JSON.stringify(
    {
      name: 'selfhostalt',
      compatibilityDate: '2026-11-25',
      domains: ['selfhostalt.com', 'www.selfhostalt.com'],
      manifest: {
        type: 'complete',
        mainModule: 'index.js',
        modules: {
          'index.js': { type: 'esm' },
        },
      },
      assets: {
        runWorkerFirst: true,
        notFoundHandling: '404-page',
      },
      env: {
        ASSETS: { type: 'assets' },
        DB: {
          type: 'd1',
          id: 'e25f3ff0-d76c-4f7f-9f7e-697c61a55e71',
          name: 'selfhostalt-db',
        },
        ADMIN_PASSWORD: { type: 'secret' },
        SESSION_SECRET: { type: 'secret' },
        RESEND_API_KEY: { type: 'secret' },
      },
    },
    null,
    2
  )
);

console.log('✓ Built .cloudflare/output/v1 (Worker bundle + static assets)');
