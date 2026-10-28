import { describe, expect, it } from 'vitest';
import {
  EMPTY_ITEM_FORM,
  NDC_CATALOG,
  P,
  findNdcCatalogByDigits,
  itemLabel,
  matchControlledForGate,
  searchNdcCatalog,
  validateItemForm,
} from '../src';

describe('PVS-028b B1–B6 shared logic (Checks 195–218)', () => {
  it('B1: requires strength and dosage_form for non_controlled_drug and controlled_drug, in field order', () => {
    const drugErr = validateItemForm({
      ...EMPTY_ITEM_FORM,
      product_group: 'non_controlled_drug',
      ndc: '12345-678-10',
      name: 'Gabapentin',
      manufacturer: 'Northfield Labs',
      unit: 'capsule',
      default_location: 'loc-1',
      reorder_point: '5',
      strength: '',
      dosage_form: '',
    });
    expect(Object.keys(drugErr)).toEqual(['strength', 'dosage_form']);
    expect(drugErr.strength).toBe(P.enterStrength);
    expect(drugErr.dosage_form).toBe(P.enterDosageForm);

    const supplyOk = validateItemForm({
      ...EMPTY_ITEM_FORM,
      product_group: 'not_medication',
      name: 'Exam gloves M',
      unit: 'box',
      default_location: 'loc-1',
      reorder_point: '2',
      strength: '',
      dosage_form: '',
    });
    expect(supplyOk).toEqual({});
  });

  it('B2: auto-populates {Name} {Strength} {Dosage form} with leading-capital Name, as-entered Strength, and lowercase Dosage form (198–200)', () => {
    expect(
      itemLabel({
        name: 'gabapentin',
        strength: '100mg',
        dosage_form: 'Capsules',
        product_group: 'non_controlled_drug',
      }),
    ).toBe('Gabapentin 100mg capsules');

    expect(
      itemLabel({
        name: 'carprofen',
        strength: '75 mg',
        dosage_form: 'CHEWABLE TABLET',
        product_group: 'non_controlled_drug',
      }),
    ).toBe('Carprofen 75 mg chewable tablet');

    expect(
      itemLabel({
        name: 'butorphanol',
        strength: '10 mg/mL',
        dosage_form: 'Injectable Solution',
        product_group: 'controlled_drug',
      }),
    ).toBe('Butorphanol 10 mg/mL injectable solution');

    // Deduplication + lowercasing embedded trailing dosage form
    expect(
      itemLabel({
        name: 'gabapentin 100mg Capsules',
        strength: '100mg',
        dosage_form: 'Capsules',
        product_group: 'non_controlled_drug',
      }),
    ).toBe('Gabapentin 100mg capsules');

    // Supplies and Perishables keep name as-is
    expect(
      itemLabel({
        name: 'exam gloves M',
        strength: '100mg',
        dosage_form: 'Capsules',
        product_group: 'not_medication',
      }),
    ).toBe('exam gloves M');
  });

  it('B3: updates dosageFormHelp, drugNameHelp, itemNameHelp, drugDetailsHelp, and drugDetailsNote (201–202)', () => {
    expect(P.dosageFormHelp).toBe(
      'For example, tablet, capsule, injectable solution or oral suspension.',
    );
    expect(P.drugNameHelp).toBe(
      'The drug name only, for example Gabapentin or Carprofen. Enter strength and dosage form below.',
    );
    expect(P.itemNameHelp).toBe(
      'As it reads on the package, for example Exam gloves M or Prescription renal diet.',
    );
    expect(P.drugDetailsHelp).toBe('NDC, strength, and dosage form are required for every drug.');
    expect(P.drugDetailsNote).toBe(
      'Together with the name, strength and dosage form make up how the drug is shown in lists and records.',
    );
  });

  it('B4: searches NDC catalog by digits, formatted NDC, or drug name, and finds by 10/11-digit barcode (203–207)', () => {
    expect(NDC_CATALOG.length).toBeGreaterThanOrEqual(22);
    const carprofenHits = searchNdcCatalog('12345-678-02');
    expect(carprofenHits[0]?.name).toBe('Carprofen');
    expect(carprofenHits[0]?.strength).toBe('75 mg');
    expect(carprofenHits[0]?.dosage_form).toBe('chewable tablet');
    expect(carprofenHits[0]?.schedule).toBeNull();

    const ketHits = searchNdcCatalog('12345-678-20');
    expect(ketHits[0]?.name).toBe('Ketamine hydrochloride');
    expect(ketHits[0]?.schedule).toBe('III');
    expect(ketHits[0]?.units_per_container).toBe(10);

    expect(findNdcCatalogByDigits('1234567810')?.name).toBe('Gabapentin');
    expect(findNdcCatalogByDigits('01234567810')?.name).toBe('Gabapentin');
  });

  it('B5: matchControlledForGate matches federal names/NDCs, NDC catalog schedules, and clinic controlled list, while allowing exempt NDC and List I (208–214)', () => {
    // Federal name match (Ketamine -> III)
    const ket = matchControlledForGate({ name: 'ketamine', ndc: '99999-999-99' });
    expect(ket).toMatchObject({
      source: 'federal',
      by: 'name',
      entry: 'Ketamine',
      substance: 'Ketamine',
      schedules: 'III',
      defaultSchedule: 'III',
    });

    // Synonym match (Telazol -> Tiletamine and zolazepam, III)
    const tel = matchControlledForGate({ name: 'Telazol', ndc: '99999-999-99' });
    expect(tel).toMatchObject({
      source: 'federal',
      by: 'name',
      entry: 'Tiletamine and zolazepam',
      schedules: 'III',
      defaultSchedule: 'III',
    });

    // Multi-schedule match (Codeine -> II, III, or V -> defaultSchedule null)
    const cod = matchControlledForGate({ name: 'Codeine', ndc: '99999-999-99' });
    expect(cod).toMatchObject({
      source: 'federal',
      substance: 'Codeine',
      schedules: 'II, III, or V',
      defaultSchedule: null,
    });

    // Federal NDC match even with benign name
    const byNdc = matchControlledForGate({ name: 'Saline Flush', ndc: '12345-678-13' });
    expect(byNdc).toMatchObject({
      source: 'federal',
      by: 'ndc',
      entry: 'Butorphanol',
      schedules: 'IV',
      defaultSchedule: 'IV',
    });

    // Catalog NDC match when not in federal_list_ndcs
    const catNdc = matchControlledForGate({ name: 'Saline Flush', ndc: '12345-678-01' });
    expect(catNdc).toMatchObject({
      source: 'ndc_catalog',
      by: 'ndc',
      entry: 'Butorphanol',
      schedules: 'IV',
      defaultSchedule: 'IV',
    });

    // DEA-exempt NDC on Trenbolone (exemption === 'yes') is allowed
    const exempt = matchControlledForGate({ name: 'Trenbolone', ndc: '12345-678-11' });
    expect(exempt).toBeNull();

    // Non-exempt NDC on Trenbolone is blocked
    const nonExempt = matchControlledForGate({ name: 'Trenbolone', ndc: '12345-678-99' });
    expect(nonExempt?.entry).toBe('Trenbolone');

    // List I chemical (Ephedrine) is not a scheduled controlled drug
    const listOne = matchControlledForGate({ name: 'Ephedrine', ndc: '12345-678-18' });
    expect(listOne).toBeNull();

    // Clinic controlled list match (e.g. Test State Drug A or Gabapentin when added to clinic controlled list)
    const clinicHit = matchControlledForGate({
      name: 'gabapentin',
      ndc: '12345-678-10',
      clinicControlled: [{ drug_name: 'Gabapentin', schedule: 'V' }],
    });
    expect(clinicHit).toMatchObject({
      source: 'clinic_list',
      by: 'name',
      entry: 'Gabapentin',
      schedules: 'V',
      defaultSchedule: 'V',
    });

    // Historical name match
    const histHit = matchControlledForGate({
      name: 'Vitamin B12',
      ndc: '99999-999-99',
      pastNames: ['Ketamine 100 mg/mL'],
    });
    expect(histHit?.entry).toBe('Ketamine');
  });
});
