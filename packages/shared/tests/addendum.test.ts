import { describe, expect, it } from 'vitest';
import {
  changeAddGroup,
  checkSwitchDate,
  EMPTY_ITEM_FORM,
  federalView,
  formatNdc,
  formUnit,
  gs1CheckDigitValid,
  intoControlledNow,
  itemFormFromSaved,
  leavingControlledBlocked,
  ndcFromBarcode,
  ndcState,
  normalizeUnit,
  P,
  pickReminder,
  resolveUnit,
  switchDateMessage,
  switchHistoryLine,
  touchesControlled,
  unitChoice,
  unitOptions,
  UNIT_OTHER,
  validateItemForm,
  type FederalResult,
  type FederalRow,
  type ItemFormValues,
  type SwitchReminderRow,
} from '../src';

const form = (o: Partial<ItemFormValues> = {}): ItemFormValues => ({ ...EMPTY_ITEM_FORM, ...o });

describe('NDC from a barcode (A2c; checks 181 to 184)', () => {
  it('reads a UPC-A starting with 3 and a GTIN-14 starting with 003', () => {
    expect(gs1CheckDigitValid('312345678906')).toBe(true);
    expect(ndcFromBarcode('312345678906')).toEqual({ kind: 'ndc', digits: '1234567890' });
    expect(ndcFromBarcode('00312345678906')).toEqual({ kind: 'ndc', digits: '1234567890' });
  });
  it('a bad check digit is unreadable (184); other codes hold no NDC (182)', () => {
    expect(ndcFromBarcode('312345678907')).toEqual({ kind: 'unreadable' });
    expect(ndcFromBarcode('103123456789')).toEqual({ kind: 'none' });
    expect(ndcFromBarcode('10312345678909')).toEqual({ kind: 'none' });
    expect(ndcFromBarcode('0612')).toEqual({ kind: 'none' });
  });
  it('never guesses the dash format: 10 digits need a pick, then save in it (185, 186)', () => {
    expect(ndcState('1234567890')).toBe('needs_format');
    expect(formatNdc('1234567890', '4-4-2')).toBe('1234-5678-90');
    expect(formatNdc('1234567890', '5-3-2')).toBe('12345-678-90');
    expect(formatNdc('1234567890', '5-4-1')).toBe('12345-6789-0');
    expect(ndcState('')).toBe('empty');
    expect(ndcState('123-45')).toBe('bad');
  });
});

describe('unit lists and Other unit (A2b; checks 186 to 189)', () => {
  it('lists each group’s units; Controlled drug ends with patch', () => {
    expect(unitOptions('controlled_drug')).toEqual(['mg', 'mL', 'tablet', 'capsule', 'patch']);
    expect(unitOptions(null)).toEqual([]);
  });
  it('a typed unit matching the list saves as the list unit', () => {
    expect(normalizeUnit('controlled_drug', '  ML ')).toBe('mL');
    expect(resolveUnit('controlled_drug', UNIT_OTHER, 'Tablet')).toBe('tablet');
    expect(resolveUnit('not_medication', UNIT_OTHER, ' bundle ')).toBe('bundle');
    expect(unitChoice('not_medication', 'bundle')).toEqual({
      unit: UNIT_OTHER,
      custom_unit: 'bundle',
    });
    expect(unitChoice('not_medication', 'Box')).toEqual({ unit: 'box', custom_unit: '' });
  });
  it('Other unit needs a Unit name of 20 characters or fewer', () => {
    const base = form({
      name: 'Gloves',
      product_group: 'not_medication',
      default_location: 'x',
      reorder_point: '1',
      unit: UNIT_OTHER,
    });
    expect(validateItemForm(base).custom_unit).toBe(P.enterUnit);
    expect(validateItemForm({ ...base, custom_unit: 'x'.repeat(21) }).custom_unit).toBe(
      P.customUnitTooLong,
    );
    expect(validateItemForm({ ...base, custom_unit: 'bundle' })).toEqual({});
    expect(formUnit({ ...base, custom_unit: 'bundle' })).toBe('bundle');
  });
  it('a saved off-list unit opens as Other unit; same unit is not a controlled change', () => {
    const saved = itemFormFromSaved({
      ...EMPTY_ITEM_FORM,
      product_group: 'controlled_drug',
      unit: 'vial',
    });
    expect(saved.unit).toBe(UNIT_OTHER);
    expect(saved.custom_unit).toBe('vial');
    expect(touchesControlled(saved, { ...saved, unit: UNIT_OTHER, custom_unit: 'vial' })).toBe(
      false,
    );
  });
  it('counts plural for list units only, with up to 3 decimals (160)', () => {
    expect(P.unitCount(1, 'tablet')).toBe('1 tablet');
    expect(P.unitCount(3.5, 'mL')).toBe('3.5 mL');
    expect(P.unitCount(2, 'patch')).toBe('2 patches');
    expect(P.unitCount(2, 'bundle')).toBe('2 bundle');
    expect(P.unitCount(1.2345, 'mg')).toBe('1.235 mg');
  });
});

describe('Add in two steps (A2a; checks 135 to 138)', () => {
  it('changing the group clears only the fields the new group doesn’t use', () => {
    const v = form({
      product_group: 'controlled_drug',
      name: 'Butorphanol',
      ndc: '12345-678-90',
      strength: '10 mg/mL',
      dosage_form: 'injectable solution',
      schedule: 'IV',
      units_per_container: '10',
      unit: 'mL',
    });
    const drug = changeAddGroup(v, 'non_controlled_drug');
    expect(drug.cleared).toBe(true);
    expect(drug.values).toMatchObject({ ndc: '12345-678-90', strength: '10 mg/mL', schedule: '' });
    expect(drug.values.unit).toBe('mL');
    const supply = changeAddGroup(v, 'not_medication');
    expect(supply.values).toMatchObject({
      ndc: '',
      strength: '',
      dosage_form: '',
      name: 'Butorphanol',
    });
    expect(supply.values.unit).toBe(UNIT_OTHER);
    expect(supply.values.custom_unit).toBe('mL');
    const empty = changeAddGroup(
      form({ product_group: 'controlled_drug', name: 'X' }),
      'perishables',
    );
    expect(empty.cleared).toBe(false);
  });
  it('Edit: leaving Controlled drug with records is blocked; into it with records asks (139, 145)', () => {
    expect(leavingControlledBlocked('controlled_drug', true, 'non_controlled_drug')).toBe(true);
    expect(leavingControlledBlocked('controlled_drug', false, 'non_controlled_drug')).toBe(false);
    expect(intoControlledNow('non_controlled_drug', true, 'controlled_drug')).toBe(true);
    expect(intoControlledNow('non_controlled_drug', false, 'controlled_drug')).toBe(false);
  });
});

const row = (o: Partial<FederalRow> = {}): FederalRow => ({
  id: 'r1',
  substance: 'Butorphanol',
  display_name: 'Butorphanol',
  schedule: 'IV',
  list_one: false,
  exemption: 'n/a',
  unsure: false,
  inferred: false,
  by_name: true,
  by_ndc: false,
  ...o,
});
const hit = (o: Partial<Extract<FederalResult, { rows: FederalRow[] }>> = {}): FederalResult => ({
  kind: 'block',
  by: 'name',
  rows: [row()],
  schedules: ['IV'],
  entry: 'Butorphanol',
  substance: 'Butorphanol',
  row_id: 'r1',
  all_exemption_yes: false,
  unsure: false,
  inferred: false,
  has_ndc: true,
  ...o,
});

describe('federal list check panel (§3.11; checks 163 to 170, rulings 16:09 and 16:18 CT)', () => {
  it('a block leads with P4 + P4a, then the matched row; links on', () => {
    const v = federalView(hit(), 'Butorphanol 10 mg/mL injectable solution');
    expect(v.tone).toBe('error');
    expect(v.title).toBe(P.federalBlockTitle);
    expect(v.lines).toEqual([P.federalBlockLine, 'Matches Butorphanol, Schedule IV.']);
    expect(v.blockLinks).toBe(true);
    expect(v.canContinue).toBe(false);
  });
  it('not listed: P4, P4a, O1b, S22c (16:18 CT)', () => {
    const v = federalView(hit({ all_exemption_yes: true, unsure: true }), 'X');
    expect(v.lines).toEqual([
      P.federalBlockLine,
      P.exemptionNotListed,
      'Matches Butorphanol, Schedule IV.',
      P.federalMatchCheck,
    ]);
  });
  it('2 schedules use S22h, 3 or more S22h-list with no serial comma', () => {
    expect(federalView(hit({ schedules: ['III', 'IV'] }), 'X').lines[1]).toBe(
      'Matches Butorphanol, Schedule III or IV, depending on the product.',
    );
    expect(federalView(hit({ schedules: ['II', 'III', 'V'] }), 'X').lines[1]).toBe(
      'Matches Butorphanol, Schedule II, III or V, depending on the product.',
    );
  });
  it('an exempt NDC shows only the blue O1 message and the row (16:09 CT)', () => {
    const v = federalView(hit({ kind: 'exempt' }), 'X');
    expect(v.tone).toBe('info');
    expect(v.lines).toEqual([P.exemptionAvailable, 'Matches Butorphanol, Schedule IV.']);
    expect(v.exemption).toBe(true);
    expect(v.canContinue).toBe(true);
    expect(v.blockLinks).toBe(false);
  });
  it('List I, off the list, and a failed check', () => {
    expect(federalView(hit({ kind: 'list_one', substance: 'Ephedrine' }), 'Eph').lines).toEqual([
      P.federalListOneName('Eph'),
      P.federalMatchListOne('Ephedrine'),
    ]);
    expect(federalView({ kind: 'off' }, 'Gab').lines).toEqual([
      P.federalOff('Gab'),
      P.federalOffAdvice,
    ]);
    const u = federalView({ kind: 'unavailable' }, 'X');
    expect(u.tryAgain).toBe(true);
    expect(u.canContinue).toBe(false);
  });
});

describe('switch date (P3e; checks 149, 157)', () => {
  it('checks empty, shape, real date, then today or later', () => {
    const today = '2026-10-19';
    expect(checkSwitchDate('', today)).toEqual({ problem: 'empty' });
    expect(checkSwitchDate('10/2026', today)).toEqual({ problem: 'unreadable' });
    expect(checkSwitchDate('02/30/2027', today)).toEqual({ problem: 'not_real' });
    expect(checkSwitchDate('10/18/2026', today)).toEqual({ problem: 'past' });
    expect(checkSwitchDate('10/19/2026', today)).toEqual({ date: '2026-10-19' });
    expect(switchDateMessage('past')).toBe(P.switchDatePast);
    expect(switchDateMessage('unreadable')).toBe(P.dateShape);
  });
});

describe('reminders and history (§3.13; checks 154, 158)', () => {
  it('shows the soonest and counts the rest', () => {
    const r = (id: string): SwitchReminderRow => ({
      switch_id: id,
      item_id: 'i',
      to_group: 'controlled_drug',
      effective_on: '2026-10-25',
      days: 6,
      name: 'X',
      strength: null,
      dosage_form: null,
      product_group: 'non_controlled_drug',
    });
    expect(pickReminder([])).toBeNull();
    expect(pickReminder([r('a'), r('b'), r('c')])).toMatchObject({
      first: { switch_id: 'a' },
      more: 2,
    });
  });
  it('renders switch history lines', () => {
    const g = (x: string) =>
      ({ controlled_drug: 'Controlled drug', non_controlled_drug: 'Drug' })[x] ?? x;
    const d = (iso: string) => `<${iso}>`;
    expect(switchHistoryLine('switch_done', 'controlled_drug', 'non_controlled_drug', g, d)).toBe(
      'Group switched · Controlled drug → Drug',
    );
    expect(
      switchHistoryLine(
        'switch_scheduled',
        'non_controlled_drug',
        'controlled_drug|2026-10-25',
        g,
        d,
      ),
    ).toBe('Group switch scheduled · Drug → Controlled drug on <2026-10-25>');
    expect(switchHistoryLine('name', null, null, g, d)).toBeNull();
  });
});

describe('clinic today', () => {
  it('reads the date in the clinic time zone', async () => {
    const { todayInZone } = await import('../src');
    // 03:00 UTC on Oct 20 is still Oct 19 in Chicago.
    expect(todayInZone('America/Chicago', new Date('2026-10-20T03:00:00Z'))).toBe('2026-10-19');
    expect(todayInZone('UTC', new Date('2026-10-20T03:00:00Z'))).toBe('2026-10-20');
  });
});

describe('Dialog A checks (§3.11)', () => {
  it('asks for the target, date, controlled fields and reason', async () => {
    const { validateSwitchForm } = await import('../src');
    const blank = {
      to: '',
      date: '',
      reason: '',
      schedule: '',
      strength: '',
      dosage_form: '',
      units_per_container: '',
    };
    const out = validateSwitchForm(blank, {
      from: 'controlled_drug',
      today: '2026-10-19',
      exemption: true,
    });
    expect(Object.keys(out.errors)).toEqual(['switch_to', 'switch_date', 'reason']);
    expect(out.errors.reason).toBe(P.enterExemptionReason);
    const into = validateSwitchForm(
      { ...blank, date: '10/19/2026', units_per_container: '0', reason: 'x' },
      { from: 'non_controlled_drug', today: '2026-10-19', exemption: false },
    );
    expect(Object.keys(into.errors)).toEqual([
      'schedule',
      'strength',
      'dosage_form',
      'units_per_container',
    ]);
    expect(into.date).toBe('2026-10-19');
  });
});

describe('unit kept across an Edit group change (regression 118)', () => {
  it('a Supplies unit becomes Other unit with Unit name on Controlled drug, and back again', () => {
    const toCtl = unitChoice('controlled_drug', resolveUnit('not_medication', 'box', ''));
    expect(toCtl).toEqual({ unit: UNIT_OTHER, custom_unit: 'box' });
    expect(
      unitChoice('not_medication', resolveUnit('controlled_drug', toCtl.unit, toCtl.custom_unit)),
    ).toEqual({ unit: 'box', custom_unit: '' });
  });
});

describe('check 193 & check 194 (owner 2026-10-27 09:21 & 09:25 CT)', () => {
  it('collects current and historical names and NDCs while keeping currentNdc for exemption check (193)', async () => {
    const { itemFederalHistory } = await import('../src');
    const h = itemFederalHistory({ name: 'Saline Flush', ndc: '12345-678-99' }, [
      { field: 'item_added', old_value: null, new_value: 'Ketamine 100 mg/mL' },
      { field: 'item_name', old_value: 'Ketamine 100 mg/mL', new_value: 'Renamed Drug' },
      { field: 'item_name', old_value: 'Renamed Drug', new_value: 'Saline Flush' },
      { field: 'ndc', old_value: '12345-678-13', new_value: '12345-678-99' },
    ]);
    expect(h.names).toEqual(['Saline Flush', 'Ketamine 100 mg/mL', 'Renamed Drug']);
    expect(h.ndcs).toEqual(['12345-678-99', '12345-678-13']);
    expect(h.currentNdc).toBe('12345-678-99');
  });

  it('uses COPY-028b P7 Option A wording for ndcHelp and ndcShape and keeps both in DEA_DRAFT_PENDING_REVIEW (194)', async () => {
    const { DEA_DRAFT_PENDING_REVIEW } = await import('../src');
    expect(P.ndcHelp).toBe(
      'The 10-digit National Drug Code on the package, for example 12345-678-90. Type it with its dashes.',
    );
    expect(P.ndcShape).toBe('Enter the 10-digit NDC as printed, for example 12345-678-90');
    expect(DEA_DRAFT_PENDING_REVIEW).toContain('ndcHelp');
    expect(DEA_DRAFT_PENDING_REVIEW).toContain('ndcShape');
    expect(DEA_DRAFT_PENDING_REVIEW.length).toBe(179);
  });
});
