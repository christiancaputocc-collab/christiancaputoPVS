import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { P } from '@pvs/shared';
import { adjustCountAction } from '@/app/app/(shell)/inventory/adjustActions';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

const ITEM = '11111111-1111-4111-8111-111111111111';
const LOT = '22222222-2222-4222-8222-222222222222';
const LOC = '33333333-3333-4333-8333-333333333333';

const rpc = vi.fn();
vi.mock('@/lib/supabase/server', () => ({
  supabaseServer: async () => ({
    from: (table: string) => {
      const result =
        table === 'items'
          ? { data: { id: ITEM, product_group: 'not_medication' }, error: null }
          : {
              data: { stock_lot_id: LOT, location_id: LOC, on_hand: 10 },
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
    role: 'inventory_manager',
    session: { role: 'inventory_manager' },
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));

describe('PVS-034 desktop Adjust count wiring', () => {
  it('shows Adjust count on the item page and hides it for controlled items', () => {
    const page = read('../app/app/(shell)/inventory/[itemId]/page.tsx');
    const ui = read('../components/AdjustCount.tsx');
    expect(page).toContain('AdjustCountButton');
    expect(ui).toContain('showAdjustCount');
    expect(ui).toContain('P.adjustCount');
    expect(ui).toContain('P.adjustSave');
    expect(ui).toContain('P.adjustNote');
    expect(ui).toContain('P.adjustBy');
    expect(ui).toContain('aria-label={P.adjustBy}');
    expect(P.adjustCount).toBe('Adjust count');
    expect(P.adjustBy).toBe('Adjust by');
    expect(P.adjustEnterNewCount).toBe('Enter a new count.');
    expect(P.adjustEnterChangeBy).toBe('Enter an amount to change by.');
  });

  it('saves through the adjust_count server action and maps ticket errors', () => {
    const action = read('../app/app/(shell)/inventory/adjustActions.ts');
    expect(action).toContain("rpc('adjust_count'");
    expect(action).toContain('isControlledGroup');
    expect(action).toContain('showAdjustCount');
    expect(action).toContain('isFiniteWholeQuantity');
    expect(action).toContain('adjustCountRefusal');
    expect(action).toContain('P.adjustSaved');
    expect(action).toContain('P.adjustFailed');
  });

  it('shows notes and before/after counts in Count history', () => {
    const page = read('../app/app/(shell)/inventory/[itemId]/page.tsx');
    expect(page).toContain('count_before');
    expect(page).toContain('count_after');
    expect(page).toContain('m.note');
    expect(page).toContain('P.col.oldValue');
    expect(page).toContain('P.col.newValue');
    expect(page).toContain("sp.saved === 'count'");
    expect(page).toContain('P.adjustSaved');
  });
});

describe('PVS-034 adjust_count database refusals', () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  const wasteForm = (quantity: string) => {
    const f = new FormData();
    f.set('item_id', ITEM);
    f.set('stock_lot_id', LOT);
    f.set('location_id', LOC);
    f.set('mode', 'change_by');
    f.set('quantity', quantity);
    f.set('reason', 'waste');
    f.set('note', '');
    return f;
  };

  it('shows the generic failure when the database refuses a wrong-direction or negative change', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'pvs:invalid:quantity' } });
    const refused = await adjustCountAction({}, wasteForm('1'));
    expect(refused.errors?.quantity).toBe(P.adjustFailed);
    expect(refused.errors?.quantity).not.toBe(P.adjustEnterChangeBy);
    expect(refused.errors?.quantity).not.toBe(P.adjustEnterNewCount);
    expect(refused.banner).toBeUndefined();
  });

  it('keeps the empty-quantity messages for empty, non-numeric, or decimal input', async () => {
    const empty = await adjustCountAction({}, wasteForm(''));
    expect(empty.errors?.quantity).toBe(P.adjustEnterChangeBy);
    const decimal = await adjustCountAction({}, wasteForm('1.5'));
    expect(decimal.errors?.quantity).toBe(P.adjustEnterChangeBy);
    expect(rpc).not.toHaveBeenCalled();
  });
});
