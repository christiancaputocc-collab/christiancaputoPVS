import { describe, expect, it } from 'vitest';
import {
  extractItemHistory,
  FEDERAL_EXEMPT_NDC_ROWS,
  FEDERAL_EXEMPT_NDCS,
  FEDERAL_LIST_NDCS,
  FEDERAL_LIST_ROWS,
  findNdcCatalogByDigits,
  matchControlledForGate,
  NDC_CATALOG,
  searchNdcCatalog,
} from '../src';

declare function require(id: string): {
  readFileSync(p: string, enc: string): string;
  resolve(...paths: string[]): string;
  join(...paths: string[]): string;
};

const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(import.meta.url.replace(/^file:\/\//, ''), '../../../..');
const MIGRATIONS_DIR = path.join(REPO_ROOT, 'supabase/migrations');

function readMigration(filename: string): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8');
}

function parseSqlFederalListRows(sql028a: string) {
  const match = sql028a.match(
    /insert into public\.federal_list_rows[\s\S]*?values\s*([\s\S]*?);\s*\n\s*create function private\.ndc_digits/,
  );
  if (!match) {
    throw new Error('Could not find insert into public.federal_list_rows in 028a migration');
  }
  const block = match[1]!;
  const rowRegex =
    /\('([^']+)',\s*'([^']+)',\s*'([^']+)',\s*(null|'[^']+'),\s*(true|false),\s*'([^']+)',\s*(true|false),\s*(true|false),\s*'\{([^}]*)\}'\)/g;
  const rows: {
    id: string;
    substance: string;
    display_name: string;
    schedule: string | null;
    list_one: boolean;
    exemption: string;
    unsure: boolean;
    inferred: boolean;
    terms: string[];
  }[] = [];

  let m: RegExpExecArray | null;
  while ((m = rowRegex.exec(block)) !== null) {
    rows.push({
      id: m[1]!,
      substance: m[2]!,
      display_name: m[3]!,
      schedule: m[4] === 'null' ? null : m[4]!.slice(1, -1),
      list_one: m[5] === 'true',
      exemption: m[6]!,
      unsure: m[7] === 'true',
      inferred: m[8] === 'true',
      terms: m[9]!
        .split(',')
        .map((t) => t.trim().replace(/^"|"$/g, ''))
        .filter(Boolean),
    });
  }
  return rows;
}

function parseSqlNdcCatalog(sqlText: string) {
  const insertMatches = [
    ...sqlText.matchAll(
      /insert into public\.ndc_catalog\s*\([^)]+\)\s*values\s*([\s\S]*?)\s*on conflict/gi,
    ),
  ];
  const entries: {
    ndc: string;
    ndc_digits: string;
    name: string;
    strength: string;
    dosage_form: string;
    manufacturer: string;
    unit: string;
    units_per_container: number | null;
    schedule: string | null;
    source: string;
  }[] = [];

  const rowRegex =
    /\(\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*(null|\d+)\s*,\s*(null|'[^']+')\s*,\s*'([^']+)'\s*\)/g;

  for (const match of insertMatches) {
    const block = match[1]!;
    let m: RegExpExecArray | null;
    while ((m = rowRegex.exec(block)) !== null) {
      entries.push({
        ndc: m[1]!,
        ndc_digits: m[2]!,
        name: m[3]!,
        strength: m[4]!,
        dosage_form: m[5]!,
        manufacturer: m[6]!,
        unit: m[7]!,
        units_per_container: m[8] === 'null' ? null : Number(m[8]),
        schedule: m[9] === 'null' ? null : m[9]!.slice(1, -1),
        source: m[10]!,
      });
    }
  }
  return entries;
}

function parseSqlFederalListNdcs(sqlText: string) {
  const insertMatches = [
    ...sqlText.matchAll(
      /insert into public\.federal_list_ndcs\s*\(\s*ndc_digits\s*,\s*row_id\s*\)\s*values\s*([\s\S]*?);/gi,
    ),
  ];
  const map: Record<string, string> = {};
  const pairRegex = /\(\s*'(\d{10})'\s*,\s*'([^']+)'\s*\)/g;
  for (const match of insertMatches) {
    const block = match[1]!;
    let m: RegExpExecArray | null;
    while ((m = pairRegex.exec(block)) !== null) {
      map[m[1]!] = m[2]!;
    }
  }
  return map;
}

function parseSqlFederalExemptNdcs(sqlText: string) {
  const insertMatches = [
    ...sqlText.matchAll(
      /insert into public\.federal_exempt_ndcs\s*\(\s*ndc_digits\s*,\s*dea_list\s*,\s*list_date\s*,\s*row_id\s*\)\s*values\s*([\s\S]*?);/gi,
    ),
  ];
  const rows: {
    ndc_digits: string;
    dea_list: string;
    list_date: string | null;
    row_id: string | null;
  }[] = [];
  const tupleRegex =
    /\(\s*'(\d{10})'\s*,\s*'([^']+)'\s*,\s*(null|'[^']+')\s*,\s*(null|'[^']+')\s*\)/g;
  for (const match of insertMatches) {
    const block = match[1]!;
    let m: RegExpExecArray | null;
    while ((m = tupleRegex.exec(block)) !== null) {
      rows.push({
        ndc_digits: m[1]!,
        dea_list: m[2]!,
        list_date: m[3] === 'null' ? null : m[3]!.slice(1, -1),
        row_id: m[4] === 'null' ? null : m[4]!.slice(1, -1),
      });
    }
  }
  return rows;
}

const BRAND_SYNONYMS_REMOVED_FROM_DEA_LIST = [
  'ketaset',
  'simbadol',
  'buprenex',
  'torbugesic',
  'torbutrol',
  'telazol',
  'alfaxan',
  'xanax',
  'valium',
  'versed',
  'ativan',
  'tranxene',
  'luminal',
  'equipoise',
  'winstrol',
  'revalor',
  'finaplix',
  'lyrica',
  'lomotil',
  'ultram',
  'proin',
] as const;

describe('PVS-028c C1–C3 shared logic & TS/SQL parity (Checks 219–226)', () => {
  it('Check 219 & 226: FEDERAL_LIST_ROWS in TypeScript matches public.federal_list_rows in SQL 1-for-1 across all 72 rows with zero brand synonyms', () => {
    const sql028a = readMigration('20261019170000_pvs028a_addendum.sql');
    const sqlRows = parseSqlFederalListRows(sql028a);

    expect(sqlRows).toHaveLength(72);
    expect(FEDERAL_LIST_ROWS).toHaveLength(72);

    // Every single row in TS matches SQL 1-for-1
    expect(
      FEDERAL_LIST_ROWS.map((r) => ({
        id: r.id,
        substance: r.substance,
        display_name: r.display_name,
        schedule: r.schedule,
        list_one: r.list_one,
        exemption: r.exemption,
        unsure: r.unsure,
        inferred: r.inferred,
        terms: [...r.terms],
      })),
    ).toEqual(sqlRows);

    // No brand synonyms remain in FEDERAL_LIST_ROWS.terms
    const allTerms = new Set(FEDERAL_LIST_ROWS.flatMap((r) => r.terms.map((t) => t.toLowerCase())));
    for (const brand of BRAND_SYNONYMS_REMOVED_FROM_DEA_LIST) {
      expect(allTerms.has(brand)).toBe(false);
    }
  });

  it('Check 220 & 226: NDC_CATALOG (29 rows), FEDERAL_LIST_NDCS (13 rows), and FEDERAL_EXEMPT_NDCS (3 rows) match SQL migrations 1-for-1 and include the 7 veterinary/brand products', () => {
    const sql028a = readMigration('20261019170000_pvs028a_addendum.sql');
    const sql028b = readMigration('20261027130000_pvs028b_drug_fields_ndc_gate.sql');
    const sql028c = readMigration('20261028193000_pvs028c_candidate1_deepening.sql');
    const sqlSeed = fs.readFileSync(path.join(REPO_ROOT, 'supabase/seed.sql'), 'utf8');
    const allMigrations = [sql028a, sql028b, sql028c, sqlSeed].join('\n');

    const sqlCatalog = parseSqlNdcCatalog(allMigrations);
    expect(sqlCatalog).toHaveLength(29);
    expect(NDC_CATALOG).toHaveLength(29);

    expect(
      NDC_CATALOG.map((e) => ({
        ndc: e.ndc,
        ndc_digits: e.ndc_digits,
        name: e.name,
        strength: e.strength,
        dosage_form: e.dosage_form,
        manufacturer: e.manufacturer,
        unit: e.unit,
        units_per_container: e.units_per_container,
        schedule: e.schedule,
        source: e.source,
      })),
    ).toEqual(sqlCatalog);

    // Verify the 7 new veterinary/brand products are present and searchable
    const expectedBrands = [
      { ndc_digits: '1234567827', name: 'Ketaset', schedule: 'III' },
      { ndc_digits: '1234567828', name: 'Simbadol', schedule: 'III' },
      { ndc_digits: '1234567829', name: 'Torbugesic', schedule: 'IV' },
      { ndc_digits: '1234567830', name: 'Telazol', schedule: 'III' },
      { ndc_digits: '1234567831', name: 'Alfaxan', schedule: 'IV' },
      { ndc_digits: '1234567832', name: 'Valium', schedule: 'IV' },
      { ndc_digits: '1234567833', name: 'Proin', schedule: null },
    ] as const;

    for (const b of expectedBrands) {
      const found = findNdcCatalogByDigits(b.ndc_digits);
      expect(found?.name).toBe(b.name);
      expect(found?.schedule).toBe(b.schedule);
      const searchHits = searchNdcCatalog(b.name);
      expect(searchHits.some((h) => h.ndc_digits === b.ndc_digits)).toBe(true);
    }

    // Verify FEDERAL_LIST_NDCS parity (13 rows)
    const sqlFedNdcs = parseSqlFederalListNdcs(allMigrations);
    expect(Object.keys(sqlFedNdcs)).toHaveLength(13);
    expect(Object.keys(FEDERAL_LIST_NDCS)).toHaveLength(13);
    expect(FEDERAL_LIST_NDCS).toEqual(sqlFedNdcs);

    // Verify FEDERAL_EXEMPT_NDCS / FEDERAL_EXEMPT_NDC_ROWS parity (3 rows)
    const sqlExemptRows = parseSqlFederalExemptNdcs(allMigrations);
    expect(sqlExemptRows).toHaveLength(3);
    expect(FEDERAL_EXEMPT_NDC_ROWS).toEqual(sqlExemptRows);
    expect(Object.keys(FEDERAL_EXEMPT_NDCS)).toHaveLength(3);
  });

  it('Check 221 & 222: matchControlledForGate blocks scheduled brand names via ndc_catalog (source: ndc_catalog, by: name) and allows non-controlled brand Proin', () => {
    const scheduledBrands = [
      { name: 'Ketaset', schedule: 'III' },
      { name: 'Simbadol', schedule: 'III' },
      { name: 'Torbugesic', schedule: 'IV' },
      { name: 'Telazol', schedule: 'III' },
      { name: 'Alfaxan', schedule: 'IV' },
      { name: 'Valium', schedule: 'IV' },
    ] as const;

    for (const b of scheduledBrands) {
      const m = matchControlledForGate({
        name: b.name,
        ndc: '99999-999-99',
      });
      expect(m).not.toBeNull();
      expect(m?.source).toBe('ndc_catalog');
      expect(m?.by).toBe('name');
      expect(m?.entry).toBe(b.name);
      expect(m?.schedules).toBe(b.schedule);
      expect(m?.defaultSchedule).toBe(b.schedule);
    }

    // Historical name check also catches scheduled brand names from NDC_CATALOG
    const histMatch = matchControlledForGate({
      name: 'Sterile Water',
      ndc: '99999-999-99',
      pastNames: ['Ketaset'],
    });
    expect(histMatch).not.toBeNull();
    expect(histMatch?.source).toBe('ndc_catalog');
    expect(histMatch?.by).toBe('name');
    expect(histMatch?.entry).toBe('Ketaset');

    // Check 222: Proin (12345-678-33, schedule: null) is NOT blocked on non-controlled Drug
    expect(
      matchControlledForGate({
        name: 'Proin',
        ndc: '12345-678-33',
      }),
    ).toBeNull();
    expect(
      matchControlledForGate({
        name: 'Proin 50 mg chewable tablet',
        ndc: '99999-999-99',
      }),
    ).toBeNull();
  });

  it('Check 223: extractItemHistory extracts distinct historical names and NDCs and combines current values without duplicates', () => {
    const changes = [
      { field: 'item_added', old_value: null, new_value: 'Ketaset' },
      { field: 'item_name', old_value: 'Ketaset', new_value: 'Ketamine HCl' },
      { field: 'name', old_value: 'Ketamine HCl', new_value: '  Ketamine Solution  ' },
      { field: 'ndc', old_value: '12345-678-27', new_value: '12345-678-20' },
      { field: 'ndc', old_value: '12345-678-20', new_value: '   ' },
      { field: 'manufacturer', old_value: 'Zoetis', new_value: 'Acme' },
    ];

    const hist = extractItemHistory(changes, {
      name: 'Ketamine Solution',
      ndc: '99999-111-22',
    });

    expect(hist.pastNames).toEqual(['Ketaset', 'Ketamine HCl', 'Ketamine Solution']);
    expect(hist.pastNdcs).toEqual(['12345-678-27', '12345-678-20']);
    expect(hist.allNames).toEqual(['Ketaset', 'Ketamine HCl', 'Ketamine Solution']);
    expect(hist.allNdcs).toEqual(['12345-678-27', '12345-678-20', '99999-111-22']);
  });
});
