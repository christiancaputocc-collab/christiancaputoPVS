import { describe, expect, it, vi } from 'vitest';
import {
  INITIAL_SCAN_FLOW,
  P,
  buildReceiveStockArgs,
  createOnReceiveDraft,
  createOnReceiveGroups,
  isClinicReceiptPath,
  linkBarcodeRefusal,
  needsDrugFactsConfirm,
  newReceiptObjectId,
  normalizeReceiptContentType,
  parseGs1,
  receiptObjectPath,
  scanFlowReducer,
  scanItemFromCreate,
  shouldAdvanceAfterLink,
  storeReceiptPhoto,
  validateReceiveForm,
  type ScanItem,
} from '../src';

const gloves: ScanItem = {
  item_id: 'gloves',
  item_name: 'Exam gloves M',
  manufacturer: null,
  product_group: 'not_medication',
  strength: null,
  dosage_form: null,
  ndc: null,
  barcodes: ['0611111111116'],
};

const gaba: ScanItem = {
  item_id: 'gaba',
  item_name: 'Gabapentin',
  manufacturer: 'Northfield Labs',
  product_group: 'controlled_drug',
  strength: '100 mg',
  dosage_form: 'capsule',
  ndc: '12345-678-10',
  barcodes: [],
  schedule: 'V',
};

const items = [gloves, gaba];
const GS1 = '(01)00312345678104(17)271231(10)LOT-DEMO(21)SERIAL-IGNORE';

describe('GS1 AI 17 day 00', () => {
  it('reads day 00 as the last day of the month, including February', () => {
    expect(parseGs1('(17)271200').expiresOn).toBe('2027-12-31');
    expect(parseGs1('(17)270200').expiresOn).toBe('2027-02-28');
    expect(parseGs1('(17)240200').expiresOn).toBe('2024-02-29');
    expect(parseGs1('(17)271231').expiresOn).toBe('2027-12-31');
    expect(parseGs1('(17)271232').expiresOn).toBeUndefined();
    expect(parseGs1('(17)270000').expiresOn).toBeUndefined();
  });
});

describe('receive quantity is a whole number', () => {
  it('rejects fractions that the integer column would round', () => {
    expect(
      validateReceiveForm(
        { quantity: '1.5', location_id: 'loc', lot: '', expires_on: '' },
        'not_medication',
      ).quantity,
    ).toBe('Enter the quantity.');
    expect(
      validateReceiveForm(
        { quantity: '2', location_id: 'loc', lot: '', expires_on: '' },
        'not_medication',
      ),
    ).toEqual({});
  });
});

describe('scan flow shared by phone and desktop', () => {
  it('confirms drug facts before add to inventory when the decode carries them', () => {
    const decode = parseGs1(GS1);
    expect(needsDrugFactsConfirm(gaba, decode)).toBe(true);
    expect(needsDrugFactsConfirm(gloves, decode)).toBe(false);
    expect(
      needsDrugFactsConfirm(gaba, { ndcDigits: undefined, lot: undefined, expiresOn: undefined }),
    ).toBe(false);
    const step = scanFlowReducer(INITIAL_SCAN_FLOW, {
      type: 'commit-scan',
      raw: GS1,
      items,
    });
    expect(step.kind).toBe('confirm-facts');
    if (step.kind !== 'confirm-facts') return;
    const next = scanFlowReducer(step, { type: 'confirm-continue' });
    expect(next.kind).toBe('identified');
    if (next.kind !== 'identified') return;
    expect(next.barcode).toBe(GS1);
    expect(next.decode.lot).toBe('LOT-DEMO');
  });

  it('opens a supplies barcode straight to the item and keeps the symbol', () => {
    const step = scanFlowReducer(INITIAL_SCAN_FLOW, {
      type: 'commit-scan',
      raw: '0611111111116',
      items,
    });
    expect(step.kind).toBe('identified');
    if (step.kind !== 'identified') return;
    expect(step.item.item_id).toBe('gloves');
    expect(step.barcode).toBe('0611111111116');
  });

  it('reset from the success step returns to search', () => {
    const saved = scanFlowReducer(
      { kind: 'identified', item: gloves, decode: { ais: {}, ignoredSerial: false }, barcode: 'x' },
      { type: 'saved', itemId: 'gloves' },
    );
    expect(saved.kind).toBe('saved');
    expect(scanFlowReducer(saved, { type: 'reset' }).kind).toBe('search');
  });

  it('does not leave the link step until the link succeeds', () => {
    const unknown = scanFlowReducer(INITIAL_SCAN_FLOW, {
      type: 'commit-scan',
      raw: '0987654321098',
      items,
    });
    const link = scanFlowReducer(unknown, { type: 'begin-link' });
    expect(link.kind).toBe('link');
    expect(shouldAdvanceAfterLink(false)).toBe(false);
    expect(scanFlowReducer(link, { type: 'linked', item: gloves }).kind).toBe('receive');
    expect(linkBarcodeRefusal('pvs:taken:barcode')).toContain('another item');
    expect(linkBarcodeRefusal('pvs:forbidden')).toBe(P.serverRefusal);
  });
});

describe('create-on-receive draft', () => {
  it('uses the decoded NDC as a drug, not a supplies placeholder', () => {
    const drug = createOnReceiveDraft({
      barcode: '00312345678029',
      ndcDigits: '1234567802',
      defaultLocationId: 'loc1',
    });
    expect(drug.product_group).toBe('non_controlled_drug');
    expect(drug.ndc).toBe('12345-678-02');
    expect(drug.strength).toBe('75 mg');
    expect(drug.dosage_form).toBe('chewable tablet');
    expect(createOnReceiveGroups(drug.decodedNdcDigits)).not.toContain('not_medication');
    const created = scanItemFromCreate('new', drug);
    expect(created.ndc).toBe('12345-678-02');
    expect(created.strength).toBe('75 mg');
    expect(created.product_group).toBe('non_controlled_drug');
  });

  it('keeps a controlled catalog NDC on Controlled drug', () => {
    const draft = createOnReceiveDraft({ barcode: '00312345678013', ndcDigits: '1234567801' });
    expect(draft.product_group).toBe('controlled_drug');
    expect(draft.ndc).toBe('12345-678-01');
    expect(draft.schedule).toBe('IV');
  });

  it('leaves a non-drug barcode as supplies with no NDC', () => {
    const draft = createOnReceiveDraft({ barcode: '0987654321098' });
    expect(draft.product_group).toBe('not_medication');
    expect(draft.ndc).toBe('');
    expect(draft.decodedNdcDigits).toBe('');
  });
});

describe('receipt photo path', () => {
  const clinic = 'a0000000-0000-4000-8000-00000000000a';
  const objectId = '11111111-1111-4111-8111-111111111111';

  it('keeps the real content type and a clinic prefix', () => {
    expect(normalizeReceiptContentType('image/png')).toBe('image/png');
    expect(normalizeReceiptContentType('image/webp; charset=binary')).toBe('image/webp');
    expect(normalizeReceiptContentType('', 'shot.PNG')).toBe('image/png');
    expect(normalizeReceiptContentType('image/gif')).toBeNull();
    const png = receiptObjectPath(clinic, 'image/png', objectId);
    expect(png?.path).toBe(`${clinic}/receipts/${objectId}.png`);
    expect(png?.contentType).toBe('image/png');
    expect(isClinicReceiptPath(clinic, `${clinic}/receipts/${objectId}.jpg`)).toBe(true);
    expect(isClinicReceiptPath(clinic, `receipts/local/item/${objectId}.jpg`)).toBe(false);
    expect(isClinicReceiptPath(clinic, `other/receipts/${objectId}.jpg`)).toBe(false);
  });

  it('uploads before returning a path and returns none when the type or upload fails', async () => {
    const upload = vi.fn(async () => true);
    const stored = await storeReceiptPhoto(
      upload,
      'c1',
      { body: new Blob(['x']), contentType: 'image/jpeg', fileName: 'label.jpg' },
      objectId,
    );
    expect(upload).toHaveBeenCalledOnce();
    expect(stored).toEqual({ path: `c1/receipts/${objectId}.jpg`, contentType: 'image/jpeg' });

    const refused = await storeReceiptPhoto(
      upload,
      'c1',
      { body: new Blob(['x']), contentType: 'image/gif', fileName: 'no.gif' },
      objectId,
    );
    expect(refused).toEqual({ error: 'unsupported-type' });
    expect(upload).toHaveBeenCalledOnce();

    const failed = await storeReceiptPhoto(
      async () => false,
      'c1',
      { body: new Blob(['x']), contentType: 'image/png' },
      newReceiptObjectId(),
    );
    expect(failed).toEqual({ error: 'upload-failed' });
  });

  it('receive args include the scanned barcode and drop a fake photo path', () => {
    const ok = buildReceiveStockArgs({
      clinicId: 'c1',
      itemId: 'gaba',
      productGroup: 'controlled_drug',
      values: { quantity: '2', location_id: 'loc', lot: 'A', expires_on: '2027-12-31' },
      barcode: '1234567810',
      attachmentPath: `c1/receipts/${objectId}.jpg`,
      attachmentContentType: 'image/jpeg',
    });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.args.p_barcode).toBe('1234567810');
    expect(ok.args.p_attachment_path).toBe(`c1/receipts/${objectId}.jpg`);
    expect(ok.args.p_quantity).toBe(2);

    const fake = buildReceiveStockArgs({
      clinicId: 'c1',
      itemId: 'gloves',
      productGroup: 'not_medication',
      values: { quantity: '1', location_id: 'loc', lot: '', expires_on: '' },
      barcode: '0987654321098',
      attachmentPath: 'receipts/local/gloves/photo.png',
      attachmentContentType: 'image/jpeg',
    });
    expect(fake.ok).toBe(false);
  });
});
