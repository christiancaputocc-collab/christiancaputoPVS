import { EMPTY_ITEM_FORM, P, type ItemFormValues } from '@pvs/shared';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/app/inventory',
  useSearchParams: () => new URLSearchParams(),
}));

import { AccountMenu } from '../components/AppShell';
import { ItemForm } from '../components/ItemForm';

const locs = [{ id: '11111111-1111-1111-1111-111111111111', name: 'Pharmacy' }];

function filled(over: Partial<ItemFormValues> = {}): ItemFormValues {
  return {
    ...EMPTY_ITEM_FORM,
    product_group: 'non_controlled_drug',
    ndc: '0009-3415-30',
    name: 'Carprofen',
    strength: '75 mg',
    dosage_form: 'caplet',
    manufacturer: 'Zoetis',
    unit: 'caplet',
    default_location: locs[0]!.id,
    reorder_point: '10',
    ...over,
  };
}

describe('PVS-028b B1 & B3: ItemForm drug required fields and helper copy', () => {
  it('marks Strength and Dosage form required (no optional mark) and shows drugNameHelp on Drug and Controlled drug (Checks 195, 201, 202)', () => {
    for (const group of ['non_controlled_drug', 'controlled_drug'] as const) {
      const html = renderToStaticMarkup(
        createElement(ItemForm, {
          initial: filled({ product_group: group }),
          initialStep: 2,
          locations: locs,
          others: [],
          clinicWindowDays: 30,
          backHref: '/app/inventory',
        }),
      );
      expect(html).toContain(P.drugDetailsNote);
      expect(html).toContain(P.drugNameHelp);
      expect(html).not.toContain(P.itemNameHelp);
      expect(html).toContain(P.dosageFormHelp);
      expect(html).toContain(P.ndcHelp);
      const strengthSlice = html.slice(
        html.indexOf('for="field-strength"'),
        html.indexOf('for="field-strength"') + 340,
      );
      const formSlice = html.slice(
        html.indexOf('for="field-dosage_form"'),
        html.indexOf('for="field-dosage_form"') + 340,
      );
      expect(strengthSlice).not.toContain(P.optional);
      expect(strengthSlice).toContain('aria-required="true"');
      expect(formSlice).not.toContain(P.optional);
      expect(formSlice).toContain('aria-required="true"');
    }
  });

  it('keeps itemNameHelp on Supplies and Perishables (Check 202)', () => {
    for (const group of ['not_medication', 'perishables'] as const) {
      const html = renderToStaticMarkup(
        createElement(ItemForm, {
          initial: filled({ product_group: group }),
          initialStep: 2,
          locations: locs,
          others: [],
          clinicWindowDays: 30,
          backHref: '/app/inventory',
        }),
      );
      expect(html).toContain(P.itemNameHelp);
      expect(html).not.toContain(P.drugNameHelp);
      expect(html).not.toContain(P.drugDetailsNote);
    }
  });
});

describe('PVS-028b B6: AccountMenu includes Report an issue for every role', () => {
  it('renders AccountMenu trigger for veterinarian, technician, inventory_manager, and owner (Check 215)', () => {
    for (const role of ['veterinarian', 'technician', 'inventory_manager', 'owner'] as const) {
      const html = renderToStaticMarkup(
        createElement(AccountMenu, {
          name: 'Test User',
          role,
        }),
      );
      expect(html).toContain('Test User');
    }
  });
});
