/**
 * PVS-028a: the rules of Add or edit item and Locations that both the web program and the tests
 * use. The database runs the same rules again (public.save_item, delete_location).
 */
import { isControlledGroup, isDrugGroup, itemLabel, normalizeKey } from './itemLabel';
import { ndcState } from './ndc';
import { P } from './placeholders';
import { PRODUCT_GROUPS, SCHEDULES, type ProductGroup, type Schedule } from './roles';
import { CUSTOM_UNIT_MAX, resolveUnit, UNIT_OTHER, unitChoice } from './units';
import type { FieldErrors } from './validation';

/**
 * Error summary order = field order on the form. Addendum (LAYOUT-028a §3.8, §3.10): the Product
 * group card first on Edit, then NDC first for drugs (the dash-format pick in NDC's place), Name,
 * Strength, Dosage form, Manufacturer, Unit or Unit name, the controlled fields, Stock, Barcodes.
 */
export const ITEM_FIELD_ORDER = [
  'product_group',
  'ndc',
  'ndc_format',
  'name',
  'strength',
  'dosage_form',
  'manufacturer',
  'unit',
  'custom_unit',
  'schedule',
  'units_per_container',
  'default_location',
  'reorder_point',
  'warning_window_days',
  'barcodes',
  'reason',
] as const;

/** The form's values as typed (strings), the same shape on Add and Edit. */
export interface ItemFormValues {
  name: string;
  manufacturer: string;
  /** A list unit, `UNIT_OTHER` ("Other unit"), or '' (nothing chosen). */
  unit: string;
  /** Unit name, used when `unit` is `UNIT_OTHER`. */
  custom_unit: string;
  product_group: string;
  schedule: string;
  units_per_container: string;
  default_location: string;
  reorder_point: string;
  warning_window_days: string;
  barcodes: string[];
  ndc: string;
  strength: string;
  dosage_form: string;
}

export const EMPTY_ITEM_FORM: ItemFormValues = {
  name: '',
  manufacturer: '',
  unit: '',
  custom_unit: '',
  product_group: '',
  schedule: '',
  units_per_container: '',
  default_location: '',
  reorder_point: '',
  warning_window_days: '',
  barcodes: [''],
  ndc: '',
  strength: '',
  dosage_form: '',
};

/**
 * Addendum §3.8a: an NDC saves only in a known dash pattern (4-4-2, 5-3-2 or 5-4-1). This replaces
 * COPY-028a I15's "10 or 11 numbers, hyphens optional" check; `ndcShape` keeps its wording.
 */
export function isNdcShape(value: string): boolean {
  return ndcState(value) === 'ok';
}

/** The unit the form would save (the list unit, or Unit name matched to the list). */
export function formUnit(v: ItemFormValues): string {
  return resolveUnit(
    isProductGroup(v.product_group) ? v.product_group : null,
    v.unit,
    v.custom_unit,
  );
}

/** A saved item's values as the form shows them (an off-list unit shows as Other + Unit name). */
export function itemFormFromSaved(v: Omit<ItemFormValues, 'custom_unit'>): ItemFormValues {
  const group = isProductGroup(v.product_group) ? v.product_group : null;
  return { ...v, ...unitChoice(group, v.unit) };
}

/** Typed barcodes: trimmed, blank rows ignored, repeats once (BRIEF I2). */
export function cleanBarcodes(rows: string[]): string[] {
  const seen = new Set<string>();
  for (const r of rows) {
    const b = r.trim();
    if (b) seen.add(b);
  }
  return [...seen].sort();
}

const isWhole = (v: string, min: number) => /^[0-9]+$/.test(v.trim()) && Number(v.trim()) >= min;

export function isProductGroup(v: string): v is ProductGroup {
  return (PRODUCT_GROUPS as readonly string[]).includes(v);
}

export function isSchedule(v: string): v is Schedule {
  return (SCHEDULES as readonly string[]).includes(v);
}

/**
 * The Add and Edit item checks, after Save only (house rule), in field order. Strength, dosage form
 * and NDC are looked at only for the drug groups; Schedule and Units per container only for
 * Controlled drug. Manufacturer is required for Drug and Controlled drug (a blank or spaces counts as
 * empty). `needsReason` is true when the change touches controlled status (see `touchesControlled`).
 */
export function validateItemForm(
  v: ItemFormValues,
  opts: { needsReason?: boolean; reason?: string } = {},
): FieldErrors {
  const e: FieldErrors = {};
  const group = isProductGroup(v.product_group) ? v.product_group : null;
  const drug = isDrugGroup(group);
  const controlled = isControlledGroup(group);
  if (!group) e.product_group = P.chooseProductGroup;
  if (drug) {
    const n = ndcState(v.ndc);
    if (n === 'empty') e.ndc = P.enterNdc;
    else if (n === 'needs_format') e.ndc_format = P.chooseNdcFormat;
    else if (n === 'bad') e.ndc = P.ndcShape;
  }
  if (!v.name.trim()) e.name = P.enterName;
  if (drug && !v.manufacturer.trim()) e.manufacturer = P.enterManufacturer;
  if (!v.unit.trim()) e.unit = P.enterUnit;
  else if (v.unit === UNIT_OTHER) {
    if (!v.custom_unit.trim()) e.custom_unit = P.enterUnit;
    else if (v.custom_unit.trim().length > CUSTOM_UNIT_MAX) e.custom_unit = P.customUnitTooLong;
  }
  if (controlled) {
    if (!(SCHEDULES as readonly string[]).includes(v.schedule)) e.schedule = P.chooseSchedule;
    if (!isWhole(v.units_per_container, 1)) e.units_per_container = P.enterUnitsPerContainer;
  }
  if (!v.default_location) e.default_location = P.chooseDefaultLocation;
  if (!isWhole(v.reorder_point, 0)) e.reorder_point = P.enterReorderPoint;
  if (v.warning_window_days.trim() && !isWhole(v.warning_window_days, 1))
    e.warning_window_days = P.enterWindow;
  if (drug) {
    if (!v.strength.trim()) e.strength = P.enterStrength;
    if (!v.dosage_form.trim()) e.dosage_form = P.enterDosageForm;
  }
  if (opts.needsReason && !(opts.reason ?? '').trim()) e.reason = P.enterReason;
  // Insertion order follows checks, not the form; the summary lists errors in form order.
  const sorted: FieldErrors = {};
  for (const k of ITEM_FIELD_ORDER) if (e[k]) sorted[k] = e[k];
  for (const k of Object.keys(e)) if (!sorted[k]) sorted[k] = e[k]!;
  return sorted;
}

const num = (s: string) => (s.trim() === '' ? '' : String(Number(s.trim())));

/**
 * BRIEF I5: a reason is needed when the change touches controlled status: the group moves to or from
 * Controlled drug, the schedule changes, or any field changes on a controlled item. Never on Add.
 * It appears as soon as such a field differs from the saved value and goes if it's changed back.
 * Drug facts are compared only while the group is a drug group (they're kept, not edited, otherwise).
 */
export function touchesControlled(saved: ItemFormValues, current: ItemFormValues): boolean {
  if (!isControlledGroup(saved.product_group) && !isControlledGroup(current.product_group))
    return false;
  const t = (s: string) => s.trim();
  const drug = isDrugGroup(current.product_group);
  const same =
    t(saved.name) === t(current.name) &&
    t(saved.manufacturer) === t(current.manufacturer) &&
    formUnit(saved) === formUnit(current) &&
    saved.product_group === current.product_group &&
    saved.schedule === current.schedule &&
    num(saved.units_per_container) === num(current.units_per_container) &&
    saved.default_location === current.default_location &&
    num(saved.reorder_point) === num(current.reorder_point) &&
    num(saved.warning_window_days) === num(current.warning_window_days) &&
    cleanBarcodes(saved.barcodes).join('\n') === cleanBarcodes(current.barcodes).join('\n') &&
    (!drug ||
      (t(saved.ndc) === t(current.ndc) &&
        t(saved.strength) === t(current.strength) &&
        t(saved.dosage_form) === t(current.dosage_form)));
  return !same;
}

/** Another item, as the duplicate check needs it. */
export interface ItemKey {
  id: string;
  label: string;
  manufacturer: string | null;
}

export type DuplicateResult = { kind: 'maker'; n: number } | { kind: 'nomaker'; n: number } | null;

/**
 * BRIEF I7 (rev note 3): compares the combined label plus manufacturer, case and extra spaces
 * ignored. Both items have a manufacturer: a match needs both to be the same. Either has none: the
 * label alone is compared. A warning only, never blocks Save. Pass the candidate's label already
 * built with `itemLabel` (current group), and leave the item being edited out of `others`.
 */
export function findDuplicates(
  candidate: { label: string; manufacturer: string },
  others: ItemKey[],
): DuplicateResult {
  const label = normalizeKey(candidate.label);
  if (!label) return null;
  const maker = normalizeKey(candidate.manufacturer);
  let both = 0;
  let labelOnly = 0;
  for (const o of others) {
    if (normalizeKey(o.label) !== label) continue;
    const om = normalizeKey(o.manufacturer);
    if (maker && om) {
      if (maker === om) both += 1;
    } else labelOnly += 1;
  }
  if (both > 0) return { kind: 'maker', n: both };
  if (labelOnly > 0) return { kind: 'nomaker', n: labelOnly };
  return null;
}

/** The warning line for a duplicate result, or null. */
export function duplicateMessage(
  label: string,
  manufacturer: string,
  d: DuplicateResult,
): string | null {
  if (!d) return null;
  return d.kind === 'maker'
    ? P.duplicateName(label, manufacturer.trim(), d.n)
    : P.duplicateNameNoMaker(label, d.n);
}

/** Label built from form values (current group; kept values hidden for non-drug groups). */
export function formLabel(v: ItemFormValues): string {
  return itemLabel({
    name: v.name,
    product_group: (isProductGroup(v.product_group)
      ? v.product_group
      : 'not_medication') as ProductGroup,
    strength: v.strength,
    dosage_form: v.dosage_form,
  });
}

// ------------------------------------------------------------------------- Locations

export interface LocationDeleteItem {
  id: string;
  name: string;
  manufacturer: string | null;
  strength: string | null;
  dosage_form: string | null;
  product_group: ProductGroup;
}

/** What `location_delete_check` answers (LAYOUT-028a 4.2). */
export interface LocationDeleteCheck {
  name: string;
  lots_on_hand: number;
  default_count: number;
  other_count: number;
  items: LocationDeleteItem[];
}

export type DeleteShape = 'stock' | 'last' | 'replace' | 'plain';

/** The dialog's shape is chosen by the server's answer, never by guessing (LAYOUT-028a 4.2). */
export function deleteShape(c: LocationDeleteCheck): DeleteShape {
  if (c.lots_on_hand > 0) return 'stock';
  if (c.default_count > 0 && c.other_count === 0) return 'last';
  if (c.default_count > 0) return 'replace';
  return 'plain';
}

/** COPY-028a D7: the first 5 items, then "and {m} more"; exactly 6 shows all 6. */
export function splitDeleteList<T>(items: T[], total: number): { shown: T[]; more: number } {
  if (total <= 6) return { shown: items.slice(0, total), more: 0 };
  return { shown: items.slice(0, 5), more: total - 5 };
}

/**
 * QA-028a D1: holds an update while the pointer is down on Save. The duplicate warning is worked
 * out on blur and while typing; if it appeared between pointer down and the click, the layout would
 * shift and the click would miss the button. Held values are applied when the pointer is released.
 */
export interface HoldGate<T> {
  set(value: T): void;
  hold(): void;
  release(): void;
  readonly held: boolean;
}

export function createHoldGate<T>(apply: (value: T) => void): HoldGate<T> {
  let held = false;
  let pending: { value: T } | null = null;
  return {
    set(value) {
      if (held) pending = { value };
      else apply(value);
    },
    hold() {
      held = true;
    },
    release() {
      held = false;
      if (pending) {
        const p = pending;
        pending = null;
        apply(p.value);
      }
    },
    get held() {
      return held;
    },
  };
}

/** QA-028a D3: Add item preselects the default location when the clinic has exactly one. */
export function initialDefaultLocation(current: string, locations: { id: string }[]): string {
  if (current) return current;
  return locations.length === 1 ? (locations[0]?.id ?? '') : '';
}

// ------------------------------------------------------------------------- addendum: groups

/**
 * A2a, LAYOUT-028a §3.8 (Add only): choosing a different group keeps the shared fields and clears
 * the ones the new group doesn't use. `cleared` says whether anything was actually emptied (T10).
 * The unit is kept; one that isn't on the new group's list shows as Other unit.
 */
export function changeAddGroup(
  v: ItemFormValues,
  to: ProductGroup,
): { values: ItemFormValues; cleared: boolean } {
  const from = isProductGroup(v.product_group) ? v.product_group : null;
  const next: ItemFormValues = { ...v, product_group: to };
  let cleared = false;
  const clear = (k: 'ndc' | 'strength' | 'dosage_form' | 'schedule' | 'units_per_container') => {
    if (next[k].trim()) cleared = true;
    next[k] = '';
  };
  if (isDrugGroup(from) && !isDrugGroup(to)) {
    clear('ndc');
    clear('strength');
    clear('dosage_form');
  }
  if (isControlledGroup(from) && !isControlledGroup(to)) {
    clear('schedule');
    clear('units_per_container');
  }
  if (from !== to) Object.assign(next, unitChoice(to, resolveUnit(from, v.unit, v.custom_unit)));
  return { values: next, cleared };
}

/** A4, check 139: Edit can't move a Controlled drug item with records out of the group. */
export function leavingControlledBlocked(
  savedGroup: string,
  hasRecords: boolean,
  next: string,
): boolean {
  return savedGroup === 'controlled_drug' && hasRecords && next !== 'controlled_drug';
}

/** A4a, COPY-028b Q4: Edit into Controlled drug with records needs confirm 1 and 2 ("now"). */
export function intoControlledNow(savedGroup: string, hasRecords: boolean, next: string): boolean {
  return savedGroup !== 'controlled_drug' && hasRecords && next === 'controlled_drug';
}
