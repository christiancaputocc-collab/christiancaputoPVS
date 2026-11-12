/** Local Supabase API port (`supabase start`). */
export const LOCAL_SUPABASE_PORT = '54321';
const LOCAL_FALLBACK = `http://127.0.0.1:${LOCAL_SUPABASE_PORT}`;
const LOOPBACK = new Set(['localhost', '127.0.0.1']);

/** Splits `scheme://host[:port]rest` without relying on React Native's partial `URL`. */
function parse(url: string) {
  const m = /^([a-z][a-z0-9+.-]*):\/\/(\[[^\]]+\]|[^/:?#]+)(?::(\d+))?(.*)$/i.exec(url);
  return m ? { host: m[2]!.toLowerCase(), port: m[3], rest: m[4] ?? '' } : null;
}

/**
 * PVS-028d-DEV: on a phone dev build, `localhost` means the phone itself, not the Mac running
 * `supabase start`. In dev only, a missing or loopback Supabase URL is pointed at the Metro dev
 * server's host (the Mac's LAN address from `expo-constants` hostUri), keeping the given port or
 * 54321, over http. A remote URL is never touched. Production requires the explicit env var.
 */
export function resolveSupabaseUrl({
  envUrl,
  isDev,
  hostUri,
}: {
  envUrl: string | undefined;
  isDev: boolean;
  hostUri: string | null | undefined;
}): string {
  const given = envUrl?.trim() ?? '';
  if (!isDev) {
    if (!given) throw new Error('EXPO_PUBLIC_SUPABASE_URL is required outside development.');
    return given;
  }
  const parsed = given ? parse(given) : null;
  if (given && (!parsed || !LOOPBACK.has(parsed.host))) return given; // remote: untouched
  const metroHost = hostUri?.trim().replace(/:\d+$/, '');
  if (!metroHost) return given || LOCAL_FALLBACK;
  const port = parsed?.port ?? LOCAL_SUPABASE_PORT;
  return `http://${metroHost}:${port}${parsed?.rest ?? ''}`;
}
