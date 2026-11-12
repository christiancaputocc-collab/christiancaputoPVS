import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const scan = readFileSync(join(__dirname, '../components/ScanOrType.tsx'), 'utf8');
const actions = readFileSync(
  join(__dirname, '../app/app/(shell)/inventory/scanActions.ts'),
  'utf8',
);

describe('desktop scan-or-type uses the shared flow', () => {
  it('does not replace the screen on receiveState.ok, and reset clears the success step', () => {
    expect(scan).toContain('scanFlowReducer');
    expect(scan).not.toMatch(/if \(receiveState\.ok\) return/);
    expect(scan).toContain("type: 'reset'");
    expect(scan).toContain("type: 'saved'");
  });

  it('does not hide a link error by navigating in the link button click', () => {
    expect(scan).toContain('shouldAdvanceAfterLink');
    expect(scan).not.toMatch(/onClick=\{[\s\S]{0,120}startReceive/);
    expect(actions).toContain('linkBarcodeRefusal');
  });

  it('create-as-drug collects NDC, strength, and dosage form', () => {
    expect(scan).toContain('P.ndc');
    expect(scan).toContain('P.strength');
    expect(scan).toContain('P.dosageForm');
    expect(scan).toContain('scanItemFromCreate');
    expect(scan).toContain('NdcFormatPicker');
  });

  it('uploads the receipt file instead of storing a fake path or a hardcoded jpeg type', () => {
    expect(scan).not.toContain('receipts/local');
    expect(scan).not.toContain('attachment_path');
    expect(scan).not.toContain('value="image/jpeg"');
    expect(scan).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(scan).toContain('name="receipt_photo"');
    expect(actions).toContain('storeReceiptPhoto');
    expect(actions).toContain('RECEIPT_BUCKET');
    expect(actions).not.toContain("s(f, 'attachment_path')");
  });
});
