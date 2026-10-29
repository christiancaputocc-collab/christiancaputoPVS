import type { Schedule as DeaSchedule } from './roles';
import type { ItemChangeHistoryRow } from './switch';
export type { DeaSchedule };
import { itemLabel } from './itemLabel';

export interface NdcCatalogEntry {
  /** Formatted 10-digit package NDC with dashes (4-4-2, 5-3-2, or 5-4-1). */
  ndc: string;
  /** 10 digits with dashes stripped (`0-9` only). */
  ndc_digits: string;
  /** Alias for `ndc_digits` (10 digits with dashes stripped). */
  digits10: string;
  /** Drug name only (capitalized first letter), without strength or dosage form. */
  name: string;
  /** Strength as printed on the package, e.g. `'75 mg'`, `'10 mg/mL'`, `'100mg'`. */
  strength: string;
  /** Lowercase dosage form, e.g. `'chewable tablet'`, `'injectable solution'`, `'capsules'`. */
  dosage_form: string;
  /** Manufacturer / labeler name on the package. */
  manufacturer: string;
  /** Default unit when selected (matches `STANDARD_UNITS` or custom unit). */
  unit: string;
  /** Default container count when known (required when `schedule` is non-null). */
  units_per_container: number | null;
  /** DEA schedule (`'II'`–`'V'`) when federally controlled; `null` for non-controlled drugs. */
  schedule: DeaSchedule | null;
  /** Source catalog tag (`'fda_ndc' | 'dailymed_spl' | 'test_seed'`). */
  source: 'fda_ndc' | 'dailymed_spl' | 'test_seed';
}

export const NDC_CATALOG: readonly NdcCatalogEntry[] = [
  {
    ndc: '12345-678-01',
    ndc_digits: '1234567801',
    digits10: '1234567801',
    name: 'Butorphanol',
    strength: '10 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Northfield Labs',
    unit: 'mL',
    units_per_container: 10,
    schedule: 'IV',
    source: 'test_seed',
  },
  {
    ndc: '12345-678-02',
    ndc_digits: '1234567802',
    digits10: '1234567802',
    name: 'Carprofen',
    strength: '75 mg',
    dosage_form: 'chewable tablet',
    manufacturer: 'Northfield Labs',
    unit: 'tablet',
    units_per_container: 60,
    schedule: null,
    source: 'test_seed',
  },
  {
    ndc: '12345-678-03',
    ndc_digits: '1234567803',
    digits10: '1234567803',
    name: 'Hydromorphone',
    strength: '2 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Northfield Labs',
    unit: 'mL',
    units_per_container: 1,
    schedule: 'II',
    source: 'test_seed',
  },
  {
    ndc: '12345-678-04',
    ndc_digits: '1234567804',
    digits10: '1234567804',
    name: 'Maropitant',
    strength: '16 mg',
    dosage_form: 'tablet',
    manufacturer: 'Northfield Labs',
    unit: 'tablet',
    units_per_container: 4,
    schedule: null,
    source: 'test_seed',
  },
  {
    ndc: '12345-678-05',
    ndc_digits: '1234567805',
    digits10: '1234567805',
    name: 'Pentobarbital',
    strength: '390 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Calder Animal Health',
    unit: 'mL',
    units_per_container: 250,
    schedule: 'II',
    source: 'test_seed',
  },
  {
    ndc: '12345-678-06',
    ndc_digits: '1234567806',
    digits10: '1234567806',
    name: 'Meloxicam',
    strength: '1.5 mg/mL',
    dosage_form: 'oral suspension',
    manufacturer: 'Calder Animal Health',
    unit: 'mL',
    units_per_container: 32,
    schedule: null,
    source: 'test_seed',
  },
  {
    ndc: '12345-678-10',
    ndc_digits: '1234567810',
    digits10: '1234567810',
    name: 'Gabapentin',
    strength: '100mg',
    dosage_form: 'capsules',
    manufacturer: 'Northfield Labs',
    unit: 'capsule',
    units_per_container: 100,
    schedule: null,
    source: 'test_seed',
  },
  {
    ndc: '12345-678-11',
    ndc_digits: '1234567811',
    digits10: '1234567811',
    name: 'Trenbolone Cattle Implant',
    strength: '200 mg',
    dosage_form: 'implant',
    manufacturer: 'Northfield Labs',
    unit: 'mg',
    units_per_container: 10,
    schedule: null,
    source: 'test_seed',
  },
  {
    ndc: '12345-678-12',
    ndc_digits: '1234567812',
    digits10: '1234567812',
    name: 'Stanozolol',
    strength: '50 mg/mL',
    dosage_form: 'injectable suspension',
    manufacturer: 'Northfield Labs',
    unit: 'mL',
    units_per_container: 10,
    schedule: 'III',
    source: 'test_seed',
  },
  {
    ndc: '12345-678-13',
    ndc_digits: '1234567813',
    digits10: '1234567813',
    name: 'Butorphanol tartrate',
    strength: '10 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Northfield Labs',
    unit: 'mL',
    units_per_container: 10,
    schedule: 'IV',
    source: 'test_seed',
  },
  {
    ndc: '12345-678-14',
    ndc_digits: '1234567814',
    digits10: '1234567814',
    name: 'Cattle Implant B',
    strength: '200 mg',
    dosage_form: 'implant',
    manufacturer: 'Northfield Labs',
    unit: 'mg',
    units_per_container: 10,
    schedule: null,
    source: 'test_seed',
  },
  {
    ndc: '12345-678-15',
    ndc_digits: '1234567815',
    digits10: '1234567815',
    name: 'Pentobarbital and Phenytoin Solution',
    strength: '390 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Northfield Labs',
    unit: 'mL',
    units_per_container: 100,
    schedule: 'III',
    source: 'test_seed',
  },
  {
    ndc: '12345-678-16',
    ndc_digits: '1234567816',
    digits10: '1234567816',
    name: 'Diprenorphine',
    strength: '2 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Northfield Labs',
    unit: 'mL',
    units_per_container: 10,
    schedule: 'II',
    source: 'test_seed',
  },
  {
    ndc: '12345-678-17',
    ndc_digits: '1234567817',
    digits10: '1234567817',
    name: 'Zolazepam',
    strength: '50 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Northfield Labs',
    unit: 'mL',
    units_per_container: 5,
    schedule: 'III',
    source: 'test_seed',
  },
  {
    ndc: '12345-678-18',
    ndc_digits: '1234567818',
    digits10: '1234567818',
    name: 'Ephedrine',
    strength: '25 mg',
    dosage_form: 'capsule',
    manufacturer: 'Northfield Labs',
    unit: 'capsule',
    units_per_container: 100,
    schedule: null,
    source: 'test_seed',
  },
  {
    ndc: '12345-678-20',
    ndc_digits: '1234567820',
    digits10: '1234567820',
    name: 'Ketamine hydrochloride',
    strength: '100 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Northfield Labs',
    unit: 'mL',
    units_per_container: 10,
    schedule: 'III',
    source: 'fda_ndc',
  },
  {
    ndc: '12345-678-21',
    ndc_digits: '1234567821',
    digits10: '1234567821',
    name: 'Buprenorphine hydrochloride',
    strength: '0.3 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Northfield Labs',
    unit: 'mL',
    units_per_container: 10,
    schedule: 'III',
    source: 'fda_ndc',
  },
  {
    ndc: '12345-678-22',
    ndc_digits: '1234567822',
    digits10: '1234567822',
    name: 'Alfaxalone',
    strength: '10 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Calder Animal Health',
    unit: 'mL',
    units_per_container: 10,
    schedule: 'IV',
    source: 'fda_ndc',
  },
  {
    ndc: '12345-678-23',
    ndc_digits: '1234567823',
    digits10: '1234567823',
    name: 'Diazepam',
    strength: '5 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Northfield Labs',
    unit: 'mL',
    units_per_container: 10,
    schedule: 'IV',
    source: 'fda_ndc',
  },
  {
    ndc: '12345-678-24',
    ndc_digits: '1234567824',
    digits10: '1234567824',
    name: 'Tramadol hydrochloride',
    strength: '50 mg',
    dosage_form: 'tablet',
    manufacturer: 'Northfield Labs',
    unit: 'tablet',
    units_per_container: 100,
    schedule: 'IV',
    source: 'fda_ndc',
  },
  {
    ndc: '12345-678-25',
    ndc_digits: '1234567825',
    digits10: '1234567825',
    name: 'Dexmedetomidine hydrochloride',
    strength: '0.5 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Calder Animal Health',
    unit: 'mL',
    units_per_container: 10,
    schedule: null,
    source: 'fda_ndc',
  },
  {
    ndc: '12345-678-26',
    ndc_digits: '1234567826',
    digits10: '1234567826',
    name: 'Amoxicillin and clavulanate potassium',
    strength: '62.5 mg',
    dosage_form: 'tablet',
    manufacturer: 'Calder Animal Health',
    unit: 'tablet',
    units_per_container: 140,
    schedule: null,
    source: 'fda_ndc',
  },
  {
    ndc: '12345-678-27',
    ndc_digits: '1234567827',
    digits10: '1234567827',
    name: 'Ketaset',
    strength: '100 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Zoetis',
    unit: 'mL',
    units_per_container: 10,
    schedule: 'III',
    source: 'dailymed_spl',
  },
  {
    ndc: '12345-678-28',
    ndc_digits: '1234567828',
    digits10: '1234567828',
    name: 'Simbadol',
    strength: '1.8 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Zoetis',
    unit: 'mL',
    units_per_container: 10,
    schedule: 'III',
    source: 'dailymed_spl',
  },
  {
    ndc: '12345-678-29',
    ndc_digits: '1234567829',
    digits10: '1234567829',
    name: 'Torbugesic',
    strength: '10 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Zoetis',
    unit: 'mL',
    units_per_container: 50,
    schedule: 'IV',
    source: 'dailymed_spl',
  },
  {
    ndc: '12345-678-30',
    ndc_digits: '1234567830',
    digits10: '1234567830',
    name: 'Telazol',
    strength: '100 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Zoetis',
    unit: 'mL',
    units_per_container: 5,
    schedule: 'III',
    source: 'dailymed_spl',
  },
  {
    ndc: '12345-678-31',
    ndc_digits: '1234567831',
    digits10: '1234567831',
    name: 'Alfaxan',
    strength: '10 mg/mL',
    dosage_form: 'injectable solution',
    manufacturer: 'Jurox',
    unit: 'mL',
    units_per_container: 10,
    schedule: 'IV',
    source: 'dailymed_spl',
  },
  {
    ndc: '12345-678-32',
    ndc_digits: '1234567832',
    digits10: '1234567832',
    name: 'Valium',
    strength: '5 mg',
    dosage_form: 'tablet',
    manufacturer: 'Roche',
    unit: 'tablet',
    units_per_container: 100,
    schedule: 'IV',
    source: 'fda_ndc',
  },
  {
    ndc: '12345-678-33',
    ndc_digits: '1234567833',
    digits10: '1234567833',
    name: 'Proin',
    strength: '50 mg',
    dosage_form: 'chewable tablet',
    manufacturer: 'PRN Pharmacal',
    unit: 'tablet',
    units_per_container: 60,
    schedule: null,
    source: 'dailymed_spl',
  },
];

export function searchNdcCatalog(query: string, limit = 8): NdcCatalogEntry[] {
  const raw = query.trim();
  if (!raw) return [];
  const digits = raw.replace(/\D/g, '');
  const lower = raw.toLowerCase();
  const nonSep = raw.replace(/[\s-]/g, '');
  if (nonSep.length < 2) return [];

  const exact: NdcCatalogEntry[] = [];
  const prefix: NdcCatalogEntry[] = [];
  const substring: NdcCatalogEntry[] = [];

  for (const entry of NDC_CATALOG) {
    const label = itemLabel({
      name: entry.name,
      strength: entry.strength,
      dosage_form: entry.dosage_form,
      product_group: entry.schedule ? 'controlled_drug' : 'non_controlled_drug',
    }).toLowerCase();
    const ndcLower = entry.ndc.toLowerCase();
    const makerLower = entry.manufacturer.toLowerCase();

    if ((digits.length === 10 && entry.ndc_digits === digits) || ndcLower === lower) {
      exact.push(entry);
    } else if (
      (digits.length >= 2 && entry.ndc_digits.startsWith(digits)) ||
      ndcLower.startsWith(lower) ||
      entry.name.toLowerCase().startsWith(lower)
    ) {
      prefix.push(entry);
    } else if (
      (digits.length >= 2 && entry.ndc_digits.includes(digits)) ||
      ndcLower.includes(lower) ||
      label.includes(lower) ||
      makerLower.includes(lower)
    ) {
      substring.push(entry);
    }
  }

  return [...exact, ...prefix, ...substring].slice(0, limit);
}

export function findNdcCatalogByDigits(digitsOrNdc: string): NdcCatalogEntry | null {
  const d = digitsOrNdc.replace(/\D/g, '');
  if (d.length === 10) {
    return NDC_CATALOG.find((e) => e.ndc_digits === d) ?? null;
  }
  if (d.length === 11) {
    const cands = [
      d.slice(1, 5) + d.slice(5, 9) + d.slice(9, 11),
      d.slice(0, 5) + d.slice(6, 9) + d.slice(9, 11),
      d.slice(0, 5) + d.slice(5, 9) + d.slice(10, 11),
    ];
    for (const c of cands) {
      const hit = NDC_CATALOG.find((e) => e.ndc_digits === c);
      if (hit) return hit;
    }
  }
  return null;
}

export interface FederalListRowDef {
  id: string;
  substance: string;
  entry: string;
  display_name: string;
  schedule: 'I' | 'II' | 'III' | 'IV' | 'V' | null;
  schedules: string;
  list_one: boolean;
  exemption: 'yes' | 'no' | 'no?' | 'n/a';
  unsure: boolean;
  inferred: boolean;
  terms: readonly string[];
}

export const FEDERAL_LIST_ROWS: readonly FederalListRowDef[] = [
  {
    id: 'fentanyl',
    substance: 'Fentanyl',
    entry: 'Fentanyl',
    display_name: 'Fentanyl',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['fentanyl'],
    schedules: 'II',
  },
  {
    id: 'hydromorphone',
    substance: 'Hydromorphone',
    entry: 'Hydromorphone',
    display_name: 'Hydromorphone',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['hydromorphone'],
    schedules: 'II',
  },
  {
    id: 'morphine',
    substance: 'Morphine',
    entry: 'Morphine',
    display_name: 'Morphine',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: true,
    inferred: false,
    terms: ['morphine'],
    schedules: 'II',
  },
  {
    id: 'methadone',
    substance: 'Methadone',
    entry: 'Methadone',
    display_name: 'Methadone',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['methadone'],
    schedules: 'II',
  },
  {
    id: 'oxymorphone',
    substance: 'Oxymorphone',
    entry: 'Oxymorphone',
    display_name: 'Oxymorphone',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['oxymorphone'],
    schedules: 'II',
  },
  {
    id: 'meperidine',
    substance: 'Meperidine',
    entry: 'Meperidine (pethidine)',
    display_name: 'Meperidine (pethidine)',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['meperidine', 'pethidine'],
    schedules: 'II',
  },
  {
    id: 'hydrocodone',
    substance: 'Hydrocodone',
    entry: 'Hydrocodone, including combination products',
    display_name: 'Hydrocodone, including combination products',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['hydrocodone'],
    schedules: 'II',
  },
  {
    id: 'codeine',
    substance: 'Codeine',
    entry: 'Codeine, not a limited-dose combination',
    display_name: 'Codeine, not a limited-dose combination',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['codeine'],
    schedules: 'II, III, or V',
  },
  {
    id: 'codeine_combination',
    substance: 'Codeine',
    entry: 'Codeine combination, up to 90 mg per unit',
    display_name: 'Codeine combination, up to 90 mg per unit',
    schedule: 'III',
    list_one: false,
    exemption: 'no',
    unsure: true,
    inferred: false,
    terms: ['codeine'],
    schedules: 'II, III, or V',
  },
  {
    id: 'codeine_low_dose',
    substance: 'Codeine',
    entry: 'Codeine combination, low-dose preparation',
    display_name: 'Codeine combination, low-dose preparation',
    schedule: 'V',
    list_one: false,
    exemption: 'no',
    unsure: true,
    inferred: false,
    terms: ['codeine'],
    schedules: 'II, III, or V',
  },
  {
    id: 'oxycodone',
    substance: 'Oxycodone',
    entry: 'Oxycodone',
    display_name: 'Oxycodone',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['oxycodone'],
    schedules: 'II',
  },
  {
    id: 'sufentanil',
    substance: 'Sufentanil',
    entry: 'Sufentanil',
    display_name: 'Sufentanil',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['sufentanil'],
    schedules: 'II',
  },
  {
    id: 'remifentanil',
    substance: 'Remifentanil',
    entry: 'Remifentanil',
    display_name: 'Remifentanil',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['remifentanil'],
    schedules: 'II',
  },
  {
    id: 'alfentanil',
    substance: 'Alfentanil',
    entry: 'Alfentanil',
    display_name: 'Alfentanil',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['alfentanil'],
    schedules: 'II',
  },
  {
    id: 'butorphanol',
    substance: 'Butorphanol',
    entry: 'Butorphanol',
    display_name: 'Butorphanol',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['butorphanol'],
    schedules: 'IV',
  },
  {
    id: 'buprenorphine',
    substance: 'Buprenorphine',
    entry: 'Buprenorphine',
    display_name: 'Buprenorphine',
    schedule: 'III',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['buprenorphine'],
    schedules: 'III',
  },
  {
    id: 'tramadol',
    substance: 'Tramadol',
    entry: 'Tramadol',
    display_name: 'Tramadol',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['tramadol'],
    schedules: 'IV',
  },
  {
    id: 'pentazocine',
    substance: 'Pentazocine',
    entry: 'Pentazocine',
    display_name: 'Pentazocine',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['pentazocine'],
    schedules: 'IV',
  },
  {
    id: 'carfentanil',
    substance: 'Carfentanil',
    entry: 'Carfentanil',
    display_name: 'Carfentanil',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['carfentanil'],
    schedules: 'II',
  },
  {
    id: 'etorphine_hcl',
    substance: 'Etorphine',
    entry: 'Etorphine hydrochloride',
    display_name: 'Etorphine hydrochloride',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['etorphine'],
    schedules: 'II',
  },
  {
    id: 'thiafentanil',
    substance: 'Thiafentanil',
    entry: 'Thiafentanil',
    display_name: 'Thiafentanil',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['thiafentanil'],
    schedules: 'II',
  },
  {
    id: 'diprenorphine',
    substance: 'Diprenorphine',
    entry: 'Diprenorphine',
    display_name: 'Diprenorphine',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: true,
    inferred: true,
    terms: ['diprenorphine'],
    schedules: 'II',
  },
  {
    id: 'opium_combination',
    substance: 'Opium',
    entry: 'Opium combination, up to 25 mg per unit',
    display_name: 'Opium combination, up to 25 mg per unit',
    schedule: 'III',
    list_one: false,
    exemption: 'no',
    unsure: true,
    inferred: false,
    terms: ['opium'],
    schedules: 'III',
  },
  {
    id: 'ketamine',
    substance: 'Ketamine',
    entry: 'Ketamine',
    display_name: 'Ketamine',
    schedule: 'III',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['ketamine'],
    schedules: 'III',
  },
  {
    id: 'tiletamine_zolazepam',
    substance: 'Tiletamine and zolazepam',
    entry: 'Tiletamine and zolazepam',
    display_name: 'Tiletamine and zolazepam',
    schedule: 'III',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['tiletamine', 'zolazepam'],
    schedules: 'III',
  },
  {
    id: 'alfaxalone',
    substance: 'Alfaxalone',
    entry: 'Alfaxalone',
    display_name: 'Alfaxalone',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['alfaxalone'],
    schedules: 'IV',
  },
  {
    id: 'fospropofol',
    substance: 'Fospropofol',
    entry: 'Fospropofol',
    display_name: 'Fospropofol',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: true,
    inferred: false,
    terms: ['fospropofol'],
    schedules: 'IV',
  },
  {
    id: 'cipepofol',
    substance: 'Cipepofol',
    entry: 'Cipepofol',
    display_name: 'Cipepofol',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: true,
    inferred: false,
    terms: ['cipepofol'],
    schedules: 'IV',
  },
  {
    id: 'embutramide',
    substance: 'Embutramide',
    entry: 'Embutramide',
    display_name: 'Embutramide',
    schedule: 'III',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['embutramide'],
    schedules: 'III',
  },
  {
    id: 'pentobarbital',
    substance: 'Pentobarbital',
    entry: 'Pentobarbital, single ingredient',
    display_name: 'Pentobarbital, single ingredient',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: true,
    inferred: false,
    terms: ['pentobarbital'],
    schedules: 'II or III',
  },
  {
    id: 'pentobarbital_combination',
    substance: 'Pentobarbital',
    entry: 'Pentobarbital with an unscheduled active drug',
    display_name: 'Pentobarbital with an unscheduled active drug',
    schedule: 'III',
    list_one: false,
    exemption: 'yes',
    unsure: false,
    inferred: false,
    terms: ['pentobarbital'],
    schedules: 'II or III',
  },
  {
    id: 'pentobarbital_suppository',
    substance: 'Pentobarbital',
    entry: 'Pentobarbital suppository',
    display_name: 'Pentobarbital suppository',
    schedule: 'III',
    list_one: false,
    exemption: 'yes',
    unsure: true,
    inferred: false,
    terms: ['pentobarbital'],
    schedules: 'II or III',
  },
  {
    id: 'chloral_hydrate',
    substance: 'Chloral hydrate',
    entry: 'Chloral hydrate',
    display_name: 'Chloral hydrate',
    schedule: 'IV',
    list_one: false,
    exemption: 'yes',
    unsure: false,
    inferred: false,
    terms: ['chloral hydrate'],
    schedules: 'IV',
  },
  {
    id: 'phenobarbital',
    substance: 'Phenobarbital',
    entry: 'Phenobarbital',
    display_name: 'Phenobarbital',
    schedule: 'IV',
    list_one: false,
    exemption: 'yes',
    unsure: false,
    inferred: false,
    terms: ['phenobarbital'],
    schedules: 'IV',
  },
  {
    id: 'butalbital',
    substance: 'Butalbital',
    entry: 'Butalbital',
    display_name: 'Butalbital',
    schedule: 'III',
    list_one: false,
    exemption: 'yes',
    unsure: true,
    inferred: false,
    terms: ['butalbital'],
    schedules: 'III',
  },
  {
    id: 'secobarbital',
    substance: 'Secobarbital',
    entry: 'Secobarbital, single ingredient',
    display_name: 'Secobarbital, single ingredient',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: true,
    inferred: false,
    terms: ['secobarbital'],
    schedules: 'II',
  },
  {
    id: 'methohexital',
    substance: 'Methohexital',
    entry: 'Methohexital',
    display_name: 'Methohexital',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['methohexital'],
    schedules: 'IV',
  },
  {
    id: 'diazepam',
    substance: 'Diazepam',
    entry: 'Diazepam',
    display_name: 'Diazepam',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['diazepam'],
    schedules: 'IV',
  },
  {
    id: 'midazolam',
    substance: 'Midazolam',
    entry: 'Midazolam',
    display_name: 'Midazolam',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['midazolam'],
    schedules: 'IV',
  },
  {
    id: 'alprazolam',
    substance: 'Alprazolam',
    entry: 'Alprazolam',
    display_name: 'Alprazolam',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['alprazolam'],
    schedules: 'IV',
  },
  {
    id: 'lorazepam',
    substance: 'Lorazepam',
    entry: 'Lorazepam',
    display_name: 'Lorazepam',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['lorazepam'],
    schedules: 'IV',
  },
  {
    id: 'clorazepate',
    substance: 'Clorazepate',
    entry: 'Clorazepate',
    display_name: 'Clorazepate',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['clorazepate'],
    schedules: 'IV',
  },
  {
    id: 'clonazepam',
    substance: 'Clonazepam',
    entry: 'Clonazepam',
    display_name: 'Clonazepam',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['clonazepam'],
    schedules: 'IV',
  },
  {
    id: 'chlordiazepoxide',
    substance: 'Chlordiazepoxide',
    entry: 'Chlordiazepoxide',
    display_name: 'Chlordiazepoxide',
    schedule: 'IV',
    list_one: false,
    exemption: 'yes',
    unsure: false,
    inferred: false,
    terms: ['chlordiazepoxide'],
    schedules: 'IV',
  },
  {
    id: 'oxazepam',
    substance: 'Oxazepam',
    entry: 'Oxazepam',
    display_name: 'Oxazepam',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['oxazepam'],
    schedules: 'IV',
  },
  {
    id: 'anabolic_steroids',
    substance: 'Anabolic steroids',
    entry: 'Anabolic steroid (any, by legal definition)',
    display_name: 'Anabolic steroid (any, by legal definition)',
    schedule: 'III',
    list_one: false,
    exemption: 'yes',
    unsure: true,
    inferred: false,
    terms: ['anabolic steroid'],
    schedules: 'III',
  },
  {
    id: 'boldenone',
    substance: 'Boldenone',
    entry: 'Boldenone',
    display_name: 'Boldenone',
    schedule: 'III',
    list_one: false,
    exemption: 'no?',
    unsure: false,
    inferred: false,
    terms: ['boldenone'],
    schedules: 'III',
  },
  {
    id: 'stanozolol',
    substance: 'Stanozolol',
    entry: 'Stanozolol',
    display_name: 'Stanozolol',
    schedule: 'III',
    list_one: false,
    exemption: 'no?',
    unsure: false,
    inferred: false,
    terms: ['stanozolol'],
    schedules: 'III',
  },
  {
    id: 'trenbolone',
    substance: 'Trenbolone',
    entry: 'Trenbolone',
    display_name: 'Trenbolone',
    schedule: 'III',
    list_one: false,
    exemption: 'yes',
    unsure: true,
    inferred: false,
    terms: ['trenbolone'],
    schedules: 'III',
  },
  {
    id: 'testosterone',
    substance: 'Testosterone',
    entry: 'Testosterone',
    display_name: 'Testosterone',
    schedule: 'III',
    list_one: false,
    exemption: 'yes',
    unsure: true,
    inferred: false,
    terms: ['testosterone'],
    schedules: 'III',
  },
  {
    id: 'nandrolone',
    substance: 'Nandrolone',
    entry: 'Nandrolone',
    display_name: 'Nandrolone',
    schedule: 'III',
    list_one: false,
    exemption: 'no?',
    unsure: false,
    inferred: false,
    terms: ['nandrolone'],
    schedules: 'III',
  },
  {
    id: 'mibolerone',
    substance: 'Mibolerone',
    entry: 'Mibolerone',
    display_name: 'Mibolerone',
    schedule: 'III',
    list_one: false,
    exemption: 'no?',
    unsure: false,
    inferred: false,
    terms: ['mibolerone'],
    schedules: 'III',
  },
  {
    id: 'methyltestosterone',
    substance: 'Methyltestosterone',
    entry: 'Methyltestosterone',
    display_name: 'Methyltestosterone',
    schedule: 'III',
    list_one: false,
    exemption: 'yes',
    unsure: false,
    inferred: false,
    terms: ['methyltestosterone'],
    schedules: 'III',
  },
  {
    id: 'marihuana',
    substance: 'Marihuana',
    entry: 'Marijuana, outside approved or licensed use',
    display_name: 'Marijuana, outside approved or licensed use',
    schedule: 'I',
    list_one: false,
    exemption: 'yes',
    unsure: false,
    inferred: false,
    terms: ['marihuana', 'marijuana'],
    schedules: 'I or III',
  },
  {
    id: 'marihuana_extract',
    substance: 'Marihuana extract',
    entry: 'Marijuana extract, not approved or licensed',
    display_name: 'Marijuana extract, not approved or licensed',
    schedule: 'I',
    list_one: false,
    exemption: 'yes',
    unsure: false,
    inferred: false,
    terms: ['marihuana extract', 'marijuana extract'],
    schedules: 'I',
  },
  {
    id: 'thc',
    substance: 'Tetrahydrocannabinols',
    entry: 'THC, not in an approved or licensed product',
    display_name: 'THC, not in an approved or licensed product',
    schedule: 'I',
    list_one: false,
    exemption: 'yes',
    unsure: true,
    inferred: false,
    terms: ['tetrahydrocannabinol'],
    schedules: 'I',
  },
  {
    id: 'marijuana_approved',
    substance: 'Marijuana',
    entry: 'Marijuana in an approved or licensed product',
    display_name: 'Marijuana in an approved or licensed product',
    schedule: 'III',
    list_one: false,
    exemption: 'no',
    unsure: true,
    inferred: false,
    terms: ['marihuana', 'marijuana'],
    schedules: 'I or III',
  },
  {
    id: 'dronabinol_capsule',
    substance: 'Dronabinol',
    entry: 'Dronabinol capsule, FDA-approved',
    display_name: 'Dronabinol capsule, FDA-approved',
    schedule: 'III',
    list_one: false,
    exemption: 'no',
    unsure: true,
    inferred: false,
    terms: ['dronabinol'],
    schedules: 'II or III',
  },
  {
    id: 'dronabinol_solution',
    substance: 'Dronabinol',
    entry: 'Dronabinol oral solution, FDA-approved',
    display_name: 'Dronabinol oral solution, FDA-approved',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['dronabinol'],
    schedules: 'II or III',
  },
  {
    id: 'nabilone',
    substance: 'Nabilone',
    entry: 'Nabilone',
    display_name: 'Nabilone',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['nabilone'],
    schedules: 'II',
  },
  {
    id: 'pregabalin',
    substance: 'Pregabalin',
    entry: 'Pregabalin',
    display_name: 'Pregabalin',
    schedule: 'V',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['pregabalin'],
    schedules: 'V',
  },
  {
    id: 'lacosamide',
    substance: 'Lacosamide',
    entry: 'Lacosamide',
    display_name: 'Lacosamide',
    schedule: 'V',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['lacosamide'],
    schedules: 'V',
  },
  {
    id: 'brivaracetam',
    substance: 'Brivaracetam',
    entry: 'Brivaracetam',
    display_name: 'Brivaracetam',
    schedule: 'V',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['brivaracetam'],
    schedules: 'V',
  },
  {
    id: 'modafinil',
    substance: 'Modafinil',
    entry: 'Modafinil',
    display_name: 'Modafinil',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['modafinil'],
    schedules: 'IV',
  },
  {
    id: 'phentermine',
    substance: 'Phentermine',
    entry: 'Phentermine',
    display_name: 'Phentermine',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['phentermine'],
    schedules: 'IV',
  },
  {
    id: 'diphenoxylate',
    substance: 'Diphenoxylate',
    entry: 'Diphenoxylate, not low-dose with atropine',
    display_name: 'Diphenoxylate, not low-dose with atropine',
    schedule: 'II',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['diphenoxylate'],
    schedules: 'II or V',
  },
  {
    id: 'diphenoxylate_low_dose',
    substance: 'Diphenoxylate',
    entry: 'Diphenoxylate low-dose with atropine',
    display_name: 'Diphenoxylate low-dose with atropine',
    schedule: 'V',
    list_one: false,
    exemption: 'no',
    unsure: true,
    inferred: false,
    terms: ['diphenoxylate'],
    schedules: 'II or V',
  },
  {
    id: 'difenoxin',
    substance: 'Difenoxin',
    entry: 'Difenoxin, not a low-dose atropine product',
    display_name: 'Difenoxin, not a low-dose atropine product',
    schedule: 'I',
    list_one: false,
    exemption: 'no',
    unsure: false,
    inferred: false,
    terms: ['difenoxin'],
    schedules: 'I or IV',
  },
  {
    id: 'difenoxin_low_dose',
    substance: 'Difenoxin',
    entry: 'Difenoxin up to 1 mg with atropine',
    display_name: 'Difenoxin up to 1 mg with atropine',
    schedule: 'IV',
    list_one: false,
    exemption: 'no',
    unsure: true,
    inferred: false,
    terms: ['difenoxin'],
    schedules: 'I or IV',
  },
  {
    id: 'ephedrine',
    substance: 'Ephedrine',
    entry: 'Ephedrine, regulated chemical',
    display_name: 'Ephedrine, regulated chemical',
    schedule: null,
    list_one: true,
    exemption: 'n/a',
    unsure: false,
    inferred: false,
    terms: ['ephedrine'],
    schedules: 'List I',
  },
  {
    id: 'pseudoephedrine',
    substance: 'Pseudoephedrine',
    entry: 'Pseudoephedrine, regulated chemical',
    display_name: 'Pseudoephedrine, regulated chemical',
    schedule: null,
    list_one: true,
    exemption: 'n/a',
    unsure: false,
    inferred: false,
    terms: ['pseudoephedrine'],
    schedules: 'List I',
  },
  {
    id: 'phenylpropanolamine',
    substance: 'Phenylpropanolamine',
    entry: 'Phenylpropanolamine, regulated chemical',
    display_name: 'Phenylpropanolamine, regulated chemical',
    schedule: null,
    list_one: true,
    exemption: 'n/a',
    unsure: false,
    inferred: false,
    terms: ['phenylpropanolamine'],
    schedules: 'List I',
  },
];

export const FEDERAL_LIST_NDCS: Readonly<Record<string, string>> = {
  '1234567813': 'butorphanol',
  '1234567814': 'trenbolone',
  '1234567820': 'ketamine',
  '1234567821': 'buprenorphine',
  '1234567822': 'alfaxalone',
  '1234567823': 'diazepam',
  '1234567824': 'tramadol',
  '1234567827': 'ketamine',
  '1234567828': 'buprenorphine',
  '1234567829': 'butorphanol',
  '1234567830': 'tiletamine_zolazepam',
  '1234567831': 'alfaxalone',
  '1234567832': 'diazepam',
};

export interface FederalExemptNdcDef {
  ndc_digits: string;
  dea_list: '1308.22' | '1308.26' | '1308.32' | '1308.34';
  list_date: string | null;
  row_id: string | null;
}

export const FEDERAL_EXEMPT_NDC_ROWS: readonly FederalExemptNdcDef[] = [
  { ndc_digits: '1234567811', dea_list: '1308.26', list_date: null, row_id: 'trenbolone' },
  { ndc_digits: '1234567812', dea_list: '1308.34', list_date: null, row_id: 'stanozolol' },
  { ndc_digits: '1234567814', dea_list: '1308.26', list_date: null, row_id: 'trenbolone' },
];

export const FEDERAL_EXEMPT_NDCS: Readonly<Record<string, string>> = {
  '1234567811': 'trenbolone',
  '1234567812': 'stanozolol',
  '1234567814': 'trenbolone',
};

export interface ExtractedItemHistory {
  pastNames: string[];
  pastNdcs: string[];
  allNames: string[];
  allNdcs: string[];
}

/**
 * C2: Unified item-history extraction helper (mirrors `private.item_history` in PostgreSQL).
 * Extracts distinct non-empty historical names (`field` in `['item_name', 'name', 'item_added']`)
 * and historical NDCs (`field === 'ndc'`), plus combined `allNames` and `allNdcs` including `current`.
 */
export function extractItemHistory(
  changes: readonly ItemChangeHistoryRow[],
  current?: { name?: string | null; ndc?: string | null },
): ExtractedItemHistory {
  const nameSet = new Set<string>();
  const ndcSet = new Set<string>();

  for (const row of changes) {
    if (row.field === 'ndc') {
      const o = row.old_value?.trim();
      const n = row.new_value?.trim();
      if (o) ndcSet.add(o);
      if (n) ndcSet.add(n);
    } else if (row.field === 'item_name' || row.field === 'name' || row.field === 'item_added') {
      const o = row.old_value?.trim();
      const n = row.new_value?.trim();
      if (o) nameSet.add(o);
      if (n) nameSet.add(n);
    }
  }

  const pastNames = Array.from(nameSet);
  const pastNdcs = Array.from(ndcSet);

  const allNameSet = new Set<string>(pastNames);
  const curName = current?.name?.trim();
  if (curName) allNameSet.add(curName);

  const allNdcSet = new Set<string>(pastNdcs);
  const curNdc = current?.ndc?.trim();
  if (curNdc) allNdcSet.add(curNdc);

  return {
    pastNames,
    pastNdcs,
    allNames: Array.from(allNameSet),
    allNdcs: Array.from(allNdcSet),
  };
}

export interface ClinicControlledRow {
  name?: string;
  drug_name?: string;
  schedule: DeaSchedule;
}

export interface ControlledGateMatch {
  source: 'federal' | 'ndc_catalog' | 'clinic_list';
  by: 'name' | 'ndc';
  entry: string;
  substance: string;
  row_id: string;
  schedules: string;
  /** Pre-selectable single DEA schedule (`'II'`–`'V'`) when `schedules` has a single schedule. */
  defaultSchedule: DeaSchedule | null;
  schedule: DeaSchedule | null;
  units_per_container: number | null;
  catalogEntry?: NdcCatalogEntry | null;
  rowIds: string[];
}

function parseSingleSchedule(schedules: string): DeaSchedule | null {
  const s = schedules.trim();
  if (s === 'II' || s === 'III' || s === 'IV' || s === 'V') return s;
  return null;
}

/**
 * B5 & C1 (`INV-3` on item setup): Determines whether an item being saved as a non-controlled group
 * (`Drug`, `Supplies`, or `Perishables`) matches a controlled substance on:
 * 1. The federal DEA controlled substance list (by current or historical name or NDC),
 *    excluding `list_one` chemicals and allowing DEA-exempt NDCs when all matched rows have `exemption === 'yes'`.
 * 2. The bundled NDC catalog (`NDC_CATALOG`) with a non-null `schedule` (by NDC digits or product name).
 * 3. The clinic's own active controlled substance list (`clinicControlled`).
 */
export function matchControlledForGate(input: {
  name: string;
  ndc: string;
  pastNames?: readonly string[];
  pastNdcs?: readonly string[];
  clinicControlled?: readonly ClinicControlledRow[];
}): ControlledGateMatch | null {
  const names = [input.name, ...(input.pastNames ?? [])]
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const currentDigits = input.ndc.replace(/\D/g, '');
  const ndcDigitsList = [
    currentDigits,
    ...(input.pastNdcs ?? []).map((s) => s.replace(/\D/g, '')),
  ].filter((d) => d.length >= 10 && d.length <= 11);

  // 1. Check federal list (mirrors private.federal_result_all)
  const matched: { row: FederalListRowDef; byName: boolean; byNdc: boolean; termLen: number }[] =
    [];
  for (const row of FEDERAL_LIST_ROWS) {
    let maxLen = 0;
    for (const t of row.terms) {
      const tl = t.toLowerCase();
      if (names.some((nm) => nm.includes(tl)) && tl.length > maxLen) {
        maxLen = tl.length;
      }
    }
    const byNdc = ndcDigitsList.some((d) => FEDERAL_LIST_NDCS[d] === row.id);
    if (maxLen > 0 || byNdc) {
      matched.push({ row, byName: maxLen > 0, byNdc, termLen: maxLen });
    }
  }

  matched.sort((a, b) => {
    if (b.termLen !== a.termLen) return b.termLen - a.termLen;
    return a.row.id.localeCompare(b.row.id);
  });

  const scheduled = matched.filter((m) => !m.row.list_one);
  if (scheduled.length > 0) {
    const allExemptionYes = scheduled.every((m) => m.row.exemption === 'yes');
    const exemptRowId = currentDigits ? FEDERAL_EXEMPT_NDCS[currentDigits] : undefined;
    const isExemptNdc =
      allExemptionYes && Boolean(exemptRowId) && scheduled.some((m) => m.row.id === exemptRowId);

    if (!isExemptNdc) {
      const sortedFirst = [...scheduled].sort((a, b) => {
        const aYes = a.row.exemption === 'yes' ? 1 : 0;
        const bYes = b.row.exemption === 'yes' ? 1 : 0;
        if (aYes !== bYes) return aYes - bYes;
        if (b.termLen !== a.termLen) return b.termLen - a.termLen;
        return a.row.id.localeCompare(b.row.id);
      })[0]!;
      const anyByName = matched.some((m) => m.byName);
      const catEntry = currentDigits ? findNdcCatalogByDigits(currentDigits) : null;
      return {
        source: 'federal',
        by: anyByName ? 'name' : 'ndc',
        entry: sortedFirst.row.entry,
        substance: sortedFirst.row.substance,
        row_id: sortedFirst.row.id,
        schedules: sortedFirst.row.schedules,
        defaultSchedule: parseSingleSchedule(sortedFirst.row.schedules),
        schedule: parseSingleSchedule(sortedFirst.row.schedules),
        units_per_container: catEntry?.units_per_container ?? null,
        catalogEntry: catEntry,
        rowIds: scheduled.map((m) => m.row.id),
      };
    }
    // If isExemptNdc is true, it is DEA-exempt on the federal list and not blocked.
    return null;
  }

  // If matched only list_one rows, do not block on federal list.
  // 2a. Check NDC catalog for a scheduled NDC
  for (const d of ndcDigitsList) {
    const cat = findNdcCatalogByDigits(d);
    if (cat && cat.schedule) {
      return {
        source: 'ndc_catalog',
        by: 'ndc',
        entry: cat.name,
        substance: cat.name,
        row_id: cat.ndc,
        schedules: cat.schedule,
        defaultSchedule: cat.schedule,
        schedule: cat.schedule,
        units_per_container: cat.units_per_container,
        catalogEntry: cat,
        rowIds: [cat.ndc],
      };
    }
  }

  // 2b. Check NDC catalog for a scheduled product name (brand or generic name in catalog, C1)
  const scheduledCatalogByName = NDC_CATALOG.filter(
    (c): c is NdcCatalogEntry & { schedule: DeaSchedule } => c.schedule !== null,
  ).sort((a, b) => {
    if (b.name.length !== a.name.length) return b.name.length - a.name.length;
    return a.ndc.localeCompare(b.ndc);
  });

  for (const cat of scheduledCatalogByName) {
    const catNameLower = cat.name.toLowerCase();
    if (names.some((nm) => nm.includes(catNameLower))) {
      return {
        source: 'ndc_catalog',
        by: 'name',
        entry: cat.name,
        substance: cat.name,
        row_id: cat.ndc,
        schedules: cat.schedule,
        defaultSchedule: cat.schedule,
        schedule: cat.schedule,
        units_per_container: cat.units_per_container,
        catalogEntry: cat,
        rowIds: [cat.ndc],
      };
    }
  }

  // 3. Check clinic's own active controlled substance list
  for (const c of input.clinicControlled ?? []) {
    const cName = (c.drug_name ?? c.name ?? '').trim();
    if (!cName) continue;
    const cLower = cName.toLowerCase();
    if (names.some((nm) => nm.includes(cLower))) {
      return {
        source: 'clinic_list',
        by: 'name',
        entry: cName,
        substance: cName,
        row_id: cLower,
        schedules: c.schedule,
        defaultSchedule: c.schedule,
        schedule: c.schedule,
        units_per_container: null,
        catalogEntry: null,
        rowIds: [cLower],
      };
    }
  }

  return null;
}
