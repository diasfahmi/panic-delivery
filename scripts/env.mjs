// Reads the PUBLIC backend config (Supabase URL + publishable key) from env vars or .env,
// and refuses anything that looks like a secret. Shared by the build script and vite.config.js.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function loadDotEnv(root) {
  const envFile = join(root, '.env');
  if (!existsSync(envFile)) return;
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

// Returns { supabaseUrl, supabaseAnonKey } (both '' = offline mode). Throws on unsafe values.
export function publicConfig(root) {
  loadDotEnv(root);
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_ANON_KEY || '').trim();
  if (url && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) {
    throw new Error(`SUPABASE_URL does not look like https://<ref>.supabase.co (got "${url}")`);
  }
  // The most dangerous mistake: shipping a service_role / secret key to browsers.
  const isSecret = /^sb_secret_/.test(key) || (() => {
    try { return JSON.parse(Buffer.from(key.split('.')[1] || '', 'base64url').toString()).role === 'service_role'; } catch { return false; }
  })();
  if (isSecret) throw new Error('SUPABASE_ANON_KEY is a SECRET/service_role key. Use the publishable (anon) key instead.');
  return { supabaseUrl: url.replace(/\/$/, ''), supabaseAnonKey: key };
}
