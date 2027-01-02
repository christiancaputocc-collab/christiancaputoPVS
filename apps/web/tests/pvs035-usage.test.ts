import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/app/(shell)/page';
import { GET } from '@/app/app/(shell)/usage/export/route';
import { loadItemUsageAction, saveUsagePreferencesAction } from '@/app/app/(shell)/usageActions';
import { P } from '@pvs/shared';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

const ITEM = '11111111-1111-4111-8111-111111111111';
const rpc = vi.fn();
const shell = vi.hoisted(() => ({ role: 'inventory_manager' as string }));

vi.mock('@/lib/supabase/server', () => ({
  supabaseServer: async () => ({
    from: (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () =>
          table === 'usage_graph_preferences'
            ? { data: null, error: null }
            : {
                data: {
                  id: ITEM,
                  name: 'Test Exam Gloves M',
                  product_group: 'not_medication',
                  strength: null,
                  dosage_form: null,
                  unit: 'box',
                },
                error: null,
              },
      };
      return chain;
    },
    rpc,
  }),
}));
vi.mock('@/lib/session', () => ({
  requireShell: async () => ({
    clinic: { id: 'clinic-a', name: 'Test Clinic A' },
    role: shell.role,
    session: { role: shell.role },
  }),
}));
vi.mock('@/lib/usageData', () => ({
  loadTopDispensed: async () => ({
    from: '2026-12-03',
    to: '2027-01-01',
    time_zone: 'America/Chicago',
    default_unit: 'mL',
    units: [],
  }),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
  useRouter: () => ({ refresh: () => undefined, replace: () => undefined }),
}));

describe('PVS-035 server guards and wiring', () => {
  beforeEach(() => {
    shell.role = 'inventory_manager';
    rpc.mockReset();
  });

  it('puts the usage card on item detail only for admins, after lots', () => {
    const page = read('../app/app/(shell)/inventory/[itemId]/page.tsx');
    expect(page).toContain('UsageGraph');
    expect(page).toContain('loadItemUsage');
    expect(page).toContain('{admin ? (');
    expect(page.indexOf('<UsageGraph')).toBeGreaterThan(page.indexOf('h-lots'));
    expect(page.indexOf('<UsageGraph')).toBeLessThan(page.indexOf('h-moves'));
  });

  it('lands every role on Home, with the password-saved banner and Top 10 only for admins', () => {
    const home = read('../app/app/(shell)/page.tsx');
    const inventory = read('../app/app/(shell)/inventory/page.tsx');
    const auth = read('../app/app/auth-actions.ts');
    const change = read('../app/app/change-password/page.tsx');
    const choose = read('../app/app/choose-clinic/page.tsx');
    const nav = read('../components/AppShell.tsx');
    expect(home).toContain('TopDispensedCard');
    expect(home).toContain('isAdminRole');
    expect(home).toContain("sp.saved === 'password'");
    expect(home).toContain('P.passwordSavedBanner');
    expect(inventory).toContain("sp.saved === 'password'");
    expect(inventory).toContain('P.passwordSavedBanner');
    expect(auth).toContain('landingPath(session.role)');
    expect(auth).toContain('?saved=password');
    expect(change).toContain('landingPath(session.role)');
    expect(choose).toContain('landingPath(session.role)');
    expect(nav).toContain("href: '/app'");
    expect(nav).toContain('P.nav.home');
  });

  it('returns 403 on the export route for non-admins', async () => {
    shell.role = 'staff_member';
    const res = await GET(
      new Request('http://localhost/app/usage/export?kind=item&choice=screen&item=' + ITEM),
    );
    expect(res.status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses usage actions for a staff member', async () => {
    shell.role = 'veterinarian';
    await expect(loadItemUsageAction(ITEM, '30d')).resolves.toEqual({ ok: false, forbidden: true });
    await expect(saveUsagePreferencesAction(true, false)).resolves.toEqual({ ok: false });
  });

  it('shows the password-saved banner on Home for an Inventory manager', async () => {
    shell.role = 'inventory_manager';
    const html = renderToStaticMarkup(
      await HomePage({ searchParams: Promise.resolve({ saved: 'password' }) }),
    );
    expect(html).toContain(P.passwordSavedBanner);
    expect(html).toContain(P.homeTitle);
  });

  it('shows Home and the password-saved banner for a staff member, without Top 10', async () => {
    shell.role = 'staff_member';
    const html = renderToStaticMarkup(
      await HomePage({ searchParams: Promise.resolve({ saved: 'password' }) }),
    );
    expect(html).toContain(P.passwordSavedBanner);
    expect(html).toContain(P.homeTitle);
    expect(html).toContain(P.dispense);
    expect(html).not.toContain(P.usageTopHeading);
  });
});
