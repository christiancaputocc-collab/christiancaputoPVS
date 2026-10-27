import { describe, expect, it, vi } from 'vitest';
import { P } from '@pvs/shared';

/** QA-028a D2: an unchanged rename closes like Cancel, with no banner. */
const rpc = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ supabaseServer: async () => ({ rpc }) }));
vi.mock('@/lib/session', () => ({
  requireShell: async () => ({
    role: 'inventory_manager',
    clinic: { id: 'clinic-a', name: 'Test Clinic A' },
    session: { role: 'inventory_manager' },
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
const { renameLocation } = await import('@/app/app/(shell)/locations/actions');
const form = (v: Record<string, string>) => {
  const f = new FormData();
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  return f;
};

describe('QA-028a D2: rename to the same name', () => {
  it('closes with no success message when the database says unchanged', async () => {
    rpc.mockResolvedValueOnce({ data: 'unchanged', error: null });
    const r = await renameLocation(
      {},
      form({ location_id: 'l1', old_name: 'Fridge', name: 'Fridge' }),
    );
    expect(r.done).toBe(true);
    expect(r.success).toBeUndefined();
    expect(rpc).toHaveBeenLastCalledWith('rename_location', {
      p_clinic: 'clinic-a',
      p_location: 'l1',
      p_name: 'Fridge',
    });
  });
  it('still shows the banner for a real rename', async () => {
    rpc.mockResolvedValueOnce({ data: 'renamed', error: null });
    const r = await renameLocation(
      {},
      form({ location_id: 'l1', old_name: 'Fridge', name: 'Main fridge' }),
    );
    expect(r.success).toBe(P.saved.locationRenamed('Fridge', 'Main fridge'));
  });
  it('a refusal is still a field error', async () => {
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'pvs:location_taken', details: 'Truck' },
    });
    const r = await renameLocation(
      {},
      form({ location_id: 'l1', old_name: 'Fridge', name: 'truck' }),
    );
    expect(r.done).toBeUndefined();
    expect(r.errors?.name).toBe(P.locationTaken('Truck'));
  });
});
