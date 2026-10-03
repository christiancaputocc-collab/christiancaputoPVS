import { secureStorage } from '../src/lib/storage';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => {
    if (v.length > 2048) throw new Error('SecureStore value too large');
    mockStore.set(k, v);
  },
  deleteItemAsync: async (k: string) => void mockStore.delete(k),
}));

describe('secure session storage', () => {
  beforeEach(() => mockStore.clear());

  it('round-trips a session larger than one SecureStore value by chunking', async () => {
    const big = 'x'.repeat(5000);
    await secureStorage.setItem('sb-127-auth-token', big);
    expect(await secureStorage.getItem('sb-127-auth-token')).toBe(big);
    expect([...mockStore.keys()].length).toBeGreaterThan(2);
  });

  it('removes every chunk on sign-out', async () => {
    await secureStorage.setItem('k', 'y'.repeat(4000));
    await secureStorage.removeItem('k');
    expect(mockStore.size).toBe(0);
    expect(await secureStorage.getItem('k')).toBeNull();
  });

  it('replaces a shorter value without leaving old chunks behind', async () => {
    await secureStorage.setItem('k', 'a'.repeat(4000));
    await secureStorage.setItem('k', 'b');
    expect(await secureStorage.getItem('k')).toBe('b');
    expect(mockStore.size).toBe(2);
  });
});
