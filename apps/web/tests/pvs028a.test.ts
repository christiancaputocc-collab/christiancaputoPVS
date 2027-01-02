import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { EMPTY_ITEM_FORM, P, type ItemFormValues, type LocationRow } from '@pvs/shared';

vi.mock('next/navigation', () => ({
  usePathname: () => '/app/inventory',
  useRouter: () => ({ replace: () => {}, push: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/app/auth-actions', () => ({
  chooseClinic: async () => {},
  signOut: async () => {},
}));
vi.mock('@/app/app/(shell)/inventory/itemActions', () => ({
  saveItem: async () => ({}),
  deleteItem: async () => ({}),
}));
vi.mock('@/app/app/(shell)/locations/actions', () => ({
  addLocation: async () => ({}),
  renameLocation: async () => ({}),
  deleteLocation: async () => ({}),
  checkLocationDelete: async () => ({ error: true }),
}));

const { AppShell } = await import('../components/AppShell');
const { ItemForm } = await import('../components/ItemForm');
const { LocationsScreen } = await import('../components/LocationsScreen');
const { BarcodeList } = await import('../components/BarcodeList');
const { ProductGroupRadios } = await import('../components/ProductGroupRadios');
const { whatChanged } = await import('../components/History');

const clinic = { id: 'a', name: 'Test Clinic A' };
const shell = (role: string) =>
  renderToStaticMarkup(
    createElement(AppShell, {
      name: 'Test Person',
      role,
      clinic,
      clinics: [clinic],
      canSwitch: false,
      children: null,
    } as ComponentProps<typeof AppShell>),
  );
const nav = (html: string) => html.slice(html.indexOf('<nav'), html.indexOf('</nav>'));

describe('check 134: Locations in the sidebar', () => {
  it('is its own item right after Inventory for the Owner and the Inventory manager', () => {
    for (const role of ['owner', 'inventory_manager']) {
      const n = nav(shell(role));
      const labels = [...n.matchAll(/<a [^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);
      expect(labels).toEqual([
        P.nav.home,
        P.nav.inventory,
        P.nav.locations,
        P.nav.users,
        P.nav.settings,
      ]);
      expect(n).toContain('href="/app/locations"');
    }
  });
  it('is absent for every other role', () => {
    for (const role of ['veterinarian', 'technician_controlled', 'technician', 'staff_member']) {
      const n = nav(shell(role));
      expect(n).not.toContain(P.nav.locations);
      expect(n).not.toContain('/app/locations');
      expect(n).not.toContain(P.nav.home);
    }
  });
});

const locations = [
  { id: 'l1', name: 'Test Loc A Pharmacy' },
  { id: 'l2', name: 'Test Loc B Treatment' },
];
const itemForm = (props: Partial<ComponentProps<typeof ItemForm>> = {}) =>
  renderToStaticMarkup(
    createElement(ItemForm, {
      initial: EMPTY_ITEM_FORM,
      locations,
      others: [],
      clinicWindowDays: 30,
      backHref: '/app/inventory',
      ...props,
    }),
  );
const filled = (o: Partial<ItemFormValues>): ItemFormValues => ({ ...EMPTY_ITEM_FORM, ...o });

describe('Add item (checks 114, 116, 117, 121, 125, 126, 131; addendum 135 to 138, 159, 171)', () => {
  const step2 = (initial: ItemFormValues, more: Partial<ComponentProps<typeof ItemForm>> = {}) =>
    itemForm({ initial, initialStep: 2, ...more });
  it('opens on step 1: the four groups, nothing chosen, Continue, no fields (A2)', () => {
    const html = itemForm();
    expect(html).toContain(`aria-describedby="pv-step-line">${P.addItem}</h1>`);
    expect(html).toContain(P.stepOf(1, 2));
    expect(html).toContain(P.chooseGroupHelp);
    expect(html).not.toContain('aria-checked="true"');
    for (const t of Object.values(P.productGroups)) expect(html).toContain(`>${t}</span>`);
    expect(html).toContain(P.productGroupHint.supplies);
    expect(html).toContain(P.productGroupHint.controlled_drug);
    expect(html).toContain('<input type="hidden" name="product_group" value=""/>');
    expect(html).toContain(`>${P.continue}</button>`);
    // No fields and no form yet; the error summary, Reason and Delete cards are not on Add.
    expect(html).not.toContain('<form');
    expect(html).not.toContain('name="name"');
    expect(html).not.toContain('error-summary');
    expect(html).not.toContain(P.reasonTitle);
    expect(html).not.toContain(P.deleteItemOk);
  });
  it('step 2 shows the group row with Change group, the note and Add item', () => {
    const html = step2(filled({ product_group: 'controlled_drug' }));
    expect(html).toContain(P.stepOf(2, 2));
    expect(html).toContain(P.stepGroupLine(P.productGroups.controlled_drug));
    expect(html).toContain(`>${P.changeGroup}</button>`);
    expect(html).toContain(P.addItemNote);
    expect(html).toContain(`>${P.addItem}</button>`);
  });
  it('has no Finished form field and no schedule fields until Controlled drug is chosen', () => {
    for (const g of ['not_medication', 'perishables', 'non_controlled_drug'] as const) {
      const html = step2(filled({ product_group: g }));
      expect(html).not.toMatch(/finished/i);
      expect(html).not.toContain('name="schedule"');
      expect(html).not.toContain('name="units_per_container"');
    }
  });
  it('Supplies and Perishables show no NDC, strength or dosage form fields (136, 171)', () => {
    for (const g of ['not_medication', 'perishables'] as const) {
      const html = step2(filled({ product_group: g }));
      expect(html).not.toContain('id="field-ndc"');
      expect(html).not.toContain('id="field-strength"');
      expect(html).not.toContain('id="field-dosage_form"');
    }
  });
  it('a Drug has one Item card with NDC first and required strength and dosage form (159, 171, 195)', () => {
    const html = step2(filled({ product_group: 'non_controlled_drug' }));
    expect(html).not.toContain('h-drug');
    expect(html).not.toContain(P.drugDetailsHelp);
    expect(html).toContain(P.drugDetailsNote);
    const at = (id: string) => html.indexOf(`for="field-${id}"`);
    expect(at('ndc')).toBeGreaterThan(-1);
    expect(at('ndc')).toBeLessThan(at('name'));
    expect(at('name')).toBeLessThan(at('strength'));
    expect(at('strength')).toBeLessThan(at('dosage_form'));
    expect(at('dosage_form')).toBeLessThan(at('manufacturer'));
    expect(at('manufacturer')).toBeLessThan(at('unit'));
    const ndc = html.slice(at('ndc'), at('ndc') + 120);
    expect(ndc).not.toContain(P.optional);
    expect(html.slice(at('strength'), at('strength') + 200)).not.toContain(P.optional);
    expect(html.slice(at('dosage_form'), at('dosage_form') + 200)).not.toContain(P.optional);
    expect(html.slice(at('manufacturer'), at('manufacturer') + 200)).not.toContain(P.optional);
  });
  it('marks the Manufacturer optional only for Supplies and Perishables', () => {
    const maker = (html: string) =>
      html.slice(
        html.indexOf('for="field-manufacturer"'),
        html.indexOf('for="field-manufacturer"') + 200,
      );
    expect(maker(step2(filled({ product_group: 'not_medication' })))).toContain(P.optional);
    expect(maker(step2(filled({ product_group: 'perishables' })))).toContain(P.optional);
    expect(maker(step2(filled({ product_group: 'controlled_drug' })))).not.toContain(P.optional);
  });
  it('shows schedule, units per container, strength and dosage form as required for Controlled drug', () => {
    const html = step2(filled({ product_group: 'controlled_drug' }));
    expect(html).toContain('name="schedule"');
    expect(html).toContain('name="units_per_container"');
    expect(html).toContain(P.drugDetailsControlledNote);
    const strength = html.slice(
      html.indexOf('for="field-strength"'),
      html.indexOf('for="field-strength"') + 200,
    );
    expect(strength).not.toContain(P.optional);
    expect(html).toContain(P.unitsPerContainerHelp);
  });
  it('the unit is a picker with the group list and Other unit last (186, 187)', () => {
    const html = step2(filled({ product_group: 'controlled_drug' }));
    const sel = html.slice(
      html.indexOf('id="field-unit"'),
      html.indexOf('</select>', html.indexOf('id="field-unit"')),
    );
    expect(
      sel.match(/<option value="[^"]*">[^<]*<\/option>/g)?.map((o) => o.replace(/<[^>]+>/g, '')),
    ).toEqual(['mg', 'mL', 'tablet', 'capsule', 'patch', P.unitOther]);
    expect(html).toContain(P.unitHelp);
    const other = step2(
      filled({ product_group: 'not_medication', unit: '__other__', custom_unit: 'bundle' }),
    );
    expect(other).toContain(`for="field-custom_unit">${P.customUnit}</label>`);
    expect(other).toContain('value="bundle"');
  });
  it('says Add a location first, with a link, when the clinic has none (114)', () => {
    const html = itemForm({ locations: [] });
    expect(html).toContain(P.addLocationFirstTitle);
    expect(html).toContain(P.addLocationFirstLine);
    expect(html).toContain(`href="/app/locations"`);
    expect(html).not.toContain('<form');
  });
  it('uses the clinic default window in its help line', () => {
    expect(step2(filled({ product_group: 'not_medication' }), { clinicWindowDays: 45 })).toContain(
      P.windowHelpItem(45),
    );
  });
  it('words the barcode help with the unit chosen so far', () => {
    expect(step2(filled({ product_group: 'not_medication', unit: 'box' }))).toContain(
      P.barcodesHelp('box'),
    );
    expect(P.barcodesHelp('')).toContain('one unit');
  });
});

describe('Edit item (checks 118, 119, 123, 127, 128)', () => {
  const controlled = filled({
    name: 'Test Butorphanol',
    manufacturer: 'Northfield Labs',
    unit: 'mL',
    product_group: 'controlled_drug',
    schedule: 'III',
    units_per_container: '10',
    default_location: 'l1',
    reorder_point: '5',
    barcodes: ['0611111111116'],
    strength: '10 mg/mL',
    dosage_form: 'injectable solution',
  });
  const edit = (initial: ItemFormValues, more: Partial<ComponentProps<typeof ItemForm>> = {}) =>
    itemForm({
      itemId: '9acd6a78-09e1-4273-b891-52a7962522d0',
      initial,
      savedLabel: 'Test Butorphanol 10 mg/mL injectable solution',
      backHref: '/app/inventory/9acd6a78-09e1-4273-b891-52a7962522d0',
      ...more,
    });
  it('has the Edit heading, the label in the Back link, and Save changes', () => {
    const html = edit(controlled, { hasRecords: true });
    expect(html).toContain(`<h1 tabindex="-1">${P.editItem}</h1>`);
    expect(html).toContain(P.backToItem('Test Butorphanol 10 mg/mL injectable solution'));
    expect(html).toContain(`>${P.saveChanges}</button>`);
    expect(html).toContain(P.auditNoteItem);
    expect(html).toContain('name="item_id"');
  });
  it('starts with no Reason card; it appears only after a controlled field changes (client rule)', () => {
    expect(edit(controlled)).not.toContain(P.reasonTitle);
  });
  it('offers Delete only for an item with no records (123)', () => {
    const used = edit(controlled, { hasRecords: true });
    expect(used).toContain(P.deleteItemNo);
    expect(used).not.toContain(`>${P.deleteItem}</button>`);
    const fresh = edit(filled({ ...controlled, product_group: 'not_medication' }), {
      hasRecords: false,
    });
    expect(fresh).toContain(P.deleteItemOk);
    expect(fresh).toContain(`>${P.deleteItem}</button>`);
  });
  it('shows the "no manufacturer yet" line instead of the help for an older drug item (127)', () => {
    const old = edit(filled({ ...controlled, manufacturer: '' }));
    expect(old).toContain(P.manufacturerMissing);
    expect(old).not.toContain(P.manufacturerHelp);
    const maker = old.slice(
      old.indexOf('for="field-manufacturer"'),
      old.indexOf('for="field-manufacturer"') + 200,
    );
    expect(maker).not.toContain(P.optional);
  });
  it('never shows that line for an older Supplies item, or one that has a maker', () => {
    expect(
      edit(filled({ ...controlled, product_group: 'not_medication', manufacturer: '' })),
    ).not.toContain(P.manufacturerMissing);
    expect(edit(controlled)).not.toContain(P.manufacturerMissing);
  });
});

describe('Edit item, addendum (checks 138, 139, 177; S20)', () => {
  const base = filled({
    name: 'Test Gabapentin',
    manufacturer: 'Acme',
    unit: 'capsule',
    product_group: 'non_controlled_drug',
    default_location: 'l1',
    reorder_point: '5',
    barcodes: [''],
  });
  const id = '9acd6a78-09e1-4273-b891-52a7962522d0';
  it('opens on the fields with the Product group card first, no step line (138)', () => {
    const html = itemForm({ itemId: id, initial: { ...base, ndc: '12345-678-01' } });
    expect(html).not.toContain(P.stepOf(1, 2));
    expect(html.indexOf('id="h-group"')).toBeLessThan(html.indexOf('id="h-item"'));
    expect(html).toContain('id="field-product_group"');
  });
  it('an older drug with no NDC shows ndcMissing in place of the help (177)', () => {
    const html = itemForm({ itemId: id, initial: base });
    expect(html).toContain(P.ndcMissing);
    expect(html).not.toContain(P.ndcHelp);
  });
  it('a pending switch makes the group read-only text with S20 (no radios)', () => {
    const html = itemForm({
      itemId: id,
      initial: { ...base, ndc: '12345-678-01' },
      pending: {
        id: 'p1',
        to_group: 'controlled_drug',
        date: 'Oct 26, 2026',
        scheduled_by_name: 'Test Inventory Manager',
        when: 'Oct 19, 2026',
        reason: 'x',
        exemption: false,
        matched_entry: null,
      },
    });
    expect(html).toContain(
      P.pendingSwitchEditNote(P.productGroups.controlled_drug, 'Oct 26, 2026'),
    );
    expect(html).not.toContain('id="field-product_group"');
  });
});

describe('BarcodeList (check 120)', () => {
  const html = (values: string[], error?: string, errorRow: number | null = null) =>
    renderToStaticMarkup(
      createElement(BarcodeList, { name: 'barcode', values, onChange: () => {}, error, errorRow }),
    );
  it('starts with one labelled row and an Add barcode button', () => {
    const h = html(['']);
    expect(h).toContain(`>${P.barcodeLabel(1)}</label>`);
    expect(h).toContain(`aria-label="${P.removeBarcode(1)}"`);
    expect(h).toContain(P.addBarcode);
  });
  it('puts the server message on the row that was refused, linked from the summary id', () => {
    const msg = P.barcodeTaken('Test Butorphanol 10 mg/mL injectable solution', 'Northfield Labs');
    const h = html(['0612', '0698'], msg, 1);
    expect(h).toContain(msg);
    expect(h.match(/id="field-barcodes"/g)).toHaveLength(1);
    expect(h.indexOf('field-barcodes')).toBeGreaterThan(h.indexOf('bc-0'));
    expect(h).toContain('aria-invalid="true"');
  });
});

describe('ProductGroupRadios (check 116)', () => {
  it('is one tab stop with the first radio as the target when nothing is chosen', () => {
    const h = renderToStaticMarkup(
      createElement(ProductGroupRadios, { name: 'product_group', value: null, onChange: () => {} }),
    );
    expect(h.match(/tabindex="0"/g)).toHaveLength(1);
    expect(h.match(/tabindex="-1"/g)).toHaveLength(3);
    expect(h).toContain('id="field-product_group"');
  });
  it('checks the chosen one and makes it the tab stop', () => {
    const h = renderToStaticMarkup(
      createElement(ProductGroupRadios, {
        name: 'product_group',
        value: 'perishables',
        onChange: () => {},
      }),
    );
    expect(h.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(h).toContain('value="perishables"');
  });
});

describe('Locations screen (checks 110 to 113)', () => {
  const rows: LocationRow[] = [
    { id: 'l1', clinic_id: 'a', name: 'Test Loc A Pharmacy', lots_on_hand: 4, default_items: 5 },
    { id: 'l2', clinic_id: 'a', name: 'Test Loc D Old Kennel', lots_on_hand: 0, default_items: 0 },
    { id: 'l3', clinic_id: 'a', name: 'Test Loc B Treatment', lots_on_hand: 1, default_items: 1 },
  ];
  const html = renderToStaticMarkup(createElement(LocationsScreen, { locations: rows }));
  it('lists each location with lots and default counts, None for zero, and named actions', () => {
    expect(html).toContain(`<h1 tabindex="-1">${P.locationsTitle}</h1>`);
    expect(html).toContain(P.locationsHelp);
    expect(html).toContain('4 lots');
    expect(html).toContain('1 lot<');
    expect(html).toContain('5 items');
    expect(html).toContain(`>${P.none}</td>`);
    expect(html).toContain(`aria-label="${P.actionFor(P.rename, 'Test Loc A Pharmacy')}"`);
    expect(html).toContain(`aria-label="${P.actionFor(P.delete, 'Test Loc D Old Kennel')}"`);
    expect(html).toContain(`>${P.addLocation}</button>`);
  });
  it('shows the zero state, with the one Add location button, when there are none', () => {
    const zero = renderToStaticMarkup(createElement(LocationsScreen, { locations: [] }));
    expect(zero).toContain(P.noLocationsTitle);
    expect(zero).toContain(P.noLocationsLine);
    expect(zero.match(new RegExp(`>${P.addLocation}</button>`, 'g'))).toHaveLength(1);
    expect(zero).not.toContain('<table');
  });
});

describe('Settings history lines (checks 111, 112, 133)', () => {
  const line = (action: string, over = {}) => ({
    id: 1,
    category: 'settings',
    action,
    actor_name: 'Test IM',
    recorded_at: '2026-10-18T12:00:00Z',
    target_name: null,
    field: 'location',
    old_value: null,
    new_value: null,
    reason: null,
    ...over,
  });
  it('words location lines and the item delete line (H1 to H4)', () => {
    expect(whatChanged(line('location_added'))).toBe('Location added');
    expect(whatChanged(line('location_renamed'))).toBe('Location renamed');
    expect(whatChanged(line('location_deleted'))).toBe('Location deleted');
    expect(
      whatChanged(
        line('item_deleted', {
          target_name: 'Butorphanol 10 mg/mL injectable solution',
          field: 'item',
        }),
      ),
    ).toBe('Item deleted · Butorphanol 10 mg/mL injectable solution');
  });
});

describe('QA-028a fixes (D3, D7, D8)', () => {
  it('D3: Add item preselects the only location', () => {
    const one = [{ id: 'only', name: 'Only shelf' }];
    expect(
      itemForm({
        locations: one,
        initial: filled({ product_group: 'perishables' }),
        initialStep: 2,
      }),
    ).toMatch(/<option value="only" selected="">Only shelf<\/option>/);
  });
  it('D3: with two or more nothing is preselected', () => {
    expect(
      itemForm({ initial: filled({ product_group: 'perishables' }), initialStep: 2 }),
    ).not.toMatch(/<option value="[^"]+" selected="">/);
  });
  it('D7: the narrow-width cards name the location on Rename and Delete too', () => {
    const one: LocationRow[] = [
      {
        id: 'l1',
        clinic_id: 'a',
        name: 'Main fridge',
        lots_on_hand: 0,
        default_items: 0,
      } as LocationRow,
    ];
    const html = renderToStaticMarkup(createElement(LocationsScreen, { locations: one }));
    const rename = `aria-label="${P.actionFor(P.rename, 'Main fridge')}"`;
    const del = `aria-label="${P.actionFor(P.delete, 'Main fridge')}"`;
    // once in the table, once in the card
    expect(html.split(rename)).toHaveLength(3);
    expect(html.split(del)).toHaveLength(3);
  });
  it('D8: the Edit item back link can wrap', () => {
    const html = itemForm({ itemId: 'i1', savedLabel: 'A very long item name '.repeat(4) });
    expect(html).toMatch(/class="btn btn-tertiary pv-back"/);
  });
});
