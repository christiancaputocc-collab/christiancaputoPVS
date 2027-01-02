import { describe, expect, it } from 'vitest';
import {
  buildDispenseArgs,
  canDispenseProductGroup,
  completeDispenseCode,
  exactDispenseMatch,
  landingPath,
  P,
  parseDispenseQuantity,
  preselectDispenseLot,
  screensFor,
  showDispense,
  validateDispenseFormWithUnit,
} from '../src';

describe('PVS-036 landing and roles', () => {
  it('lands every role on Home and puts Home in every nav', () => {
    for (const role of [
      'owner',
      'inventory_manager',
      'veterinarian',
      'technician_controlled',
      'technician',
      'staff_member',
    ] as const) {
      expect(landingPath(role)).toBe('/app');
      expect(screensFor(role)[0]).toBe('home');
    }
    expect(screensFor('staff_member')).toEqual(['home', 'inventory']);
    expect(screensFor('technician')).toEqual(['home', 'inventory']);
    expect(screensFor('technician_controlled')).toEqual(['home', 'inventory']);
    expect(screensFor('veterinarian')).toEqual(['home', 'inventory']);
  });

  it('allows product groups by role and never allows Controlled drug', () => {
    expect(canDispenseProductGroup('staff_member', 'not_medication')).toBe(true);
    expect(canDispenseProductGroup('staff_member', 'perishables')).toBe(true);
    expect(canDispenseProductGroup('staff_member', 'non_controlled_drug')).toBe(false);
    expect(canDispenseProductGroup('technician', 'non_controlled_drug')).toBe(true);
    expect(canDispenseProductGroup('veterinarian', 'non_controlled_drug')).toBe(true);
    expect(canDispenseProductGroup('owner', 'controlled_drug')).toBe(false);
    expect(showDispense('staff_member', 'controlled_drug')).toBe(false);
  });
});

describe('PVS-036 quantity, lots, and search helpers', () => {
  it('accepts a positive whole number and refuses empty, zero, fraction, and text', () => {
    expect(parseDispenseQuantity('2')).toBe(2);
    expect(parseDispenseQuantity('')).toBeNull();
    expect(parseDispenseQuantity('0')).toBeNull();
    expect(parseDispenseQuantity('-1')).toBeNull();
    expect(parseDispenseQuantity('1.5')).toBeNull();
    expect(parseDispenseQuantity('abc')).toBeNull();
  });

  it('preselects the only stocked lot, including an expired one', () => {
    expect(preselectDispenseLot([{ on_hand: 4, expiry_tag: 'expired' }])).toEqual({
      on_hand: 4,
      expiry_tag: 'expired',
    });
    expect(preselectDispenseLot([{ on_hand: 4 }, { on_hand: 2 }])).toBeNull();
    expect(preselectDispenseLot([{ on_hand: 0 }, { on_hand: 3 }])).toEqual({ on_hand: 3 });
  });

  it('validates lot, whole quantity, and on-hand in that order', () => {
    expect(
      validateDispenseFormWithUnit({ stock_lot_id: '', quantity: '', note: '' }, null, 'box').lot,
    ).toBe(P.dispenseChooseLot);
    expect(
      validateDispenseFormWithUnit(
        { stock_lot_id: 'l1', quantity: '', note: '' },
        { stock_lot_id: 'l1', location_id: 'loc', on_hand: 5 },
        'box',
      ).quantity,
    ).toBe(P.dispenseEnterQuantity);
    expect(
      validateDispenseFormWithUnit(
        { stock_lot_id: 'l1', quantity: '1.5', note: '' },
        { stock_lot_id: 'l1', location_id: 'loc', on_hand: 5 },
        'box',
      ).quantity,
    ).toBe(P.dispenseWholeNumber);
    expect(
      validateDispenseFormWithUnit(
        { stock_lot_id: 'l1', quantity: '6', note: '' },
        { stock_lot_id: 'l1', location_id: 'loc', on_hand: 5 },
        'box',
      ).quantity,
    ).toContain(P.adjustBelowZero);
    expect(
      validateDispenseFormWithUnit(
        { stock_lot_id: 'l1', quantity: '5', note: '' },
        { stock_lot_id: 'l1', location_id: 'loc', on_hand: 5 },
        'box',
      ),
    ).toEqual({});
  });

  it('treats a complete barcode or NDC as an exact match and leaves partial codes unmatched', () => {
    const items = [
      {
        item_id: 'a',
        item_name: 'Test Exam Gloves M',
        manufacturer: 'Brightwell Medical',
        product_group: 'not_medication' as const,
        strength: null,
        dosage_form: null,
        ndc: null,
        unit: 'box',
        barcodes: ['0633333333333'],
        has_stock: true,
      },
      {
        item_id: 'b',
        item_name: 'Test Carprofen',
        manufacturer: 'Northfield Labs',
        product_group: 'non_controlled_drug' as const,
        strength: '75 mg',
        dosage_form: 'chewable tablet',
        ndc: '12345-678-02',
        unit: 'tablet',
        barcodes: ['0622222222222'],
        has_stock: true,
      },
    ];
    expect(completeDispenseCode('0633333333333')?.barcode).toBe('0633333333333');
    expect(exactDispenseMatch('0633333333333', items)?.item_id).toBe('a');
    expect(exactDispenseMatch('12345-678-02', items)?.item_id).toBe('b');
    expect(exactDispenseMatch('0633', items)).toBeNull();
    expect(exactDispenseMatch('Gloves', items)).toBeNull();
  });

  it('builds RPC args with a trimmed optional note', () => {
    const built = buildDispenseArgs({
      clinicId: 'c',
      itemId: 'i',
      clientRequestId: 'r',
      values: { stock_lot_id: 'l1', quantity: '2', note: '  ' },
      lot: { stock_lot_id: 'l1', location_id: 'loc', on_hand: 5 },
      unit: 'box',
    });
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.args.p_quantity).toBe(2);
      expect(built.args.p_note).toBeNull();
      expect(built.args.p_client_request_id).toBe('r');
    }
  });

  it('lets the shared RPC args through when on-hand is already below the quantity', () => {
    expect(
      validateDispenseFormWithUnit(
        { stock_lot_id: 'l1', quantity: '5', note: '' },
        { stock_lot_id: 'l1', location_id: 'loc', on_hand: 0 },
        'box',
      ).quantity,
    ).toContain(P.adjustBelowZero);
    const retry = buildDispenseArgs({
      clinicId: 'c',
      itemId: 'i',
      clientRequestId: 'r',
      values: { stock_lot_id: 'l1', quantity: '5', note: '' },
      lot: { stock_lot_id: 'l1', location_id: 'loc', on_hand: 0 },
      unit: 'box',
    });
    expect(retry.ok).toBe(true);
    if (retry.ok) expect(retry.args.p_quantity).toBe(5);
  });

  it('uses LAYOUT-036 copy', () => {
    expect(P.dispense).toBe('Dispense');
    expect(P.dispenseSearchHelp).toBe('Search by name, barcode or NDC.');
    expect(P.dispenseNoteHint).toBe("Don't include client or patient names.");
    expect(P.dispenseNoStockRow).toBe('No stock to dispense');
    expect(P.dispenseSave).toBe('Save dispense');
  });
});
