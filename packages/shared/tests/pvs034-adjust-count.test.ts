import { describe, expect, it } from 'vitest';
import {
  P,
  adjustCountRefusal,
  buildAdjustCountArgs,
  isDecreaseOnlyReason,
  showAdjustCount,
  signedChangeFromAdjust,
  validateAdjustCountForm,
} from '../src';

const lot = { stock_lot_id: 'lot-1', location_id: 'loc-1', on_hand: 10 };

describe('PVS-034 Adjust count copy and visibility', () => {
  it('uses only the approved ticket strings', () => {
    expect(P.adjustCount).toBe('Adjust count');
    expect(P.adjustLot).toBe('Lot');
    expect(P.adjustLocation).toBe('Location');
    expect(P.adjustNewCount).toBe('New count');
    expect(P.adjustChangeBy).toBe('Change by');
    expect(P.adjustReason).toBe('Reason');
    expect(P.adjustNote).toBe('Note (optional)');
    expect(P.adjustSave).toBe('Save adjustment');
    expect(P.cancel).toBe('Cancel');
    expect(P.movementReasons.count_correction).toBe('Count correction');
    expect(P.movementReasons.waste).toBe('Waste');
    expect(P.movementReasons.expired).toBe('Expired');
    expect(P.movementReasons.broken).toBe('Broken');
    expect(P.movementReasons.dispensed).toBe('Dispensed');
    expect(P.adjustBy).toBe('Adjust by');
    expect(P.adjustEnterNewCount).toBe('Enter a new count.');
    expect(P.adjustEnterChangeBy).toBe('Enter an amount to change by.');
    expect(P.adjustChooseReason).toBe('Choose a reason.');
    expect(P.adjustZeroChange).toBe('Enter a change other than zero.');
    expect(P.adjustBelowZero).toBe('That would bring the count below zero.');
    expect(P.adjustLocationGone).toBe("This lot's location no longer exists. Move the lot first.");
    expect(P.adjustFailed).toBe("Something went wrong. Your count didn't change.");
    expect(P.adjustSaved).toBe('Count updated.');
  });

  it('hides Adjust count for controlled items and limits Staff member to Supplies and Perishables', () => {
    expect(showAdjustCount('staff_member', 'not_medication')).toBe(true);
    expect(showAdjustCount('staff_member', 'perishables')).toBe(true);
    expect(showAdjustCount('staff_member', 'non_controlled_drug')).toBe(false);
    expect(showAdjustCount('technician', 'non_controlled_drug')).toBe(true);
    expect(showAdjustCount('inventory_manager', 'non_controlled_drug')).toBe(true);
    expect(showAdjustCount('owner', 'controlled_drug')).toBe(false);
    expect(showAdjustCount('technician', 'controlled_drug')).toBe(false);
    expect(showAdjustCount('staff_member', 'controlled_drug')).toBe(false);
  });

  it('treats waste as distinct from dispensed, and both as decrease-only', () => {
    expect(isDecreaseOnlyReason('waste')).toBe(true);
    expect(isDecreaseOnlyReason('dispensed')).toBe(true);
    expect(isDecreaseOnlyReason('count_correction')).toBe(false);
    expect(P.movementReasons.waste).not.toBe(P.movementReasons.dispensed);
  });
});

describe('PVS-034 Adjust count validation', () => {
  it('asks for a new count or a change amount when quantity is empty, non-numeric, or decimal', () => {
    const base = {
      stock_lot_id: 'lot-1',
      location_id: 'loc-1',
      reason: 'count_correction',
      note: '',
    };
    expect(
      validateAdjustCountForm({ ...base, mode: 'new_count', quantity: '' }, lot).quantity,
    ).toBe(P.adjustEnterNewCount);
    expect(
      validateAdjustCountForm({ ...base, mode: 'new_count', quantity: 'abc' }, lot).quantity,
    ).toBe(P.adjustEnterNewCount);
    expect(
      validateAdjustCountForm({ ...base, mode: 'new_count', quantity: '1.5' }, lot).quantity,
    ).toBe(P.adjustEnterNewCount);
    expect(
      validateAdjustCountForm({ ...base, mode: 'change_by', quantity: '' }, lot).quantity,
    ).toBe(P.adjustEnterChangeBy);
    expect(
      validateAdjustCountForm({ ...base, mode: 'change_by', quantity: 'NaN' }, lot).quantity,
    ).toBe(P.adjustEnterChangeBy);
  });

  it('blocks saving without a reason', () => {
    expect(
      validateAdjustCountForm(
        {
          stock_lot_id: 'lot-1',
          location_id: 'loc-1',
          mode: 'change_by',
          quantity: '2',
          reason: '',
          note: '',
        },
        lot,
      ).reason,
    ).toBe(P.adjustChooseReason);
  });

  it('blocks a zero change and a result below zero', () => {
    expect(
      validateAdjustCountForm(
        {
          stock_lot_id: 'lot-1',
          location_id: 'loc-1',
          mode: 'new_count',
          quantity: '10',
          reason: 'count_correction',
          note: '',
        },
        lot,
      ).quantity,
    ).toBe(P.adjustZeroChange);
    expect(
      validateAdjustCountForm(
        {
          stock_lot_id: 'lot-1',
          location_id: 'loc-1',
          mode: 'change_by',
          quantity: '11',
          reason: 'waste',
          note: '',
        },
        lot,
      ).quantity,
    ).toBe(P.adjustBelowZero);
  });

  it('lowers on-hand by the entered waste amount', () => {
    expect(
      signedChangeFromAdjust({
        mode: 'change_by',
        quantity: 3,
        reason: 'waste',
        onHand: 10,
      }),
    ).toBe(-3);
    const built = buildAdjustCountArgs({
      clinicId: 'clinic',
      itemId: 'item',
      lot,
      values: {
        stock_lot_id: 'lot-1',
        location_id: 'loc-1',
        mode: 'change_by',
        quantity: '3',
        reason: 'waste',
        note: '  torn bag  ',
      },
    });
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.args.p_reason).toBe('waste');
      expect(built.args.p_quantity).toBe(3);
      expect(built.args.p_note).toBe('torn bag');
    }
  });

  it('blocks a lot whose location was deleted', () => {
    expect(
      validateAdjustCountForm(
        {
          stock_lot_id: 'lot-1',
          location_id: 'loc-1',
          mode: 'change_by',
          quantity: '1',
          reason: 'waste',
          note: '',
        },
        { ...lot, location_id: null, on_hand: 0 },
      ).lot,
    ).toBe(P.adjustLocationGone);
  });

  it('maps database refusals to the approved copy', () => {
    expect(adjustCountRefusal('pvs:invalid:reason')).toEqual({
      field: 'reason',
      message: P.adjustChooseReason,
    });
    expect(adjustCountRefusal('pvs:invalid:zero_change').message).toBe(P.adjustZeroChange);
    expect(adjustCountRefusal('pvs:invalid:below_zero').message).toBe(P.adjustBelowZero);
    expect(adjustCountRefusal('pvs:location_deleted').message).toBe(P.adjustLocationGone);
    expect(adjustCountRefusal('pvs:not_found:location').message).toBe(P.adjustLocationGone);
    expect(adjustCountRefusal('pvs:not_allowed').message).toBe(P.adjustFailed);
  });
});
