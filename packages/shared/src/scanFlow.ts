/**
 * PVS-028d scan-or-type flow shared by the phone and the desktop.
 * Step changes, create-on-receive defaults, the receive RPC arguments, receipt object paths,
 * and link errors live here so the two apps cannot drift on those decisions.
 */
import type { Gs1Decode } from './gs1';
import { isControlledGroup, isDrugGroup } from './itemLabel';
import { validateItemForm } from './items';
import { findNdcCatalogByDigits } from './ndcCatalog';
import { formatNdc, ndcDigits, type NdcPattern } from './ndc';
import { notFoundMessage } from './errors';
import { P } from './placeholders';
import type { ProductGroup } from './roles';
import {
  identifyFromScan,
  normalizeReceiveLot,
  validateReceiveForm,
  type ReceiveFormValues,
  type ScanItem,
} from './scan';
import type { FieldErrors } from './validation';

export const RECEIPT_BUCKET = 'receipt-attachments';

/** UUID for a receipt object name. Uses crypto.randomUUID when the runtime has it. */
export function newReceiptObjectId(): string {
  const cryptoRef = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoRef && typeof cryptoRef.randomUUID === 'function') return cryptoRef.randomUUID();
  const bytes = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const RECEIPT_MIME = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;

export type ReceiptContentType = keyof typeof RECEIPT_MIME;

const EMPTY_DECODE: Gs1Decode = { ais: {}, ignoredSerial: false };

/** Drug identity on the symbol: confirm those facts before Add to inventory. */
export function needsDrugFactsConfirm(
  item: Pick<ScanItem, 'product_group'>,
  decode: Pick<Gs1Decode, 'ndcDigits' | 'lot' | 'expiresOn'>,
): boolean {
  return (
    isDrugGroup(item.product_group) && Boolean(decode.ndcDigits || decode.lot || decode.expiresOn)
  );
}

export interface CreateOnReceiveDraft {
  name: string;
  manufacturer: string;
  unit: string;
  product_group: ProductGroup;
  schedule: string;
  units_per_container: string;
  default_location: string;
  reorder_point: string;
  warning_window_days: string;
  barcode: string;
  ndc: string;
  strength: string;
  dosage_form: string;
  /** NDC digits from the scan, when the symbol carried one. Not a typed field. */
  decodedNdcDigits: string;
}

/**
 * Defaults for Create item and receive.
 * A decoded drug NDC is a drug (controlled when the catalog says so), with that NDC filled in.
 * It is never a Supplies placeholder with a null NDC.
 */
export function createOnReceiveDraft(input: {
  barcode: string;
  ndcDigits?: string;
  defaultLocationId?: string | null;
}): CreateOnReceiveDraft {
  const digits = input.ndcDigits?.replace(/\D/g, '') ?? '';
  const cat = digits ? findNdcCatalogByDigits(digits) : null;
  const controlled = Boolean(cat?.schedule);
  const drug = Boolean(digits);
  return {
    name: cat?.name ?? `Received ${input.barcode.slice(-4)}`,
    manufacturer: cat?.manufacturer ?? '',
    unit: cat?.unit || 'each',
    product_group: controlled ? 'controlled_drug' : drug ? 'non_controlled_drug' : 'not_medication',
    schedule: cat?.schedule ?? '',
    units_per_container: cat?.units_per_container != null ? String(cat.units_per_container) : '',
    default_location: input.defaultLocationId ?? '',
    reorder_point: '0',
    warning_window_days: '',
    barcode: input.barcode,
    ndc: cat?.ndc ?? digits,
    strength: cat?.strength ?? '',
    dosage_form: cat?.dosage_form ?? '',
    decodedNdcDigits: digits,
  };
}

/** Supplies is not offered once the symbol decoded a drug NDC. */
export function createOnReceiveGroups(
  decodedNdcDigits: string | undefined,
): readonly ProductGroup[] {
  if (decodedNdcDigits) return ['non_controlled_drug', 'controlled_drug'];
  return ['not_medication', 'perishables', 'non_controlled_drug', 'controlled_drug'];
}

export function validateCreateOnReceive(
  draft: CreateOnReceiveDraft,
  decodedNdcDigits?: string,
): FieldErrors {
  const errors = validateItemForm({
    name: draft.name,
    manufacturer: draft.manufacturer,
    unit: draft.unit,
    custom_unit: '',
    product_group: draft.product_group,
    schedule: draft.schedule,
    units_per_container: draft.units_per_container,
    default_location: draft.default_location,
    reorder_point: draft.reorder_point,
    warning_window_days: draft.warning_window_days,
    barcodes: draft.barcode.trim() ? [draft.barcode.trim()] : [],
    ndc: draft.ndc,
    strength: draft.strength,
    dosage_form: draft.dosage_form,
  });
  const digits = decodedNdcDigits ?? draft.decodedNdcDigits;
  if (digits && !isDrugGroup(draft.product_group)) {
    errors.product_group = P.chooseProductGroup;
  }
  return errors;
}

export function withNdcPattern(
  draft: CreateOnReceiveDraft,
  pattern: NdcPattern,
): CreateOnReceiveDraft {
  return { ...draft, ndc: formatNdc(ndcDigits(draft.ndc), pattern) };
}

/** The item the receive step shows after create. Drug facts come from the draft, not nulls. */
export function scanItemFromCreate(itemId: string, draft: CreateOnReceiveDraft): ScanItem {
  const drug = isDrugGroup(draft.product_group);
  return {
    item_id: itemId,
    item_name: draft.name.trim() || 'Created item',
    manufacturer: draft.manufacturer.trim() || null,
    product_group: draft.product_group,
    strength: drug ? draft.strength.trim() || null : null,
    dosage_form: drug ? draft.dosage_form.trim() || null : null,
    ndc: drug ? draft.ndc.trim() || null : null,
    barcodes: draft.barcode.trim() ? [draft.barcode.trim()] : [],
    default_location_id: draft.default_location || null,
    schedule: isControlledGroup(draft.product_group) ? draft.schedule || null : null,
  };
}

export interface CreateOnReceiveRpcArgs {
  p_clinic: string;
  p_name: string;
  p_manufacturer: string | null;
  p_unit: string;
  p_product_group: ProductGroup;
  p_schedule: string | null;
  p_units_per_container: number | null;
  p_default_location: string;
  p_reorder_point: number;
  p_warning_window_days: number | null;
  p_barcodes: string[];
  p_ndc: string | null;
  p_strength: string | null;
  p_dosage_form: string | null;
}

export function createOnReceiveRpcArgs(
  clinicId: string,
  draft: CreateOnReceiveDraft,
): CreateOnReceiveRpcArgs {
  const drug = isDrugGroup(draft.product_group);
  const controlled = isControlledGroup(draft.product_group);
  return {
    p_clinic: clinicId,
    p_name: draft.name.trim(),
    p_manufacturer: draft.manufacturer.trim() || null,
    p_unit: draft.unit.trim(),
    p_product_group: draft.product_group,
    p_schedule: controlled ? draft.schedule.trim() || null : null,
    p_units_per_container:
      controlled && draft.units_per_container.trim() ? Number(draft.units_per_container) : null,
    p_default_location: draft.default_location,
    p_reorder_point: Number(draft.reorder_point || 0),
    p_warning_window_days: draft.warning_window_days.trim()
      ? Number(draft.warning_window_days)
      : null,
    p_barcodes: draft.barcode.trim() ? [draft.barcode.trim()] : [],
    p_ndc: drug ? draft.ndc.trim() || null : null,
    p_strength: drug ? draft.strength.trim() || null : null,
    p_dosage_form: drug ? draft.dosage_form.trim() || null : null,
  };
}

export function normalizeReceiptContentType(
  raw: string | null | undefined,
  fileName?: string,
): ReceiptContentType | null {
  const mime = (raw ?? '').toLowerCase().split(';')[0]!.trim();
  if (mime === 'image/jpg' || mime === 'image/pjpeg' || mime === 'image/jpeg') return 'image/jpeg';
  if (mime === 'image/png' || mime === 'image/webp') return mime;
  const ext = (fileName ?? '').toLowerCase().split('.').pop();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return null;
}

function safeClinicId(id: string): boolean {
  return /^[A-Za-z0-9-]{1,64}$/.test(id);
}

/** `{clinicId}/receipts/{objectId}.{ext}` — the only path receive_stock will keep. */
export function receiptObjectPath(
  clinicId: string,
  contentType: string,
  objectId: string,
  fileName?: string,
): { path: string; contentType: ReceiptContentType } | null {
  const type = normalizeReceiptContentType(contentType, fileName);
  if (!type || !safeClinicId(clinicId)) return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(objectId)) {
    return null;
  }
  return {
    path: `${clinicId}/receipts/${objectId}.${RECEIPT_MIME[type]}`,
    contentType: type,
  };
}

export function isClinicReceiptPath(clinicId: string, path: string): boolean {
  if (!safeClinicId(clinicId) || !path || path.includes('..') || path.includes('\\')) return false;
  const escaped = clinicId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    `^${escaped}/receipts/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|png|webp)$`,
    'i',
  ).test(path);
}

export function receiptTypeMatchesPath(path: string, contentType: ReceiptContentType): boolean {
  const ext = RECEIPT_MIME[contentType];
  return path.toLowerCase().endsWith(`.${ext}`);
}

/**
 * Upload bytes, then return the clinic-prefixed path. A failed or skipped upload returns no path,
 * so callers cannot store `receipts/local/...`.
 */
export async function storeReceiptPhoto(
  upload: (path: string, body: Blob, contentType: ReceiptContentType) => Promise<boolean>,
  clinicId: string,
  file: { body: Blob; contentType: string; fileName?: string },
  objectId: string,
): Promise<
  | { path: string; contentType: ReceiptContentType }
  | { error: 'unsupported-type' | 'upload-failed' }
> {
  const prepared = receiptObjectPath(clinicId, file.contentType, objectId, file.fileName);
  if (!prepared || !isClinicReceiptPath(clinicId, prepared.path))
    return { error: 'unsupported-type' };
  const ok = await upload(prepared.path, file.body, prepared.contentType);
  if (!ok) return { error: 'upload-failed' };
  return prepared;
}

export interface ReceiveStockArgs {
  p_clinic: string;
  p_item: string;
  p_quantity: number;
  p_location: string;
  p_lot: string;
  p_expires_on: string | null;
  p_barcode: string | null;
  p_attachment_path: string | null;
  p_attachment_content_type: string | null;
}

/**
 * Arguments for `receive_stock`. The scanned symbol is sent when there is one.
 * An attachment is sent only when it is a real clinic-prefixed object path.
 */
export function buildReceiveStockArgs(input: {
  clinicId: string;
  itemId: string;
  productGroup: ProductGroup | string | null | undefined;
  values: ReceiveFormValues;
  barcode?: string | null;
  attachmentPath?: string | null;
  attachmentContentType?: string | null;
}): { ok: true; args: ReceiveStockArgs } | { ok: false; errors: FieldErrors } {
  const errors = validateReceiveForm(input.values, input.productGroup);
  const path = input.attachmentPath?.trim() || '';
  if (path) {
    const type = normalizeReceiptContentType(input.attachmentContentType);
    if (
      !isClinicReceiptPath(input.clinicId, path) ||
      !type ||
      !receiptTypeMatchesPath(path, type)
    ) {
      errors.attachment = P.serverRefusal;
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  const type = path ? normalizeReceiptContentType(input.attachmentContentType) : null;
  return {
    ok: true,
    args: {
      p_clinic: input.clinicId,
      p_item: input.itemId,
      p_quantity: Number(input.values.quantity.trim()),
      p_location: input.values.location_id,
      p_lot: normalizeReceiveLot(input.values.lot),
      p_expires_on: input.values.expires_on.trim() || null,
      p_barcode: input.barcode?.trim() || null,
      p_attachment_path: path || null,
      p_attachment_content_type: type,
    },
  };
}

/** Stay on the link step unless the link RPC succeeded. A taken barcode must stay visible there. */
export function shouldAdvanceAfterLink(ok: boolean): boolean {
  return ok;
}

export function linkBarcodeRefusal(errorMessage: string | null | undefined): string {
  if ((errorMessage ?? '').includes('taken:barcode')) return P.barcodeTaken('another item', null);
  return notFoundMessage(errorMessage) ?? P.serverRefusal;
}

export type ScanFlowStep =
  | { kind: 'search' }
  | { kind: 'unknown'; barcode: string; decode: Gs1Decode }
  | { kind: 'create'; barcode: string; decode: Gs1Decode; draft: CreateOnReceiveDraft }
  | { kind: 'link'; barcode: string; decode: Gs1Decode }
  | { kind: 'confirm-facts'; item: ScanItem; decode: Gs1Decode; barcode: string }
  | { kind: 'identified'; item: ScanItem; decode: Gs1Decode; barcode?: string }
  | { kind: 'receive'; item: ScanItem; decode: Gs1Decode; barcode?: string }
  | { kind: 'saved'; item: ScanItem; decode: Gs1Decode; barcode?: string; itemId: string };

export const INITIAL_SCAN_FLOW: ScanFlowStep = { kind: 'search' };

export type ScanFlowAction =
  | { type: 'commit-scan'; raw: string; items: ScanItem[] }
  | { type: 'pick-item'; item: ScanItem }
  | { type: 'confirm-continue' }
  | { type: 'add-to-inventory' }
  | { type: 'begin-create'; defaultLocationId?: string | null }
  | { type: 'update-draft'; patch: Partial<CreateOnReceiveDraft> }
  | { type: 'begin-link' }
  | { type: 'linked'; item: ScanItem }
  | { type: 'created'; item: ScanItem }
  | { type: 'saved'; itemId: string }
  | { type: 'reset' };

function identified(item: ScanItem, decode: Gs1Decode, barcode: string | undefined): ScanFlowStep {
  return { kind: 'identified', item, decode, barcode };
}

export function scanFlowReducer(state: ScanFlowStep, action: ScanFlowAction): ScanFlowStep {
  switch (action.type) {
    case 'reset':
      return INITIAL_SCAN_FLOW;
    case 'commit-scan': {
      const result = identifyFromScan(action.raw, action.items);
      if (result.kind === 'empty') return state;
      if (result.kind === 'unknown') {
        return { kind: 'unknown', barcode: result.barcode, decode: result.decode };
      }
      const barcode = action.raw.trim();
      if (needsDrugFactsConfirm(result.item, result.decode)) {
        return { kind: 'confirm-facts', item: result.item, decode: result.decode, barcode };
      }
      return identified(result.item, result.decode, barcode);
    }
    case 'pick-item':
      return identified(action.item, EMPTY_DECODE, undefined);
    case 'confirm-continue':
      if (state.kind !== 'confirm-facts') return state;
      return identified(state.item, state.decode, state.barcode);
    case 'add-to-inventory':
      if (state.kind !== 'identified') return state;
      return {
        kind: 'receive',
        item: state.item,
        decode: state.decode,
        barcode: state.barcode,
      };
    case 'begin-create': {
      if (state.kind !== 'unknown') return state;
      return {
        kind: 'create',
        barcode: state.barcode,
        decode: state.decode,
        draft: createOnReceiveDraft({
          barcode: state.barcode,
          ndcDigits: state.decode.ndcDigits,
          defaultLocationId: action.defaultLocationId,
        }),
      };
    }
    case 'update-draft': {
      if (state.kind !== 'create') return state;
      const draft: CreateOnReceiveDraft = { ...state.draft, ...action.patch };
      if (!isControlledGroup(draft.product_group)) {
        draft.schedule = '';
        draft.units_per_container = '';
      }
      return { ...state, draft };
    }
    case 'begin-link':
      if (state.kind !== 'unknown') return state;
      return { kind: 'link', barcode: state.barcode, decode: state.decode };
    case 'linked':
      if (state.kind !== 'link') return state;
      return {
        kind: 'receive',
        item: action.item,
        decode: state.decode,
        barcode: state.barcode,
      };
    case 'created':
      if (state.kind !== 'create') return state;
      return {
        kind: 'receive',
        item: action.item,
        decode: state.decode,
        barcode: state.barcode,
      };
    case 'saved':
      if (state.kind !== 'receive' && state.kind !== 'identified') return state;
      return {
        kind: 'saved',
        item: state.item,
        decode: state.decode,
        barcode: state.barcode,
        itemId: action.itemId,
      };
    default:
      return state;
  }
}
