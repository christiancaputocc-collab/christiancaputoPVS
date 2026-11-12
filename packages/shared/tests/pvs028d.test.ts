import { describe, expect, it } from 'vitest';
import {
  SAMPLE_BARCODES,
  canAdjustCount,
  canMarkReceived,
  decodeScanSymbol,
  displayNameSimilarity,
  identifyFromScan,
  normalizeReceiveLot,
  parseGs1,
  searchByDisplayName,
  validateReceiveForm,
  type ScanItem,
} from '../src';

const items: ScanItem[] = [
  {
    item_id: 'a',
    item_name: 'Gabapentin',
    manufacturer: 'Northfield Labs',
    product_group: 'controlled_drug',
    strength: '100 mg',
    dosage_form: 'capsule',
    ndc: '12345-678-10',
    barcodes: ['0611111111116'],
    schedule: 'V',
  },
  {
    item_id: 'b',
    item_name: 'Exam gloves M',
    manufacturer: 'Brightwell Medical',
    product_group: 'not_medication',
    strength: null,
    dosage_form: null,
    ndc: null,
    barcodes: ['0633333333333', '0633333333340'],
  },
  {
    item_id: 'c',
    item_name: 'Gabapentin',
    manufacturer: 'Other Maker',
    product_group: 'non_controlled_drug',
    strength: '300 mg',
    dosage_form: 'capsule',
    ndc: '12345-678-99',
    barcodes: [],
  },
];

describe('PVS-028d GS1 decode (Check 233)', () => {
  it('parses NDC, lot, and expiration from a parenthesized GS1 symbol and ignores serial', () => {
    const d = parseGs1('(01)00312345678104(17)271231(10)LOT-DEMO(21)SERIAL-IGNORE');
    expect(d.ndcDigits).toBe('1234567810');
    expect(d.lot).toBe('LOT-DEMO');
    expect(d.expiresOn).toBe('2027-12-31');
    expect(d.ignoredSerial).toBe(true);
  });

  it('decodeScanSymbol handles the sample GS1 and a plain UPC-A NDC', () => {
    const gs1 = decodeScanSymbol(SAMPLE_BARCODES.find((s) => s.id === 'gs1-lot-exp')!.symbol);
    expect(gs1.lot).toBe('LOT-DEMO');
    expect(gs1.ignoredSerial).toBe(true);
    const upc = decodeScanSymbol('312345678104');
    expect(upc.ndcDigits).toBe('1234567810');
  });
});

describe('PVS-028d display-name search (Checks 229–230)', () => {
  it('ranks by display name only and does not match manufacturer or NDC', () => {
    expect(searchByDisplayName(items, 'Brightwell')).toEqual([]);
    expect(searchByDisplayName(items, '12345-678-10')).toEqual([]);
    const hits = searchByDisplayName(items, 'gabapentin');
    expect(hits.map((h) => h.item_id)).toEqual(['a', 'c']); // exact-ish label match both; order stable
  });

  it('scores exact above prefix above includes', () => {
    expect(
      displayNameSimilarity('gabapentin 100 mg capsule', 'Gabapentin 100 mg capsule'),
    ).toBeGreaterThan(displayNameSimilarity('gabapentin', 'Gabapentin 100 mg capsule'));
    expect(displayNameSimilarity('gabapentin', 'Gabapentin 100 mg capsule')).toBeGreaterThan(
      displayNameSimilarity('100 mg', 'Gabapentin 100 mg capsule'),
    );
  });
});

describe('PVS-028d identifyFromScan (Checks 231–232, 241)', () => {
  it('opens a unique barcode match directly', () => {
    const r = identifyFromScan('0611111111116', items);
    expect(r.kind).toBe('exact');
    if (r.kind === 'exact') {
      expect(r.item.item_id).toBe('a');
      expect(r.via).toBe('barcode');
    }
  });

  it('opens a unique NDC match directly', () => {
    const r = identifyFromScan('12345-678-10', items);
    expect(r.kind).toBe('exact');
    if (r.kind === 'exact') {
      expect(r.item.item_id).toBe('a');
      expect(r.via).toBe('ndc');
    }
  });

  it('returns unknown for an unmatched barcode', () => {
    const r = identifyFromScan('0987654321098', items);
    expect(r.kind).toBe('unknown');
    if (r.kind === 'unknown') expect(r.barcode).toBe('0987654321098');
  });
});

describe('PVS-028d receive validation & permissions (Checks 237, 240, 254)', () => {
  it('requires quantity and location; expiration for drugs', () => {
    expect(
      validateReceiveForm(
        { quantity: '', location_id: '', lot: '', expires_on: '' },
        'not_medication',
      ),
    ).toEqual({
      quantity: 'Enter the quantity.',
      location_id: 'Choose a storage location.',
    });
    expect(
      validateReceiveForm(
        { quantity: '2', location_id: 'loc', lot: '', expires_on: '' },
        'non_controlled_drug',
      ),
    ).toEqual({ expires_on: 'Enter the expiration date.' });
    expect(
      validateReceiveForm(
        { quantity: '2', location_id: 'loc', lot: 'A1', expires_on: '2027-01-01' },
        'controlled_drug',
      ),
    ).toEqual({});
  });

  it('normalizes blank lot to unmarked sentinel', () => {
    expect(normalizeReceiveLot('')).toBe('-');
    expect(normalizeReceiveLot(' LOT-1 ')).toBe('LOT-1');
  });

  it('any role can mark received; only Owner/IM can adjust count', () => {
    expect(canMarkReceived('staff_member')).toBe(true);
    expect(canMarkReceived('technician')).toBe(true);
    expect(canAdjustCount('staff_member')).toBe(false);
    expect(canAdjustCount('inventory_manager')).toBe(true);
    expect(canAdjustCount('owner')).toBe(true);
  });
});

describe('PVS-028d sample barcodes parity list (Check 248)', () => {
  it('exposes the four demo samples with stable ids', () => {
    expect(SAMPLE_BARCODES.map((s) => s.id)).toEqual([
      'known-clinic',
      'gs1-lot-exp',
      'unknown',
      'catalog-ndc',
    ]);
  });
});
