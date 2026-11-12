import { P } from '@pvs/shared';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Check 260 / 246 (desktop half): Upload photo + desktop help, and the upload is never read.
const src = readFileSync(join(__dirname, '../components/ScanOrType.tsx'), 'utf8');

describe('PVS-028d addendum §3: desktop Add to inventory label photo', () => {
  it('uses the desktop copy keys only', () => {
    expect(src).toContain('P.labelPhotoAddDesktop');
    expect(src).toContain('P.labelPhotoHelpDesktop');
    expect(src).not.toMatch(/P\.labelPhoto(Add|Help)Phone/);
    expect(P.labelPhotoAddDesktop).toBe('Upload photo');
    expect(P.labelPhotoHelpDesktop).toBe('Optional. Saved with this receipt.');
  });

  it('does not OCR the upload or fill lot/expiration from it', () => {
    expect(src).not.toMatch(/parseLotAndExpirationFromLabelText|applyLabelRead|readLabelPhoto/);
    expect(src).not.toMatch(/comes later|scan later/i);
  });
});

describe('Wording fix 2026-11-12 (checks 261–262): phone-only keys', () => {
  it('desktop never shows the photo-filled help or the label camera line', () => {
    expect(src).not.toContain('labelPhotoFilledHelp');
    expect(src).not.toContain('labelPhotoCameraPermission');
  });
});
