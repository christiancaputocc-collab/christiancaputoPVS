import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/app/(shell)/page';
import {
  dispenseAction,
  loadDispenseLotsAction,
  searchDispenseItemsAction,
} from '@/app/app/(shell)/dispenseActions';
import { P } from '@pvs/shared';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

const ITEM = '11111111-1111-4111-8111-111111111111';
const LOT = '22222222-2222-4222-8222-222222222222';
const LOC = '33333333-3333-4333-8333-333333333333';
const REQ = '44444444-4444-4444-8444-444444444444';

const rpc = vi.fn();
const shell = vi.hoisted(() => ({ role: 'inventory_manager' as string }));
const itemRow = vi.hoisted(() => ({
  product_group: 'not_medication' as string,
}));
const lotRow = vi.hoisted(() => ({
  on_hand: 10,
}));

vi.mock('@/lib/supabase/server', () => ({
  supabaseServer: async () => ({
    from: (table: string) => {
      const result =
        table === 'items'
          ? {
              data: {
                id: ITEM,
                name: 'Test Exam Gloves M',
                manufacturer: 'Brightwell Medical',
                product_group: itemRow.product_group,
                strength: null,
                dosage_form: null,
                unit: 'box',
              },
              error: null,
            }
          : {
              data: {
                stock_lot_id: LOT,
                lot_number: 'L-11',
                location_id: LOC,
                location_name: 'Test Loc C Truck',
                on_hand: lotRow.on_hand,
                expires_on: '2027-12-31',
                expiry_tag: null,
              },
              error: null,
            };
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => result,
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
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
  useRouter: () => ({ refresh: () => undefined, replace: () => undefined }),
}));

describe('PVS-036 wiring', () => {
  it('puts Dispense on Home and Item detail, and leaves Adjust count in place', () => {
    const home = read('../app/app/(shell)/page.tsx');
    const page = read('../app/app/(shell)/inventory/[itemId]/page.tsx');
    const ui = read('../components/Dispense.tsx');
    expect(home).toContain('DispenseHomeButton');
    expect(home).toContain('isAdminRole');
    expect(page).toContain('DispenseItemButton');
    expect(page.indexOf('<DispenseItemButton')).toBeLessThan(page.indexOf('<AdjustCountButton'));
    expect(ui).toContain('showDispense');
    expect(ui).toContain('P.dispenseSave');
    expect(ui).toContain('P.dispenseNoteHint');
    expect(ui).toContain('aria-haspopup="dialog"');
    expect(ui).toContain('role="combobox"');
    expect(P.adjustCount).toBe('Adjust count');
  });

  it('saves through dispense and never calls adjust_count', () => {
    const action = read('../app/app/(shell)/dispenseActions.ts');
    expect(action).toContain("rpc('dispense'");
    expect(action).toContain("rpc('search_dispense_items'");
    expect(action).toContain('apply_due_switches');
    expect(action).not.toContain("rpc('adjust_count'");
  });
});

describe('PVS-036 Home by role', () => {
  it('shows Dispense for a staff member and Top 10 only for an Inventory manager', async () => {
    shell.role = 'staff_member';
    const staff = renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({}) }));
    expect(staff).toContain(P.dispense);
    expect(staff).not.toContain(P.usageTopHeading);

    shell.role = 'inventory_manager';
    const im = renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({}) }));
    expect(im).toContain(P.dispense);
    expect(im).toContain(P.usageTopHeading);
  });
});

describe('PVS-036 server actions', () => {
  beforeEach(() => {
    rpc.mockReset();
    shell.role = 'inventory_manager';
    itemRow.product_group = 'not_medication';
    lotRow.on_hand = 10;
    rpc.mockImplementation(async (name: string) => {
      if (name === 'apply_due_switches') return { data: 0, error: null };
      if (name === 'search_dispense_items') {
        return {
          data: [
            {
              item_id: ITEM,
              item_name: 'Test Exam Gloves M',
              manufacturer: 'Brightwell Medical',
              product_group: 'not_medication',
              strength: null,
              dosage_form: null,
              ndc: null,
              unit: 'box',
              barcodes: ['0633333333333'],
              has_stock: true,
              match_count: 1,
            },
          ],
          error: null,
        };
      }
      if (name === 'dispense') {
        return {
          data: { change: -2, count_after: 8, stock_lot_id: LOT },
          error: null,
        };
      }
      return { data: null, error: null };
    });
  });

  const form = (quantity: string) => {
    const f = new FormData();
    f.set('item_id', ITEM);
    f.set('stock_lot_id', LOT);
    f.set('quantity', quantity);
    f.set('note', '');
    f.set('client_request_id', REQ);
    return f;
  };

  it('refuses a staff member on a Drug item and a controlled item', async () => {
    shell.role = 'staff_member';
    itemRow.product_group = 'non_controlled_drug';
    await expect(dispenseAction({}, form('1'))).resolves.toMatchObject({
      banner: P.dispenseNotAllowed,
    });
    itemRow.product_group = 'controlled_drug';
    await expect(dispenseAction({}, form('1'))).resolves.toMatchObject({
      banner: P.dispenseNotAllowed,
    });
    expect(rpc.mock.calls.some((c) => c[0] === 'dispense')).toBe(false);
  });

  it('saves a valid dispense and reuses the request id on retry', async () => {
    const first = await dispenseAction({}, form('2'));
    expect(first.ok).toBe(true);
    const second = await dispenseAction({}, form('2'));
    expect(second.ok).toBe(true);
    const dispenseCalls = rpc.mock.calls.filter((c) => c[0] === 'dispense');
    expect(dispenseCalls).toHaveLength(2);
    expect(dispenseCalls[0]?.[1].p_client_request_id).toBe(REQ);
    expect(dispenseCalls[1]?.[1].p_client_request_id).toBe(REQ);
  });

  it('retries through the action after the lot empties and returns the saved result', async () => {
    lotRow.on_hand = 5;
    rpc.mockImplementation(async (name: string) => {
      if (name === 'apply_due_switches') return { data: 0, error: null };
      if (name === 'dispense') {
        return {
          data: { change: -5, count_after: 0, stock_lot_id: LOT },
          error: null,
        };
      }
      return { data: null, error: null };
    });
    const first = await dispenseAction({}, form('5'));
    expect(first.ok).toBe(true);
    expect(first.saved?.remaining).toBe(0);
    lotRow.on_hand = 0;
    const retry = await dispenseAction({}, form('5'));
    expect(retry.ok).toBe(true);
    expect(retry.errors).toBeUndefined();
    expect(retry.saved?.remaining).toBe(0);
    expect(rpc.mock.calls.filter((c) => c[0] === 'dispense')).toHaveLength(2);
  });

  it('maps a below-zero refusal to the field error', async () => {
    rpc.mockImplementation(async (name: string) => {
      if (name === 'apply_due_switches') return { data: 0, error: null };
      return { data: null, error: { message: 'pvs:invalid:below_zero' } };
    });
    const refused = await dispenseAction({}, form('2'));
    expect(refused.errors?.quantity).toContain(P.adjustBelowZero);
  });

  it('searches through search_dispense_items and auto-selects one barcode match', async () => {
    const res = await searchDispenseItemsAction('0633333333333');
    expect(res.ok).toBe(true);
    expect(res.autoSelectId).toBe(ITEM);
  });

  it('loads lots only for an allowed item', async () => {
    const ok = await loadDispenseLotsAction(ITEM);
    expect(ok.ok).toBe(true);
    itemRow.product_group = 'controlled_drug';
    const refused = await loadDispenseLotsAction(ITEM);
    expect(refused.ok).toBe(false);
    expect(refused.error).toBe(P.dispenseNotAllowed);
  });
});
