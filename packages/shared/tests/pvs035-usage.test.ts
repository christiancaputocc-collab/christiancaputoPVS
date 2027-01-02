import { describe, expect, it } from 'vitest';
import {
  CSV_BOM,
  csvAmount,
  csvDocument,
  csvEscape,
  customRangeTooLong,
  inclusiveDays,
  landingPath,
  P,
  screensFor,
  topEntriesFilename,
  topSummaryFilename,
  usageEntriesFilename,
  usageGrouping,
  usagePresetRange,
  usageSummaryFilename,
} from '../src';

describe('PVS-035 ranges and grouping', () => {
  it('builds inclusive 30-day, 90-day, and 12-month presets ending today', () => {
    expect(usagePresetRange('30d', '2027-01-01')).toEqual({ from: '2026-12-03', to: '2027-01-01' });
    expect(inclusiveDays('2026-12-03', '2027-01-01')).toBe(30);
    expect(usagePresetRange('90d', '2027-01-01')).toEqual({ from: '2026-10-04', to: '2027-01-01' });
    expect(inclusiveDays('2026-10-04', '2027-01-01')).toBe(90);
    expect(usagePresetRange('12m', '2027-01-01')).toEqual({ from: '2026-01-02', to: '2027-01-01' });
    expect(usagePresetRange('12m', '2028-02-29')).toEqual({ from: '2027-03-01', to: '2028-02-29' });
  });

  it('groups by day through 31 days, week through 6 months, then month', () => {
    expect(usageGrouping('2026-12-02', '2027-01-01')).toBe('day');
    expect(inclusiveDays('2026-12-02', '2027-01-01')).toBe(31);
    expect(usageGrouping('2026-12-01', '2027-01-01')).toBe('week');
    expect(usageGrouping('2026-07-02', '2027-01-01')).toBe('week');
    expect(usageGrouping('2026-07-01', '2027-01-01')).toBe('month');
  });

  it('caps a custom range at 24 months', () => {
    expect(customRangeTooLong('2025-01-01', '2027-01-01')).toBe(false);
    expect(customRangeTooLong('2024-12-31', '2027-01-01')).toBe(true);
  });
});

describe('PVS-035 landing and copy', () => {
  it('sends IM and Owner to Home and every other role to Inventory', () => {
    expect(landingPath('owner')).toBe('/app');
    expect(landingPath('inventory_manager')).toBe('/app');
    for (const role of [
      'staff_member',
      'technician',
      'technician_controlled',
      'veterinarian',
    ] as const) {
      expect(landingPath(role)).toBe('/app/inventory');
      expect(screensFor(role)).toEqual(['inventory']);
    }
  });

  it('uses the approved 24-month range message', () => {
    expect(P.usageRangeTooLong).toBe('Choose a range of 24 months or less.');
  });
});

describe('PVS-035 CSV format', () => {
  it('escapes quotes, commas, and formula prefixes', () => {
    expect(csvEscape('plain')).toBe('plain');
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape('=1+1')).toBe("'=1+1");
    expect(csvEscape('+cmd')).toBe("'+cmd");
    expect(csvEscape('-2')).toBe("'-2");
    expect(csvEscape('@x')).toBe("'@x");
  });

  it('writes UTF-8 BOM, CRLF, and no trailing zeros in amounts', () => {
    const doc = csvDocument(['item', 'amount'], [['Gloves', csvAmount(12.5)]]);
    expect(doc.startsWith(CSV_BOM)).toBe(true);
    expect(doc).toContain('\r\n');
    expect(csvAmount(12)).toBe('12');
    expect(csvAmount(12.5)).toBe('12.5');
    expect(csvAmount(0.125)).toBe('0.125');
    expect(csvAmount(0)).toBe('0');
  });

  it('builds the planned filenames', () => {
    expect(usageSummaryFilename('Exam Gloves M', 'abc', '2026-12-03', '2027-01-01')).toBe(
      'pvs-usage-summary-exam-gloves-m-abc_2026-12-03_to_2027-01-01.csv',
    );
    expect(usageEntriesFilename('Exam Gloves M', 'abc', '2026-12-03', '2027-01-01')).toBe(
      'pvs-usage-entries-exam-gloves-m-abc_2026-12-03_to_2027-01-01.csv',
    );
    expect(topSummaryFilename('mL', '2026-12-03', '2027-01-01')).toBe(
      'pvs-top-dispensed-summary-ml_2026-12-03_to_2027-01-01.csv',
    );
    expect(topEntriesFilename('tablet', '2026-12-03', '2027-01-01')).toBe(
      'pvs-top-dispensed-entries-tablet_2026-12-03_to_2027-01-01.csv',
    );
  });
});
