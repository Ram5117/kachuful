import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  allowedOrigins: string[];
  allowAnyDevOrigin: boolean;
  appVersion: string;
  bootId: string;
}

const PRIVATE_LAN_HOST_RE =
  /^(localhost|127\.0\.0\.1|\[::1\]|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})$/;

function parsePort(raw: string | undefined): number {
  if (!raw || raw.trim() === '') return 3001;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid PORT environment variable: "${raw}". Expected an integer 1..65535.`);
  }
  return parsed;
}

function parseAllowedOrigins(
  raw: string | undefined,
  isProduction: boolean
): { allowedOrigins: string[]; allowAnyDevOrigin: boolean } {
  const trimmed = raw?.trim() ?? '';

  if (isProduction) {
    if (!trimmed) {
      throw new Error(
        'Missing CLIENT_ORIGIN environment variable in production. Set CLIENT_ORIGIN to a comma-separated list of allowed frontend URLs (e.g. https://kachuful-web.onrender.com).'
      );
    }
    if (trimmed.includes('*')) {
      throw new Error(
        'Invalid CLIENT_ORIGIN in production: wildcard "*" is not allowed. Specify explicit origin URLs.'
      );
    }
  }

  if (!trimmed || trimmed === '*') {
    return { allowedOrigins: [], allowAnyDevOrigin: true };
  }

  const entries = trimmed
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  if (isProduction && entries.length === 0) {
    throw new Error('CLIENT_ORIGIN in production must contain at least one valid origin URL.');
  }

  const allowedOrigins: string[] = [];
  for (const entry of entries) {
    let parsed: URL;
    try {
      parsed = new URL(entry);
    } catch {
      throw new Error(`Invalid URL in CLIENT_ORIGIN: "${entry}". Expected http:// or https:// URL.`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Invalid protocol in CLIENT_ORIGIN: "${entry}". Use http:// or https://.`);
    }
    allowedOrigins.push(parsed.origin);
  }

  return { allowedOrigins, allowAnyDevOrigin: false };
}

function resolveBuildVersion(): string {
  const explicit = process.env.APP_VERSION?.trim();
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
    const pkgPath = path.resolve(__dirname, '../package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    if (pkg.version) return pkg.version;
  } catch {
    // Fallback below
  }

  return '1.0.0';
}

export function loadServerConfig(): ServerConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';
  const port = parsePort(process.env.PORT);
  const { allowedOrigins, allowAnyDevOrigin } = parseAllowedOrigins(
    process.env.CLIENT_ORIGIN,
    isProduction
  );

  return {
    port,
    nodeEnv,
    isProduction,
    allowedOrigins,
    allowAnyDevOrigin,
    appVersion: resolveBuildVersion(),
    bootId: crypto.randomUUID(),
  };
}

export function isOriginAllowed(origin: string | undefined, config: ServerConfig): boolean {
  if (!origin) return true;

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  if (config.allowedOrigins.includes(parsed.origin)) {
    return true;
  }

  if (!config.isProduction) {
    if (config.allowAnyDevOrigin) return true;
    const host = parsed.hostname.toLowerCase();
    if (PRIVATE_LAN_HOST_RE.test(host)) {
      return true;
    }
  }

  return false;
}
