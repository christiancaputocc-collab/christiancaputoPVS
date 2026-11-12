/** PVS-028d-DEV: Supabase URL resolution for a phone dev build. */
import { resolveSupabaseUrl } from '../src/lib/supabaseUrl';

const LAN = '192.168.1.20:8081';

describe('resolveSupabaseUrl (dev)', () => {
  it('missing URL → Metro host on 54321 over http', () => {
    expect(resolveSupabaseUrl({ envUrl: undefined, isDev: true, hostUri: LAN })).toBe(
      'http://192.168.1.20:54321',
    );
    expect(resolveSupabaseUrl({ envUrl: '  ', isDev: true, hostUri: LAN })).toBe(
      'http://192.168.1.20:54321',
    );
  });

  it('localhost → Metro host, keeping the given port', () => {
    expect(
      resolveSupabaseUrl({ envUrl: 'http://localhost:54321', isDev: true, hostUri: LAN }),
    ).toBe('http://192.168.1.20:54321');
    expect(
      resolveSupabaseUrl({ envUrl: 'http://localhost:55555', isDev: true, hostUri: LAN }),
    ).toBe('http://192.168.1.20:55555');
  });

  it('127.0.0.1 without a port → Metro host on 54321', () => {
    expect(resolveSupabaseUrl({ envUrl: 'http://127.0.0.1', isDev: true, hostUri: LAN })).toBe(
      'http://192.168.1.20:54321',
    );
  });

  it('hostUri without a port is used as is', () => {
    expect(
      resolveSupabaseUrl({ envUrl: 'http://127.0.0.1:54321', isDev: true, hostUri: 'mac.local' }),
    ).toBe('http://mac.local:54321');
  });

  it('remote URL is untouched', () => {
    const remote = 'https://abcdefgh.supabase.co';
    expect(resolveSupabaseUrl({ envUrl: remote, isDev: true, hostUri: LAN })).toBe(remote);
  });

  it('no hostUri → given URL, else http://127.0.0.1:54321', () => {
    expect(
      resolveSupabaseUrl({ envUrl: 'http://localhost:54321', isDev: true, hostUri: undefined }),
    ).toBe('http://localhost:54321');
    expect(resolveSupabaseUrl({ envUrl: undefined, isDev: true, hostUri: null })).toBe(
      'http://127.0.0.1:54321',
    );
  });
});

describe('resolveSupabaseUrl (production)', () => {
  it('requires the explicit env var', () => {
    expect(() => resolveSupabaseUrl({ envUrl: undefined, isDev: false, hostUri: LAN })).toThrow(
      /EXPO_PUBLIC_SUPABASE_URL/,
    );
    expect(() => resolveSupabaseUrl({ envUrl: '', isDev: false, hostUri: LAN })).toThrow();
  });

  it('never rewrites, even a loopback URL', () => {
    expect(
      resolveSupabaseUrl({ envUrl: 'http://localhost:54321', isDev: false, hostUri: LAN }),
    ).toBe('http://localhost:54321');
    expect(
      resolveSupabaseUrl({ envUrl: 'https://abcdefgh.supabase.co', isDev: false, hostUri: LAN }),
    ).toBe('https://abcdefgh.supabase.co');
  });
});
