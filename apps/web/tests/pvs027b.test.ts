import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadAccountHistory } from '@/app/app/(shell)/users/actions';

/** LAYOUT-027b: per-person Account history at the end of Manage. Supabase and Next are stubbed. */
const rpc = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ supabaseServer: async () => ({ rpc }) }));
vi.mock('@/lib/session', () => ({
  requireShell: async () => ({
    clinic: { id: 'clinic-a', name: 'Test Clinic A' },
    session: { role: 'owner' },
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
const here = fileURLToPath(new URL('.', import.meta.url));
const read = (p: string) => readFileSync(resolve(here, '..', p), 'utf8');

describe('LAYOUT-027b loadAccountHistory', () => {
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockResolvedValue({ data: { total: 0, lines: [] }, error: null });
  });
  it('the Users page call is unchanged: no person parameter is sent', async () => {
    await loadAccountHistory('last_90', null, null, 25);
    expect(rpc).toHaveBeenCalledWith('account_history', {
      p_clinic: 'clinic-a',
      p_range: 'last_90',
      p_from: null,
      p_to: null,
      p_limit: 25,
    });
  });
  it('Manage sends the person as p_account, with the same range and paging', async () => {
    await loadAccountHistory('custom', '2026-10-01', '2026-10-13', 50, 'acct-1');
    expect(rpc).toHaveBeenCalledWith('account_history', {
      p_clinic: 'clinic-a',
      p_range: 'custom',
      p_from: '2026-10-01',
      p_to: '2026-10-13',
      p_limit: 50,
      p_account: 'acct-1',
    });
  });
  it('a refusal and a failure keep their existing states', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'pvs:not_allowed' } });
    expect(await loadAccountHistory('last_90', null, null, 25, 'acct-1')).toEqual({
      ok: false,
      refused: true,
    });
    rpc.mockResolvedValue({ data: null, error: { message: 'fetch failed' } });
    expect(await loadAccountHistory('last_90', null, null, 25, 'acct-1')).toEqual({
      ok: false,
      refused: false,
    });
    expect(await loadAccountHistory('last_365', null, null, 25, 'acct-1')).toEqual({
      ok: false,
      refused: true,
    });
  });
});

describe('LAYOUT-027b placement and states (source)', () => {
  const users = read('app/app/(shell)/users/UsersClient.tsx');
  const manage = users.slice(
    users.indexOf('function ManageForm('),
    users.indexOf('function ReactivateForm('),
  );
  it('Manage ends with the person history, after the form (outside Save and Cancel)', () => {
    const formEnd = manage.lastIndexOf('</form>');
    const hist = manage.indexOf('<AccountHistory');
    expect(hist).toBeGreaterThan(formEnd);
    expect(manage.slice(hist)).toMatch(/account=\{a\.id\}/);
    expect(manage.indexOf('dialog-actions')).toBeLessThan(formEnd);
  });
  it('the component is collapsed on mount and uses the card list for a person', () => {
    const h = read('app/app/(shell)/users/AccountHistory.tsx');
    expect(h).toContain('const [expanded, setExpanded] = useState(false);');
    expect(h).toContain('history-person');
    const css = read('app/globals.css');
    expect(css).toMatch(/\.history-person \.table-container\.responsive \{\s*display: none;/);
    expect(css).toMatch(/\.history-person \.card-list \{\s*display: flex;/);
  });
  it('the Users page keeps the clinic-wide history with no person', () => {
    const page = read('app/app/(shell)/users/page.tsx');
    expect(page).toMatch(/<AccountHistory[^>]*initial=/);
    expect(page).not.toMatch(/<AccountHistory[^>]*account=/);
  });
});
