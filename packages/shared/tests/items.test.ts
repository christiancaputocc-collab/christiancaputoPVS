import { describe, expect, it } from 'vitest';
import {
  createHoldGate,
  initialDefaultLocation,
  cleanBarcodes,
  deleteShape,
  duplicateMessage,
  EMPTY_ITEM_FORM,
  filterInventory,
  findDuplicates,
  formLabel,
  isEmptyItemRow,
  isNdcShape,
  itemInSentence,
  itemLabel,
  itemWithMaker,
  ITEM_FIELD_ORDER,
  normalizeKey,
  P,
  splitDeleteList,
  touchesControlled,
  validateItemForm,
  withEmptyItems,
  type InventoryRow,
  type ItemFormValues,
  type ItemRow,
  type LocationDeleteCheck,
} from '../src';

const form = (o: Partial<ItemFormValues> = {}): ItemFormValues => ({ ...EMPTY_ITEM_FORM, ...o });
const supply = form({
  name: 'Exam gloves M',
  unit: 'box',
  product_group: 'not_medication',
  default_location: 'loc-a',
  reorder_point: '20',
});
const controlled = form({
  name: 'Butorphanol',
  manufacturer: 'Northfield Labs',
  unit: 'mL',
  product_group: 'controlled_drug',
  schedule: 'III',
  units_per_container: '10',
  default_location: 'loc-a',
  reorder_point: '5',
  strength: '10 mg/mL',
  dosage_form: 'injectable solution',
  ndc: '12345-678-90',
});

describe('item label (COPY-028a section 0; checks 122, 129)', () => {
  it('builds name, strength, dosage form for the drug groups', () => {
    expect(
      itemLabel({
        name: 'Butorphanol',
        product_group: 'controlled_drug',
        strength: '10 mg/mL',
        dosage_form: 'injectable solution',
      }),
    ).toBe('Butorphanol 10 mg/mL injectable solution');
    expect(
      itemLabel({
        name: 'Carprofen',
        product_group: 'non_controlled_drug',
        strength: '75 mg',
        dosage_form: 'chewable tablet',
      }),
    ).toBe('Carprofen 75 mg chewable tablet');
  });
  it('shows only the name for Supplies and Perishables, even when strength is kept', () => {
    for (const g of ['not_medication', 'perishables'] as const)
      expect(
        itemLabel({
          name: 'Carprofen',
          product_group: g,
          strength: '75 mg',
          dosage_form: 'tablet',
        }),
      ).toBe('Carprofen');
  });
  it('capitalizes leading letter of drug name and lowercases dosage form (PVS-028b B2)', () => {
    const l = (form: string) =>
      itemLabel({
        name: 'gabapentin',
        product_group: 'non_controlled_drug',
        strength: '100mg',
        dosage_form: form,
      });
    expect(l('Injectable solution')).toBe('Gabapentin 100mg injectable solution');
    expect(l('Capsules')).toBe('Gabapentin 100mg capsules');
    expect(l('CAPSULES')).toBe('Gabapentin 100mg capsules');
    expect(l('ER tablet')).toBe('Gabapentin 100mg er tablet');
  });
  it('does not repeat a part the name already ends with (COPY 0.3)', () => {
    expect(
      itemLabel({
        name: 'Carprofen 75 mg',
        product_group: 'non_controlled_drug',
        strength: '75 mg',
        dosage_form: 'chewable tablet',
      }),
    ).toBe('Carprofen 75 mg chewable tablet');
    expect(
      itemLabel({
        name: 'Carprofen 75 mg  Chewable tablet',
        product_group: 'non_controlled_drug',
        strength: '10 mg',
        dosage_form: 'chewable tablet',
      }),
    ).toBe('Carprofen 75 mg  chewable tablet 10 mg');
    expect(
      itemLabel({
        name: 'Carprofen 75 MG',
        product_group: 'non_controlled_drug',
        strength: '75  mg',
        dosage_form: null,
      }),
    ).toBe('Carprofen 75 MG');
  });
  it('handles missing parts', () => {
    const p = { name: 'X', product_group: 'controlled_drug' as const };
    expect(itemLabel({ ...p, strength: '', dosage_form: 'tablet' })).toBe('X tablet');
    expect(itemLabel({ ...p, strength: '5 mg', dosage_form: null })).toBe('X 5 mg');
    expect(itemLabel({ ...p })).toBe('X');
  });
  it('pairs the manufacturer for pickers and sentences', () => {
    expect(itemWithMaker('Carprofen 75 mg chewable tablet', 'Northfield Labs')).toBe(
      'Carprofen 75 mg chewable tablet · Northfield Labs',
    );
    expect(itemWithMaker('Gauze', null)).toBe('Gauze');
    expect(itemInSentence('Gauze', '  ')).toBe('Gauze');
    expect(itemInSentence('Gauze', 'Acme')).toBe('Gauze (Acme)');
    expect(P.itemLabel({ name: 'Gauze', product_group: 'not_medication' })).toBe('Gauze');
  });
});

describe('validation after Save (checks 116, 117, 125, 126, 130, 131)', () => {
  it('a blank form lists name, unit, group, location and reorder point, in field order', () => {
    const e = validateItemForm(EMPTY_ITEM_FORM);
    expect(Object.keys(e)).toEqual([
      'product_group',
      'name',
      'unit',
      'default_location',
      'reorder_point',
    ]);
    expect(e.product_group).toBe(P.chooseProductGroup);
  });
  it('a supply saves without a manufacturer, a drug does not (126)', () => {
    expect(validateItemForm(supply)).toEqual({});
    expect(validateItemForm({ ...supply, product_group: 'perishables' })).toEqual({});
    const drug = validateItemForm({ ...supply, product_group: 'non_controlled_drug' });
    expect(drug.manufacturer).toBe(P.enterManufacturer);
    // Spaces count as empty.
    expect(
      validateItemForm({ ...supply, product_group: 'non_controlled_drug', manufacturer: '   ' })
        .manufacturer,
    ).toBe(P.enterManufacturer);
  });
  it('both Drug and Controlled drug require strength and dosage form (PVS-028b B1; 195–197)', () => {
    const drug = form({
      ...supply,
      product_group: 'non_controlled_drug',
      manufacturer: 'Zoetis',
      ndc: '1234-5678-90',
      strength: '75 mg',
      dosage_form: 'chewable tablet',
    });
    expect(validateItemForm(drug)).toEqual({});
    const drugNoFacts = validateItemForm({ ...drug, strength: '', dosage_form: ' ' });
    expect(drugNoFacts.strength).toBe(P.enterStrength);
    expect(drugNoFacts.dosage_form).toBe(P.enterDosageForm);
    const noStrength = validateItemForm({ ...controlled, strength: '', dosage_form: ' ' });
    expect(noStrength.strength).toBe(P.enterStrength);
    expect(noStrength.dosage_form).toBe(P.enterDosageForm);
  });
  it('Controlled drug needs schedule and units per container (117)', () => {
    const e = validateItemForm({ ...controlled, schedule: '', units_per_container: '0' });
    expect(e.schedule).toBe(P.chooseSchedule);
    expect(e.units_per_container).toBe(P.enterUnitsPerContainer);
    expect(
      validateItemForm({ ...controlled, units_per_container: '1.5' }).units_per_container,
    ).toBe(P.enterUnitsPerContainer);
    expect(validateItemForm(controlled)).toEqual({});
  });
  it('schedule and units are not looked at for a non-controlled group (kept values)', () => {
    expect(
      validateItemForm({
        ...supply,
        schedule: '',
        units_per_container: 'abc',
        strength: '',
        ndc: '',
      }),
    ).toEqual({});
  });
  it('the reorder point is a whole number, 0 or more; the window is blank or 1 or more', () => {
    expect(validateItemForm({ ...supply, reorder_point: '0' })).toEqual({});
    expect(validateItemForm({ ...supply, reorder_point: '-1' }).reorder_point).toBe(
      P.enterReorderPoint,
    );
    expect(validateItemForm({ ...supply, reorder_point: '2.5' }).reorder_point).toBe(
      P.enterReorderPoint,
    );
    expect(validateItemForm({ ...supply, warning_window_days: '' })).toEqual({});
    expect(validateItemForm({ ...supply, warning_window_days: '0' }).warning_window_days).toBe(
      P.enterWindow,
    );
  });
  it('a reason is asked for only when the caller says the change needs one (118, 131)', () => {
    expect(validateItemForm(controlled)).toEqual({});
    expect(validateItemForm(controlled, { needsReason: true, reason: '  ' }).reason).toBe(
      P.enterReason,
    );
    expect(validateItemForm(controlled, { needsReason: true, reason: 'Relabelled' })).toEqual({});
  });
  it('lists errors in the order of the form', () => {
    const e = validateItemForm(
      form({
        product_group: 'controlled_drug',
        ndc: '12345-678',
        default_location: 'x',
        reorder_point: '1',
        unit: 'u',
      }),
      { needsReason: true },
    );
    const keys = Object.keys(e);
    const order = ITEM_FIELD_ORDER.filter((k) => keys.includes(k));
    expect(keys).toEqual(order);
    expect(keys).toEqual([
      'ndc',
      'name',
      'strength',
      'dosage_form',
      'manufacturer',
      'schedule',
      'units_per_container',
      'reason',
    ]);
  });
});

describe('NDC shape (check 121, addendum §3.8a)', () => {
  it('accepts only the three dash patterns', () => {
    expect(isNdcShape('12345-678')).toBe(false);
    expect(isNdcShape('12345-678-90')).toBe(true);
    expect(isNdcShape('1234-5678-90')).toBe(true);
    expect(isNdcShape('12345-6789-0')).toBe(true);
    expect(isNdcShape('1234567890')).toBe(false);
    expect(isNdcShape('12345678901')).toBe(false);
    expect(isNdcShape('123456789012')).toBe(false);
    expect(isNdcShape('1234 567 890')).toBe(false);
    expect(isNdcShape('12345-6789-0a')).toBe(false);
  });
  it('is required for drugs only; 10 bare digits ask for the dash format (P5, P5h; 177, 185)', () => {
    const drug = { ...controlled };
    expect(validateItemForm({ ...drug, ndc: '' }).ndc).toBe(P.enterNdc);
    expect(validateItemForm({ ...drug, ndc: '  ' }).ndc).toBe(P.enterNdc);
    expect(validateItemForm({ ...drug, ndc: '12345-678' }).ndc).toBe(P.ndcShape);
    expect(validateItemForm({ ...drug, ndc: '12345-6789-01' }).ndc).toBe(P.ndcShape);
    const bare = validateItemForm({ ...drug, ndc: '1234567890' });
    expect(bare.ndc).toBeUndefined();
    expect(bare.ndc_format).toBe(P.chooseNdcFormat);
    expect(validateItemForm({ ...supply, ndc: '12345-678' })).toEqual({});
    expect(validateItemForm({ ...supply, ndc: '' })).toEqual({});
    expect(validateItemForm({ ...drug, ndc: '12345-6789-0' })).toEqual({});
  });
});

describe('barcodes (check 120)', () => {
  it('trims, ignores blank rows and repeats', () => {
    expect(cleanBarcodes(['', ' 0612 ', '0612', '  ', '0698'])).toEqual(['0612', '0698']);
    expect(cleanBarcodes([''])).toEqual([]);
  });
  it('names the other item with its maker, or without parentheses when it has none', () => {
    expect(P.barcodeTaken('Butorphanol 10 mg/mL injectable solution', 'Northfield Labs')).toBe(
      'This barcode already belongs to Butorphanol 10 mg/mL injectable solution (Northfield Labs)',
    );
    expect(P.barcodeTaken('Gauze', null)).toBe('This barcode already belongs to Gauze');
  });
});

describe('duplicate warning (check 122)', () => {
  const others = [
    { id: '1', label: 'Carprofen 75 mg chewable tablet', manufacturer: 'Northfield Labs' },
    { id: '2', label: 'Exam gloves L', manufacturer: null },
    { id: '3', label: 'Exam gloves M', manufacturer: 'Brightwell Medical' },
  ];
  it('warns on the same label and the same maker, case and spaces ignored', () => {
    const d = findDuplicates(
      { label: '  carprofen 75 MG chewable  tablet', manufacturer: ' northfield  labs' },
      others,
    );
    expect(d).toEqual({ kind: 'maker', n: 1 });
    expect(duplicateMessage('Carprofen 75 mg chewable tablet', 'Northfield Labs', d)).toBe(
      'There’s already an item named Carprofen 75 mg chewable tablet (Northfield Labs). Check it isn’t the same product before you save.',
    );
  });
  it('is quiet for the same label with a different maker, or the same name with a different strength', () => {
    expect(
      findDuplicates({ label: 'Carprofen 75 mg chewable tablet', manufacturer: 'Zoetis' }, others),
    ).toBeNull();
    expect(
      findDuplicates(
        {
          label: formLabel({
            ...controlled,
            name: 'Carprofen',
            strength: '25 mg',
            dosage_form: 'chewable tablet',
            product_group: 'non_controlled_drug',
          }),
          manufacturer: 'Northfield Labs',
        },
        others,
      ),
    ).toBeNull();
  });
  it('compares the label alone when either item has no maker', () => {
    // This one has none; the other has one.
    expect(findDuplicates({ label: 'Exam gloves M', manufacturer: '' }, others)).toEqual({
      kind: 'nomaker',
      n: 1,
    });
    // This one has one; the other has none.
    const d = findDuplicates(
      { label: 'Exam gloves L', manufacturer: 'Brightwell Medical' },
      others,
    );
    expect(d).toEqual({ kind: 'nomaker', n: 1 });
    expect(duplicateMessage('Exam gloves L', '', d)).toBe(
      'There’s already an item named Exam gloves L. You can still save. Give each one a manufacturer to tell them apart.',
    );
  });
  it('counts several matches and says nothing for a blank label', () => {
    const two = [...others, { id: '4', label: 'Exam gloves L', manufacturer: null }];
    const d = findDuplicates({ label: 'exam gloves l', manufacturer: '' }, two);
    expect(d).toEqual({ kind: 'nomaker', n: 2 });
    expect(duplicateMessage('Exam gloves L', '', d)).toContain(
      '2 items are already named Exam gloves L',
    );
    expect(findDuplicates({ label: '  ', manufacturer: '' }, others)).toBeNull();
  });
  it('uses the label of the current group (a supply compares by name only)', () => {
    const supplyLabel = formLabel({ ...controlled, product_group: 'not_medication' });
    expect(supplyLabel).toBe('Butorphanol');
  });
  it('normalizes the same way the locations do', () => {
    expect(normalizeKey('  Main   Fridge ')).toBe('main fridge');
    expect(normalizeKey(null)).toBe('');
  });
});

describe('reason for a change that touches controlled status (checks 118, 119, 131)', () => {
  it('never for a non-controlled item staying non-controlled', () => {
    expect(
      touchesControlled(supply, { ...supply, name: 'Exam gloves L', reorder_point: '30' }),
    ).toBe(false);
    expect(touchesControlled(supply, { ...supply, product_group: 'perishables' })).toBe(false);
  });
  it('when the group moves to or from Controlled drug', () => {
    expect(touchesControlled(supply, { ...controlled })).toBe(true);
    expect(
      touchesControlled(controlled, {
        ...controlled,
        product_group: 'non_controlled_drug',
        schedule: '',
        units_per_container: '',
      }),
    ).toBe(true);
  });
  it('for any change on a controlled item, and not when nothing differs or it is changed back', () => {
    expect(touchesControlled(controlled, { ...controlled })).toBe(false);
    expect(touchesControlled(controlled, { ...controlled, schedule: 'II' })).toBe(true);
    expect(touchesControlled(controlled, { ...controlled, unit: 'vial' })).toBe(true);
    expect(touchesControlled(controlled, { ...controlled, reorder_point: '6' })).toBe(true);
    expect(touchesControlled(controlled, { ...controlled, barcodes: ['0611'] })).toBe(true);
    expect(touchesControlled(controlled, { ...controlled, barcodes: ['', ' '] })).toBe(false);
    const edited = { ...controlled, name: 'Butorphanol B' };
    expect(touchesControlled(controlled, edited)).toBe(true);
    expect(touchesControlled(controlled, { ...edited, name: 'Butorphanol' })).toBe(false);
  });
});

describe('Locations delete dialog (checks 112, 113, 132)', () => {
  const base: LocationDeleteCheck = {
    name: 'Old',
    lots_on_hand: 0,
    default_count: 0,
    other_count: 3,
    items: [],
  };
  it('picks its shape from the server answer', () => {
    expect(deleteShape({ ...base, lots_on_hand: 2 })).toBe('stock');
    expect(deleteShape({ ...base, lots_on_hand: 2, default_count: 4 })).toBe('stock');
    expect(deleteShape({ ...base, default_count: 3, other_count: 0 })).toBe('last');
    expect(deleteShape({ ...base, default_count: 3 })).toBe('replace');
    expect(deleteShape(base)).toBe('plain');
  });
  it('lists at most 5 items then "and {m} more"; exactly 6 shows all 6', () => {
    const items = Array.from({ length: 6 }, (_, i) => i);
    expect(splitDeleteList(items, 3)).toEqual({ shown: [0, 1, 2], more: 0 });
    expect(splitDeleteList(items.slice(0, 5), 5)).toEqual({ shown: [0, 1, 2, 3, 4], more: 0 });
    expect(splitDeleteList(items, 6)).toEqual({ shown: items, more: 0 });
    expect(splitDeleteList(items, 7)).toEqual({ shown: [0, 1, 2, 3, 4], more: 2 });
    expect(P.andMore(2)).toBe('and 2 more');
  });
  it('words the dialogs with singular and plural forms', () => {
    expect(P.lotsCount(1)).toBe('1 lot');
    expect(P.lotsCount(4)).toBe('4 lots');
    expect(P.itemsCount(1)).toBe('1 item');
    expect(P.cantDeleteStock(4)).toBe(
      '4 lots are still on hand here. You can delete this location once nothing is on hand.',
    );
    expect(P.cantDeleteLast(5)).toBe(
      'It’s the default location for 5 items, and there’s no other location to move them to. Add another location first.',
    );
    expect(P.saved.locationDeletedMoved('Old', 7, 'Pharmacy')).toBe(
      'Old deleted. 7 items now use Pharmacy as their default location.',
    );
    expect(P.saved.locationDeletedMoved('Old', 1, 'Pharmacy')).toBe(
      'Old deleted. 1 item now uses Pharmacy as its default location.',
    );
    expect(P.reasonLocationDeleted('Old')).toBe('Default location Old was deleted');
  });
});

describe('Inventory lists items with no stock (check 115)', () => {
  const lot = (id: string, item: string, loc: string | null): InventoryRow => ({
    stock_lot_id: id,
    clinic_id: 'c',
    item_id: item,
    item_name: item,
    product_group: 'not_medication',
    schedule: null,
    lot_number: 'L1',
    location_id: loc,
    location_name: 'A',
    on_hand: 3,
    reorder_point: 1,
    expires_on: '2027-01-01',
    expiry_tag: null,
    below_reorder_point: false,
    manufacturer: null,
    strength: null,
    dosage_form: null,
  });
  const item = (id: string): ItemRow => ({
    item_id: id,
    clinic_id: 'c',
    item_name: id,
    manufacturer: 'Acme',
    product_group: 'not_medication',
    schedule: null,
    strength: null,
    dosage_form: null,
    reorder_point: 20,
    default_location_id: 'loc-a',
    total_on_hand: 0,
    below_reorder_point: true,
  });
  it('adds one row for each item with no lot, 0 on hand, no lot and no location', () => {
    const rows = withEmptyItems([lot('s1', 'i1', 'loc-a')], [item('i1'), item('i2')]);
    expect(rows).toHaveLength(2);
    const empty = rows.find((r) => isEmptyItemRow(r))!;
    expect(empty.item_id).toBe('i2');
    expect(empty.on_hand).toBe(0);
    expect(empty.below_reorder_point).toBe(true);
    expect(empty.manufacturer).toBe('Acme');
  });
  it('leaves them out under a location filter', () => {
    const rows = withEmptyItems([lot('s1', 'i1', 'loc-a')], [item('i2')]);
    expect(filterInventory(rows, { location: 'loc-a' })).toHaveLength(1);
    expect(filterInventory(rows, {})).toHaveLength(2);
  });
});

describe('QA-028a D1: the hold gate', () => {
  it('applies at once when nothing is held', () => {
    const seen: (string | null)[] = [];
    const g = createHoldGate<string | null>((v) => seen.push(v));
    g.set('a');
    expect(seen).toEqual(['a']);
  });
  it('keeps only the last value while held and applies it on release', () => {
    const seen: (string | null)[] = [];
    const g = createHoldGate<string | null>((v) => seen.push(v));
    g.hold();
    g.set('warn');
    g.set(null);
    g.set('warn 2');
    expect(seen).toEqual([]);
    expect(g.held).toBe(true);
    g.release();
    expect(seen).toEqual(['warn 2']);
    g.release();
    expect(seen).toEqual(['warn 2']);
  });
});

describe('QA-028a D3: default location on Add item', () => {
  it('preselects the only location', () => {
    expect(initialDefaultLocation('', [{ id: 'l1' }])).toBe('l1');
  });
  it('leaves it empty with two or more, or none', () => {
    expect(initialDefaultLocation('', [{ id: 'l1' }, { id: 'l2' }])).toBe('');
    expect(initialDefaultLocation('', [])).toBe('');
  });
  it('never replaces a chosen one', () => {
    expect(initialDefaultLocation('l2', [{ id: 'l1' }])).toBe('l2');
  });
});
