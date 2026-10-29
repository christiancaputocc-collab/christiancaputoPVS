import { P } from '@pvs/shared';
import * as fs from 'fs';
import * as path from 'path';
import { pickerRow } from '../src/components/ItemPicker';

describe('PVS-028b mobile checks (B2 & B6)', () => {
  it('B2: pickerRow formats drug label with capitalized leading name and lowercased dosage form', () => {
    const row = pickerRow({
      item_id: 'gaba-1',
      item_name: 'gabapentin',
      manufacturer: 'Northfield Labs',
      product_group: 'non_controlled_drug',
      strength: '100mg',
      dosage_form: 'Capsules',
    });
    expect(row.label).toBe('Gabapentin 100mg capsules');
    expect(row.spoken).toBe('Gabapentin 100mg capsules · Northfield Labs');
  });

  it('B6: AppBar Account sheet exposes Report an issue and the Report an issue sheet with safe P4g fallback', () => {
    const shellSrc = fs.readFileSync(path.join(__dirname, '../src/components/Shell.tsx'), 'utf8');
    expect(shellSrc).toContain('label={P.reportIssue}');
    expect(shellSrc).toContain('title={P.reportIssueTitle}');
    expect(shellSrc).toContain('P.appReportHelp');
    expect(shellSrc).toContain('P.reportSendFailed');
    expect(P.appReportIncludes('Inventory', 'Test Clinic — Main', 'Staff member')).toContain(
      'Inventory',
    );
  });
});
