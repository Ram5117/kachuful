import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function resolveClientVersion(): string {
  const explicit = process.env.VITE_APP_VERSION?.trim();
  if (explicit) return explicit;

  const renderCommit = process.env.RENDER_GIT_COMMIT?.trim();
  if (renderCommit) return renderCommit.slice(0, 7);

  try {
    const hash = execSync('git rev-parse --short HEAD', {
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 1500,
    })
      .toString()
      .trim();
    if (hash) return hash;
  } catch {
    // Ignore when .git is absent
  }

  try {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const pkgPath = path.resolve(__dirname, '../server/package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    if (pkg.version) return pkg.version;
  } catch {
    // Fallback below
  }

  return '1.0.0';
}

const appVersion = resolveClientVersion();

function serviceWorkerVersionPlugin(version: string) {
  return {
    name: 'kachuful-sw-version',
    writeBundle(options: { dir?: string }) {
      const outDir = options.dir ? path.resolve(options.dir) : path.resolve(__dirname, 'dist');
      const swPath = path.join(outDir, 'sw.js');
      if (fs.existsSync(swPath)) {
        const stamp = `${version}-${Date.now()}`;
        const updated = fs
          .readFileSync(swPath, 'utf8')
          .replace(/__SW_CACHE_VERSION__/g, stamp);
        fs.writeFileSync(swPath, updated, 'utf8');
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorkerVersionPlugin(appVersion)],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/socket.io': {
        target: 'http://localhost:3001',
        ws: true,
        changeOrigin: true,
      },
      '/healthz': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/health': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
