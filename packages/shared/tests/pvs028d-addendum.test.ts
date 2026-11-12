import { describe, expect, it } from 'vitest';
import {
  INITIAL_LIVE_SCAN,
  LIVE_SCAN_WINDOW_MS,
  P,
  applyLabelRead,
  isIsoDate,
  nextLiveScan,
  parseLabelDate,
  parseLotAndExpirationFromLabelText,
  validateReceiveForm,
} from '../src';

describe('PVS-028d addendum copy (phone vs desktop label photo)', () => {
  it('phone keys match the addendum table', () => {
    expect(P.labelPhoto).toBe('Label photo');
    expect(P.labelPhotoAddPhone).toBe('Take photo');
    expect(P.labelPhotoHelpPhone).toBe(
      "Take a photo of the label so lot and expiration are visible. We'll fill what we can; check it matches the bottle.",
    );
    expect(P.labelPhotoRemove).toBe('Remove photo');
  });

  it('desktop keys match the addendum table (Check 260)', () => {
    expect(P.labelPhotoAddDesktop).toBe('Upload photo');
    expect(P.labelPhotoHelpDesktop).toBe('Optional. Saved with this receipt.');
  });

  it('no scan-later wording and no shared old keys remain', () => {
    const all = JSON.stringify(Object.values(P).filter((v) => typeof v === 'string')).toLowerCase();
    expect(all).not.toContain('comes later');
    expect(all).not.toContain('scan later');
    expect(Object.values(P)).not.toContain('Add photo');
    expect('labelPhotoHelp' in P).toBe(false);
    expect('labelPhotoAdd' in P).toBe(false);
  });
});

describe('Wording fix 2026-11-12 (checks 261–262)', () => {
  it('label photo camera-off line and photo-filled help match the spec exactly', () => {
    expect(P.labelPhotoCameraPermission).toBe(
      'Camera access is off. You can still type the label details.',
    );
    expect(P.labelPhotoFilledHelp).toBe('Filled from the photo. Check it against the label.');
  });
  it('scan screen line is unchanged and differs from the label line', () => {
    expect(P.scanCameraPermission).toBe(
      'Camera access is off. Type a name or enter a barcode instead.',
    );
    expect(P.labelPhotoCameraPermission).not.toBe(P.scanCameraPermission);
    expect(P.labelPhotoFilledHelp).not.toBe(P.receiveLotPrefillHelp);
  });
});

describe('parseLabelDate', () => {
  it.each([
    ['12/31/2027', '2027-12-31'],
    ['2027-12-31', '2027-12-31'],
    ['20271231', '2027-12-31'],
    ['12-31-27', '2027-12-31'],
    ['12/2027', '2027-12-31'],
    ['2028-02', '2028-02-29'],
    ['06/27', '2027-06-30'],
    ['DEC 2027', '2027-12-31'],
    ['Dec-27', '2027-12-31'],
    ['31 DEC 2027', '2027-12-31'],
    ['15-JAN-2028', '2028-01-15'],
    ['2027 NOV', '2027-11-30'],
  ])('%s → %s', (raw, iso) => {
    expect(parseLabelDate(raw)).toBe(iso);
  });

  it('rejects impossible dates', () => {
    expect(parseLabelDate('02/30/2027')).toBeUndefined();
    expect(parseLabelDate('13/2027')).toBeUndefined();
    expect(parseLabelDate('hello')).toBeUndefined();
  });
});

describe('parseLotAndExpirationFromLabelText (INV-4b phone path)', () => {
  it('reads LOT and EXP on separate recognizer lines', () => {
    expect(
      parseLotAndExpirationFromLabelText([
        'Gabapentin Capsules USP',
        '100 mg',
        'NDC 12345-678-10',
        'LOT: A12B345',
        'EXP: 12/31/2027',
      ]),
    ).toEqual({ lot: 'A12B345', expiresOn: '2027-12-31' });
  });

  it('reads "Lot #" and "EXP DATE" with ISO date', () => {
    expect(parseLotAndExpirationFromLabelText('Lot # 7731-02  EXP DATE 2028-03-15')).toEqual({
      lot: '7731-02',
      expiresOn: '2028-03-15',
    });
  });

  it('reads compact YYYYMMDD and month-year forms', () => {
    expect(parseLotAndExpirationFromLabelText('LOT X9Y8 EXP 20280131').expiresOn).toBe(
      '2028-01-31',
    );
    expect(parseLotAndExpirationFromLabelText('Batch: B44120\nExpiry: 06/2027')).toEqual({
      lot: 'B44120',
      expiresOn: '2027-06-30',
    });
    expect(parseLotAndExpirationFromLabelText('Use by DEC 2027').expiresOn).toBe('2027-12-31');
  });

  it('keyword and value can be split across lines', () => {
    expect(parseLotAndExpirationFromLabelText(['LOT', 'K2201A', 'EXP', '11/30/2027'])).toEqual({
      lot: 'K2201A',
      expiresOn: '2027-11-30',
    });
  });

  it('reads printed GS1 human-readable (10)/(17)', () => {
    expect(
      parseLotAndExpirationFromLabelText('(01)00312345678104 (17)271231 (10)LOT-DEMO (21)XYZ'),
    ).toEqual({ lot: 'LOT-DEMO', expiresOn: '2027-12-31' });
  });

  it('ignores manufacture dates and NDCs without an expiration keyword', () => {
    expect(parseLotAndExpirationFromLabelText('MFG 01/15/2025 NDC 12345-678-10')).toEqual({});
  });

  it('returns nothing for unreadable text (staff type instead)', () => {
    expect(parseLotAndExpirationFromLabelText([])).toEqual({});
    expect(parseLotAndExpirationFromLabelText('blurry ### ~~')).toEqual({});
  });
});

describe('applyLabelRead', () => {
  const base = { quantity: '1', location_id: 'l', lot: '', expires_on: '' };
  it('fills empty fields for confirm or edit', () => {
    expect(applyLabelRead(base, { lot: 'A1', expiresOn: '2027-12-31' })).toEqual({
      ...base,
      lot: 'A1',
      expires_on: '2027-12-31',
    });
  });
  it('keeps GS1 or typed values already on the form', () => {
    const form = { ...base, lot: 'LOT-DEMO', expires_on: '2027-12-31' };
    expect(applyLabelRead(form, { lot: 'OTHER', expiresOn: '2029-01-01' })).toEqual(form);
  });
});

describe('validateReceiveForm with photo-filled expiration (Check 259)', () => {
  const v = { quantity: '2', location_id: 'loc', lot: '', expires_on: '' };
  it('expiration still required for drugs', () => {
    expect(validateReceiveForm(v, 'controlled_drug').expires_on).toBe(P.enterExpiration);
  });
  it('a filled, valid expiration passes; an edited invalid one does not', () => {
    expect(validateReceiveForm({ ...v, expires_on: '2027-12-31' }, 'non_controlled_drug')).toEqual(
      {},
    );
    expect(
      validateReceiveForm({ ...v, expires_on: '2027-02-30' }, 'non_controlled_drug').expires_on,
    ).toBe(P.enterExpiration);
    expect(isIsoDate('2027-12-31')).toBe(true);
    expect(isIsoDate('12/31/2027')).toBe(false);
  });
});

describe('nextLiveScan (live viewfinder, no shutter)', () => {
  it('accepts a value once read twice in a row', () => {
    const a = nextLiveScan(INITIAL_LIVE_SCAN, '0611111111116', 1000);
    expect(a.accept).toBeNull();
    const b = nextLiveScan(a.state, '0611111111116', 1100);
    expect(b.accept).toBe('0611111111116');
    expect(b.state).toEqual(INITIAL_LIVE_SCAN);
  });
  it('ignores empty or partial reads', () => {
    expect(nextLiveScan(INITIAL_LIVE_SCAN, '', 0).accept).toBeNull();
    expect(nextLiveScan(INITIAL_LIVE_SCAN, '0611', 0).state).toEqual(INITIAL_LIVE_SCAN);
  });
  it('a different value or a stale read starts over', () => {
    const a = nextLiveScan(INITIAL_LIVE_SCAN, '0611111111116', 0);
    expect(nextLiveScan(a.state, '0633333333333', 100).accept).toBeNull();
    expect(nextLiveScan(a.state, '0611111111116', LIVE_SCAN_WINDOW_MS + 1).accept).toBeNull();
  });
  it('GS1 symbol accepted whole (Check 257 feeds decodeScanSymbol)', () => {
    const sym = '(01)00312345678104(17)271231(10)LOT-DEMO(21)SERIAL-IGNORE';
    const a = nextLiveScan(INITIAL_LIVE_SCAN, sym, 0);
    expect(nextLiveScan(a.state, sym, 50).accept).toBe(sym);
  });
});
