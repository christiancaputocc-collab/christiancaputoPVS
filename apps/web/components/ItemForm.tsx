'use client';

import {
  changeAddGroup,
  createHoldGate,
  DEA_SCHEDULES_URL,
  duplicateMessage,
  findDuplicates,
  findNdcCatalogByDigits,
  formatNdc,
  formLabel,
  formUnit,
  initialDefaultLocation,
  intoControlledNow,
  isControlledGroup,
  isDrugGroup,
  isProductGroup,
  isSchedule,
  ITEM_FIELD_ORDER,
  itemLabel,
  leavingControlledBlocked,
  matchControlledForGate,
  ndcDigits,
  ndcFromBarcode,
  P,
  resolveUnit,
  SCHEDULES,
  searchNdcCatalog,
  touchesControlled,
  unitChoice,
  validateItemForm,
  type ControlledGateMatch,
  type IsoDate,
  type ItemFormValues,
  type ItemKey,
  type NdcCatalogEntry,
  type NdcPattern,
  type ProductGroup,
  type Schedule,
} from '@pvs/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteItem,
  saveItem,
  type ItemActionState,
} from '@/app/app/(shell)/inventory/itemActions';
import { sendReport, type ReportState } from '@/app/app/(shell)/inventory/switchActions';
import { GroupRow, GroupStep, StepLine } from './AddItemSteps';
import { BarcodeList } from './BarcodeList';
import { CancelButton, Dialog } from './Dialog';
import { ErrorSummary, Field, SelectField, SubmitButton, useFormAction } from './forms';
import { NdcFillNote, type NdcNoteState } from './NdcFillNote';
import { NdcFormatPicker } from './NdcFormatPicker';
import type { PendingSwitchData } from './PendingSwitch';
import { ProductGroupRadios } from './ProductGroupRadios';
import { ScheduleSwitch, type SwitchItem } from './ScheduleSwitch';
import { SwitchDialog } from './SwitchDialog';
import { UnitPicker } from './UnitPicker';
import { Banner, Icon, ProductGroupBadge } from './ui';

export interface ItemFormProps {
  /** Add item, or Edit item for the item with this id. */
  itemId?: string;
  /** What the form starts with (blank for Add); on Edit also the baseline for the reason rule. */
  initial: ItemFormValues;
  locations: { id: string; name: string }[];
  /** The clinic's other items, for the duplicate warning (the item being edited left out). */
  others: ItemKey[];
  /** The clinic's default expiration warning, named in the help line. */
  clinicWindowDays: number;
  /** Edit: the saved label, for the Back link and the delete confirmation. */
  savedLabel?: string;
  /** Edit: the item has a stock row or a controlled history line, so it can't be deleted. */
  hasRecords?: boolean;
  /** Edit: the item has lots (confirm 1 leaves out the opening-lines line when it has none). */
  hasLots?: boolean;
  /** Edit: a pending switch makes the group read-only (S20). */
  pending?: PendingSwitchData | null;
  /** Edit: the saved item as the switch dialog needs it (S1, Schedule a switch). */
  switchItem?: SwitchItem;
  /** Today in clinic time (the switch date). */
  today?: IsoDate;
  /** Back link target and Cancel. */
  backHref: string;
  /**
   * Add only: open on step 2 for the group in `initial` (tests, and INV-4's scan-or-type later).
   * Add item itself always opens on step 1.
   */
  initialStep?: 1 | 2;
  /** B5: Clinic's custom controlled substances for the controlled-substance gate. */
  clinicControlled?: { drug_name: string; schedule: Schedule }[];
  /** B5: Edit item's historical names from item_changes. */
  pastNames?: string[];
  /** B5: Edit item's historical NDCs from item_changes. */
  pastNdcs?: string[];
}

const optionalMark = (
  <>
    {' '}
    <span className="pv-muted">{P.optional}</span>
  </>
);

const TEN_DIGITS = /^\d{10}$/;

/**
 * PVS-028a / PVS-028b Add item and Edit item (LAYOUT-028a §3, BRIEF-028b B1–B5). Add is two steps:
 * the product group, then the fields that group uses. Edit opens on the fields with the Product
 * group card first. The checks run after Save on the server, which answers with the error summary
 * in field order; the database checks the same rules again. The duplicate warning is a status line.
 */
export function ItemForm({
  itemId,
  initial,
  locations,
  others,
  clinicWindowDays,
  savedLabel,
  hasRecords,
  hasLots,
  pending,
  switchItem,
  today,
  backHref,
  initialStep,
  clinicControlled = [],
  pastNames = [],
  pastNdcs = [],
}: ItemFormProps) {
  const edit = !!itemId;
  const router = useRouter();
  // QA-028a D3: Add item preselects the only location.
  const [v, setV] = useState<ItemFormValues>(() =>
    edit
      ? initial
      : {
          ...initial,
          default_location: initialDefaultLocation(initial.default_location, locations),
        },
  );
  // A2: Add starts on step 1. The group step 2 was last built for (A2a clearing).
  const startOn2 = edit || (initialStep === 2 && isProductGroup(initial.product_group));
  const [step, setStep] = useState<1 | 2>(startOn2 ? 2 : 1);
  const [builtFor, setBuiltFor] = useState<ProductGroup | null>(
    !edit && startOn2 && isProductGroup(initial.product_group) ? initial.product_group : null,
  );
  const [cleared, setCleared] = useState<string | null>(null);
  const [stepErrors, setStepErrors] = useState<Record<string, string>>({});
  const [stepStamp, setStepStamp] = useState(0);
  const groupRadio = useRef<HTMLDivElement | null>(null);
  const ndcRef = useRef<HTMLInputElement>(null);
  const ndcBoxRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // A2c: the NDC note after a barcode commit, the dash-format pick, the source row's line.
  const [ndcNote, setNdcNote] = useState<NdcNoteState>({ kind: 'none' });
  const [pickDigits, setPickDigits] = useState<string | null>(null);
  const [pick, setPick] = useState<NdcPattern | null>(null);
  const [rowNotes, setRowNotes] = useState<Record<number, string>>({});
  // B4: NDC search-and-autofill dropdown & status announcement.
  const [ndcOpen, setNdcOpen] = useState(false);
  const [catalogNote, setCatalogNote] = useState<string | null>(null);
  // S1 and the into-Controlled-now confirms on Edit.
  const [blockedNote, setBlockedNote] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const switchButton = useRef<HTMLButtonElement>(null);
  const [confirm, setConfirm] = useState<0 | 1 | 2>(0);
  const confirmed = useRef(false);

  // B5: Mandatory controlled-substance pop-up gate when saving as a non-controlled item.
  const [gateMatch, setGateMatch] = useState<ControlledGateMatch | null>(null);
  const [gateSchedule, setGateSchedule] = useState<Schedule | ''>('');
  const [gateUpc, setGateUpc] = useState('');
  const [gateReason, setGateReason] = useState('');
  const [gateErrors, setGateErrors] = useState<Record<string, string>>({});
  const [gateStamp, setGateStamp] = useState(0);
  const [gateReportOpen, setGateReportOpen] = useState(false);
  const gateBypass = useRef(false);

  const [dup, setDup] = useState<string | null>(null);
  // QA-028a D1: a warning that appears while the pointer is down on Save is held until it's
  // released, so the layout can't move the button out from under the click. It never blocks.
  const gate = useMemo(() => createHoldGate<string | null>(setDup), []);
  const holdForSave = () => {
    gate.hold();
    const done = () => {
      window.removeEventListener('pointerup', done, true);
      window.removeEventListener('pointercancel', done, true);
      setTimeout(() => gate.release(), 0);
    };
    window.addEventListener('pointerup', done, true);
    window.addEventListener('pointercancel', done, true);
  };
  // QA-028a D9: the page heading takes focus when Add or Edit item opens (LAYOUT 4.5).
  const h1 = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    h1.current?.focus();
  }, []);
  const [delOpen, setDelOpen] = useState(false);
  const [state, onSubmit, saving] = useFormAction<ItemActionState>(saveItem, {});
  const errors = step === 1 ? stepErrors : (state.errors ?? {});

  // A refused 10-digit NDC opens the picker with its error (P5h), in NDC's place in the summary,
  // until the NDC is edited again.
  const [ndcEditedAt, setNdcEditedAt] = useState<number | undefined>(undefined);
  const refusedDigits =
    state.errors?.ndc_format && ndcEditedAt !== state.stamp && TEN_DIGITS.test(v.ndc.trim())
      ? v.ndc.trim()
      : null;
  const pickerDigits = pickDigits ?? refusedDigits;

  // Browser Back from step 2 behaves like Change group (values kept), §3.8.
  useEffect(() => {
    if (edit) return;
    const onPop = (e: PopStateEvent) => {
      const s = (e.state as { pvsStep?: number } | null)?.pvsStep === 2 ? 2 : 1;
      setStep(s);
      if (s === 1) requestAnimationFrame(() => groupRadio.current?.focus());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [edit]);

  // Close NDC suggestions listbox when clicking outside.
  useEffect(() => {
    if (!ndcOpen) return;
    const onDown = (e: MouseEvent) => {
      if (ndcBoxRef.current && !ndcBoxRef.current.contains(e.target as Node)) {
        setNdcOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [ndcOpen]);

  const set = <K extends keyof ItemFormValues>(k: K, val: ItemFormValues[K]) => {
    setV((p) => ({ ...p, [k]: val }));
    setCleared(null);
  };

  const group = isProductGroup(v.product_group) ? v.product_group : null;
  const drug = isDrugGroup(group);
  const controlled = isControlledGroup(group);
  const optionalMaker = group === 'not_medication' || group === 'perishables';
  const savedDrugNoMaker =
    edit && isDrugGroup(initial.product_group) && !initial.manufacturer.trim();
  const makerWarning = savedDrugNoMaker && drug && !v.manufacturer.trim() && !errors.manufacturer;
  // P5e: an older drug with no NDC (check 177).
  const ndcMissing =
    edit &&
    isDrugGroup(initial.product_group) &&
    !initial.ndc.trim() &&
    drug &&
    !v.ndc.trim() &&
    !errors.ndc;

  // R1 to R6: the Reason card is there when this change touches controlled status (never on Add),
  // and stays if the server asked for it.
  const reasonNeeded = edit && touchesControlled(initial, v);
  const showReason = reasonNeeded || !!errors.reason;
  const intoNow = edit && intoControlledNow(initial.product_group, !!hasRecords, v.product_group);

  const ndcMatches = useMemo(
    () => (drug && ndcOpen ? searchNdcCatalog(v.ndc, 8) : []),
    [drug, ndcOpen, v.ndc],
  );

  const checkDuplicateFor = (nextValues: ItemFormValues) =>
    gate.set(
      duplicateMessage(
        formLabel(nextValues),
        nextValues.manufacturer,
        findDuplicates(
          { label: formLabel(nextValues), manufacturer: nextValues.manufacturer },
          others,
        ),
      ),
    );

  const checkDuplicate = () => checkDuplicateFor(v);

  const takenRow =
    state.barcodeTaken !== undefined
      ? v.barcodes.findIndex((b) => b.trim() === state.barcodeTaken)
      : -1;

  // ---------------------------------------------------------------- steps (Add)
  const continueStep = () => {
    if (!group) {
      setStepErrors({ product_group: P.chooseProductGroup });
      setStepStamp(Date.now());
      return;
    }
    setStepErrors({});
    if (builtFor && builtFor !== group) {
      const r = changeAddGroup({ ...v, product_group: builtFor }, group);
      setV(r.values);
      setCleared(r.cleared ? P.groupChangedAdd(P.productGroups[group]) : null);
      if (!isDrugGroup(group)) {
        setNdcNote({ kind: 'none' });
        setPickDigits(null);
        setPick(null);
        setRowNotes({});
        setCatalogNote(null);
      }
    } else setCleared(null);
    setBuiltFor(group);
    setStep(2);
    window.history.pushState({ pvsStep: 2 }, '');
    requestAnimationFrame(() => (isDrugGroup(group) ? ndcRef : nameRef).current?.focus());
  };
  const changeGroup = () => {
    // Back to step 1 through history, so browser Forward and Back stay in step.
    if ((window.history.state as { pvsStep?: number } | null)?.pvsStep === 2) window.history.back();
    else {
      setStep(1);
      requestAnimationFrame(() => groupRadio.current?.focus());
    }
  };

  // ---------------------------------------------------------------- NDC (A2c + B4)
  const applyNdcCatalogEntry = (entry: NdcCatalogEntry) => {
    const targetGroup: ProductGroup =
      entry.schedule && !pending
        ? 'controlled_drug'
        : group && isDrugGroup(group)
          ? group
          : 'non_controlled_drug';
    const u = unitChoice(targetGroup, entry.unit);
    const nextValues: ItemFormValues = {
      ...v,
      product_group: targetGroup,
      ndc: entry.ndc,
      name: entry.name,
      strength: entry.strength,
      dosage_form: entry.dosage_form,
      manufacturer: entry.manufacturer,
      ...u,
      schedule: entry.schedule ?? v.schedule,
      units_per_container: entry.units_per_container
        ? String(entry.units_per_container)
        : v.units_per_container,
    };
    setV(nextValues);
    if (!edit) setBuiltFor(targetGroup);
    setCleared(null);
    setNdcOpen(false);
    setPickDigits(null);
    setPick(null);
    setNdcNote({ kind: 'none' });
    setNdcEditedAt(state.stamp);
    setCatalogNote(
      entry.schedule
        ? P.ndcCatalogFilledControlled(entry.ndc, entry.schedule)
        : P.ndcCatalogFilled(entry.ndc),
    );
    checkDuplicateFor(nextValues);
  };

  const typeNdc = (val: string) => {
    set('ndc', val);
    setNdcEditedAt(state.stamp);
    setNdcNote({ kind: 'none' });
    setCatalogNote(null);
    setPickDigits(null);
    setPick(null);
    setNdcOpen(true);
  };
  const blurNdc = () => {
    if (TEN_DIGITS.test(v.ndc.trim()) && pickDigits === null && ndcMatches.length === 0) {
      setPickDigits(v.ndc.trim());
    }
  };
  const fillFromBarcode = (digits: string, previous: string, row?: number) => {
    const cat = findNdcCatalogByDigits(digits);
    if (cat) {
      applyNdcCatalogEntry(cat);
      if (row !== undefined) setRowNotes({ [row]: P.barcodeNdcRead(cat.ndc) });
      return;
    }
    set('ndc', digits);
    setNdcNote({ kind: 'filled', previous });
    setPickDigits(digits);
    setPick(null);
    if (row !== undefined) setRowNotes({ [row]: P.barcodeNdcRead(digits) });
  };
  const lastRow = useRef<number | null>(null);
  const commitBarcode = (i: number, code: string) => {
    if (!drug) return;
    const r = ndcFromBarcode(code);
    const empty = !v.ndc.trim();
    lastRow.current = i;
    if (r.kind === 'ndc') {
      if (empty) fillFromBarcode(r.digits, '', i);
      else if (ndcDigits(v.ndc) !== r.digits) setNdcNote({ kind: 'differs', digits: r.digits });
      else setNdcNote({ kind: 'none' });
    } else if (r.kind === 'unreadable')
      setNdcNote(empty ? { kind: 'unreadable' } : { kind: 'none' });
    else setNdcNote(empty ? { kind: 'no_ndc' } : { kind: 'none' });
  };
  const undoFill = () => {
    if (ndcNote.kind !== 'filled') return;
    set('ndc', ndcNote.previous);
    setNdcNote({ kind: 'none' });
    setPickDigits(null);
    setPick(null);
    setRowNotes({});
    ndcRef.current?.focus();
  };

  // ---------------------------------------------------------------- group on Edit (A4, A4a)
  const chooseEditGroup = (g: ProductGroup) => {
    if (leavingControlledBlocked(initial.product_group, !!hasRecords, g)) {
      // Refused on the spot: back to Controlled drug, focus stays on that radio (check 139).
      setBlockedNote(true);
      set('product_group', 'controlled_drug');
      requestAnimationFrame(() => groupRadio.current?.focus());
      return;
    }
    setBlockedNote(false);
    // A kept unit that isn't on the new group's list shows as Other unit with Unit name filled
    // (LAYOUT-028a §3.8 A2a, applied to Edit too so the unit is never silently dropped).
    setV((p) => {
      const from = isProductGroup(p.product_group) ? p.product_group : null;
      if (from === g) return p;
      return { ...p, product_group: g, ...unitChoice(g, resolveUnit(from, p.unit, p.custom_unit)) };
    });
    setCleared(null);
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    // B5: Mandatory controlled-substance pop-up gate when saving as a non-controlled item.
    if (group !== 'controlled_drug' && !gateBypass.current) {
      if (!(edit && pending && initial.product_group === 'controlled_drug')) {
        const matched = matchControlledForGate({
          name: v.name,
          ndc: drug ? v.ndc : '',
          clinicControlled,
          pastNames,
          pastNdcs,
        });
        if (matched) {
          e.preventDefault();
          const initialSched = matched.schedule ?? (isSchedule(v.schedule) ? v.schedule : '');
          const initialUpc =
            v.units_per_container.trim() ||
            (matched.catalogEntry?.units_per_container
              ? String(matched.catalogEntry.units_per_container)
              : '');
          const formReason = String(new FormData(e.currentTarget).get('reason') ?? '');
          setGateSchedule(initialSched);
          setGateUpc(initialUpc);
          setGateReason(formReason);
          setGateErrors({});
          setGateMatch(matched);
          return;
        }
      }
    }
    gateBypass.current = false;

    if (intoNow && !confirmed.current) {
      // Into Controlled drug with history (check 145): confirm 1 and 2 first, when the form is
      // otherwise ready to save. With errors, the server answers as usual.
      const errs = validateItemForm(
        { ...v, product_group: v.product_group },
        {
          needsReason: reasonNeeded,
          reason: String(new FormData(e.currentTarget).get('reason') ?? ''),
        },
      );
      if (Object.keys(errs).length === 0) {
        e.preventDefault();
        setConfirm(1);
        return;
      }
    }
    confirmed.current = false;
    onSubmit(e);
  };

  const confirmGateSwitch = () => {
    if (!gateMatch) return;
    const currentUnit =
      resolveUnit(group, v.unit, v.custom_unit) || gateMatch.catalogEntry?.unit || '';
    const u = unitChoice('controlled_drug', currentUnit);
    const nextValues: ItemFormValues = {
      ...v,
      product_group: 'controlled_drug',
      ndc: v.ndc.trim() || gateMatch.catalogEntry?.ndc || '',
      name: v.name.trim() || gateMatch.catalogEntry?.name || '',
      strength: v.strength.trim() || gateMatch.catalogEntry?.strength || '',
      dosage_form: v.dosage_form.trim() || gateMatch.catalogEntry?.dosage_form || '',
      manufacturer: v.manufacturer.trim() || gateMatch.catalogEntry?.manufacturer || '',
      ...u,
      schedule: gateSchedule,
      units_per_container: gateUpc.trim(),
    };
    const errs = validateItemForm(nextValues, {
      needsReason: edit,
      reason: gateReason,
    });
    if (Object.keys(errs).length > 0) {
      setGateErrors(errs);
      setGateStamp(Date.now());
      return;
    }
    setGateErrors({});
    setV(nextValues);
    if (!edit) setBuiltFor('controlled_drug');
    setGateMatch(null);
    gateBypass.current = true;
    confirmed.current = true;
    requestAnimationFrame(() => {
      if (formRef.current && edit) {
        const reasonInput = formRef.current.elements.namedItem('reason') as HTMLInputElement | null;
        if (reasonInput) reasonInput.value = gateReason;
      }
      formRef.current?.requestSubmit();
    });
  };

  if (!edit && locations.length === 0) {
    return (
      <>
        <div>
          <Link href={backHref} className="btn btn-tertiary" style={{ paddingLeft: 0 }}>
            <Icon name="chevron-left" />
            {P.backToInventory}
          </Link>
        </div>
        <h1 tabIndex={-1} ref={h1}>
          {P.addItem}
        </h1>
        <section className="card pv-zero" aria-labelledby="h-nl">
          <span className="pv-empty-ico">
            <Icon name="info" size={28} />
          </span>
          <h2 className="font-h4" id="h-nl">
            {P.addLocationFirstTitle}
          </h2>
          <p className="muted">{P.addLocationFirstLine}</p>
          <Link href="/app/locations" className="btn btn-primary">
            {P.goToLocations}
          </Link>
        </section>
      </>
    );
  }

  const textField = (
    k: 'strength' | 'dosage_form',
    label: string,
    help: string,
    required: boolean,
  ) => (
    <Field
      name={k}
      label={
        <>
          {label}
          {required ? null : optionalMark}
        </>
      }
      help={help}
      error={errors[k]}
    >
      {({ id, describedBy }) => (
        <input
          id={id}
          name={k}
          className="input"
          value={v[k]}
          autoComplete="off"
          aria-required={required ? 'true' : undefined}
          aria-describedby={describedBy}
          aria-invalid={errors[k] ? true : undefined}
          onChange={(e) => set(k, e.target.value)}
          onBlur={checkDuplicate}
        />
      )}
    </Field>
  );

  const stepId = 'pv-step-line';
  return (
    <>
      <div>
        <Link href={backHref} className="btn btn-tertiary pv-back" style={{ paddingLeft: 0 }}>
          <Icon name="chevron-left" />
          {edit ? P.backToItem(savedLabel ?? '') : P.backToInventory}
        </Link>
      </div>
      <h1 tabIndex={-1} ref={h1} aria-describedby={edit ? undefined : stepId}>
        {edit ? P.editItem : P.addItem}
      </h1>
      {!edit ? <StepLine id={stepId} n={step} /> : null}

      {step === 1 ? (
        <div className="pv-form">
          <ErrorSummary errors={stepErrors} order={['product_group']} focusKey={stepStamp} />
          <GroupStep
            value={group}
            onChange={(g) => set('product_group', g)}
            error={stepErrors.product_group}
            radioRef={(el) => {
              groupRadio.current = el;
            }}
          />
          <div className="pv-foot">
            <Link href={backHref} className="btn btn-secondary">
              {P.cancel}
            </Link>
            <button type="button" className="btn btn-primary" onClick={continueStep}>
              {P.continue}
            </button>
          </div>
        </div>
      ) : (
        <form ref={formRef} className="pv-form" onSubmit={submit} noValidate>
          {itemId ? <input type="hidden" name="item_id" value={itemId} /> : null}
          <input type="hidden" name="needs_reason" value={reasonNeeded ? '1' : '0'} />
          <ErrorSummary errors={errors} order={[...ITEM_FIELD_ORDER]} focusKey={state.stamp} />
          {state.banner ? <Banner kind="error" title={state.banner} /> : null}

          {!edit && group ? (
            <>
              <GroupRow group={group} onChange={changeGroup} />
              <input type="hidden" name="product_group" value={group} />
              {cleared ? (
                <p className="preview-line" role="status">
                  <Icon name="info" size={18} />
                  <span>{cleared}</span>
                </p>
              ) : null}
            </>
          ) : null}

          {edit ? (
            <section className="card card-padded settings-card" aria-labelledby="h-group">
              <div className="settings-card-head">
                <h2 className="font-h4" id="h-group">
                  {P.productGroup}
                </h2>
              </div>
              {pending ? (
                <>
                  <dl className="summary-list">
                    <dt className="visually-hidden">{P.productGroup}</dt>
                    <dd>
                      <ProductGroupBadge group={initial.product_group as ProductGroup} />
                    </dd>
                  </dl>
                  <p className="help">
                    {P.pendingSwitchEditNote(P.productGroups[pending.to_group], pending.date)}
                  </p>
                  <input type="hidden" name="product_group" value={initial.product_group} />
                </>
              ) : (
                <>
                  <ProductGroupRadios
                    name="product_group"
                    value={group}
                    onChange={chooseEditGroup}
                    error={errors.product_group}
                    hideLegend
                    radioRef={(el) => {
                      groupRadio.current = el;
                    }}
                  />
                  {blockedNote ? (
                    <>
                      <p className="role-note" role="status">
                        <Icon name="info" size={18} />
                        <span>{P.leaveControlledBlocked}</span>
                      </p>
                      {switchItem && today ? (
                        <div>
                          <button
                            ref={switchButton}
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => setSwitchOpen(true)}
                          >
                            {P.scheduleSwitch}
                          </button>
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </>
              )}
            </section>
          ) : null}

          <section className="card card-padded settings-card" aria-labelledby="h-item">
            <div className="settings-card-head">
              <div>
                <h2 className="font-h4" id="h-item">
                  {P.itemSection}
                </h2>
                {drug ? <p className="settings-context muted">{P.drugDetailsNote}</p> : null}
              </div>
            </div>
            <div className="pv-fields">
              {drug ? (
                <div ref={ndcBoxRef} className="pv-ndc-box">
                  <Field
                    name="ndc"
                    label={P.ndc}
                    help={ndcMissing ? undefined : P.ndcHelp}
                    error={errors.ndc}
                  >
                    {({ id, describedBy }) => (
                      <>
                        <input
                          ref={ndcRef}
                          id={id}
                          name="ndc"
                          className="input"
                          value={v.ndc}
                          autoComplete="off"
                          spellCheck={false}
                          aria-required="true"
                          aria-describedby={describedBy}
                          aria-invalid={errors.ndc ? true : undefined}
                          onFocus={() => setNdcOpen(true)}
                          onChange={(e) => typeNdc(e.target.value)}
                          onBlur={blurNdc}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape' && ndcOpen) {
                              e.stopPropagation();
                              setNdcOpen(false);
                            }
                          }}
                        />
                        {ndcMatches.length > 0 ? (
                          <ul
                            role="listbox"
                            aria-label={P.ndcSuggestionsLabel}
                            className="pv-ndc-suggestions"
                          >
                            {ndcMatches.map((m) => {
                              const label = itemLabel({
                                name: m.name,
                                product_group: m.schedule
                                  ? 'controlled_drug'
                                  : 'non_controlled_drug',
                                strength: m.strength,
                                dosage_form: m.dosage_form,
                              });
                              return (
                                <li
                                  key={m.ndc}
                                  role="option"
                                  aria-selected={v.ndc.trim() === m.ndc}
                                >
                                  <button
                                    type="button"
                                    className="pv-ndc-suggestion-btn"
                                    onMouseDown={(ev) => {
                                      ev.preventDefault();
                                      applyNdcCatalogEntry(m);
                                    }}
                                    onClick={() => applyNdcCatalogEntry(m)}
                                  >
                                    <span className="pv-ndc-suggestion-main">
                                      {P.ndcSuggestionLine(label, m.manufacturer, m.ndc)}
                                    </span>
                                    {m.schedule ? (
                                      <span className="badge badge-brand">
                                        {P.schedule(m.schedule)}
                                      </span>
                                    ) : null}
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        ) : null}
                        <div role="status">
                          {catalogNote ? (
                            <p className="preview-line">
                              <Icon name="info" size={18} />
                              <span>{catalogNote}</span>
                            </p>
                          ) : null}
                          {ndcMissing ? (
                            <p className="pv-warn">
                              <Icon name="triangle-alert" size={18} />
                              <span>{P.ndcMissing}</span>
                            </p>
                          ) : null}
                        </div>
                      </>
                    )}
                  </Field>
                  <NdcFillNote
                    state={ndcNote}
                    onUndo={undoFill}
                    onUse={(digits) => fillFromBarcode(digits, v.ndc, lastRow.current ?? undefined)}
                  />
                  {pickerDigits ? (
                    <NdcFormatPicker
                      digits={pickerDigits}
                      chosen={pick}
                      error={errors.ndc_format}
                      onChoose={(p) => {
                        setPick(p);
                        setPickDigits(pickerDigits);
                        setV((x) => ({ ...x, ndc: formatNdc(pickerDigits, p) }));
                      }}
                    />
                  ) : null}
                </div>
              ) : (
                <input type="hidden" name="ndc" value={v.ndc} />
              )}
              <Field
                name="name"
                label={P.name}
                help={drug ? P.drugNameHelp : P.itemNameHelp}
                error={errors.name}
              >
                {({ id, describedBy }) => (
                  <>
                    <input
                      ref={nameRef}
                      id={id}
                      name="name"
                      className="input"
                      value={v.name}
                      autoComplete="off"
                      aria-required="true"
                      aria-describedby={describedBy}
                      aria-invalid={errors.name ? true : undefined}
                      onChange={(e) => set('name', e.target.value)}
                      onBlur={checkDuplicate}
                    />
                    <div role="status">
                      {dup ? (
                        <p className="pv-warn">
                          <Icon name="triangle-alert" size={18} />
                          <span>{dup}</span>
                        </p>
                      ) : null}
                    </div>
                  </>
                )}
              </Field>
              {drug ? (
                <>
                  {textField('strength', P.strength, P.strengthHelp, true)}
                  {textField('dosage_form', P.dosageForm, P.dosageFormHelp, true)}
                </>
              ) : (
                <>
                  <input type="hidden" name="strength" value={v.strength} />
                  <input type="hidden" name="dosage_form" value={v.dosage_form} />
                </>
              )}
              <Field
                name="manufacturer"
                label={
                  <>
                    {P.manufacturer}
                    {optionalMaker ? optionalMark : null}
                  </>
                }
                help={makerWarning ? undefined : P.manufacturerHelp}
                error={errors.manufacturer}
              >
                {({ id, describedBy }) => (
                  <>
                    <input
                      id={id}
                      name="manufacturer"
                      className="input"
                      value={v.manufacturer}
                      autoComplete="off"
                      aria-required={drug ? 'true' : undefined}
                      aria-describedby={describedBy}
                      aria-invalid={errors.manufacturer ? true : undefined}
                      onChange={(e) => set('manufacturer', e.target.value)}
                      onBlur={checkDuplicate}
                    />
                    <div role="status">
                      {makerWarning ? (
                        <p className="pv-warn">
                          <Icon name="triangle-alert" size={18} />
                          <span>{P.manufacturerMissing}</span>
                        </p>
                      ) : null}
                    </div>
                  </>
                )}
              </Field>
              <UnitPicker
                group={group}
                unit={v.unit}
                customUnit={v.custom_unit}
                onUnit={(u) => set('unit', u)}
                onCustomUnit={(u) => set('custom_unit', u)}
                errors={{ unit: errors.unit, custom_unit: errors.custom_unit }}
              />
              {controlled ? (
                <>
                  <SelectField
                    key={`schedule-${group}`}
                    name="schedule"
                    label={P.scheduleField}
                    error={errors.schedule}
                    placeholder=""
                    defaultValue={v.schedule}
                    options={SCHEDULES.map((x) => ({ value: x, label: P.schedule(x) }))}
                    onChange={(x) => set('schedule', x)}
                  />
                  <Field
                    name="units_per_container"
                    label={P.unitsPerContainer}
                    help={P.unitsPerContainerHelp}
                    error={errors.units_per_container}
                  >
                    {({ id, describedBy }) => (
                      <input
                        id={id}
                        name="units_per_container"
                        className="input"
                        value={v.units_per_container}
                        autoComplete="off"
                        aria-required="true"
                        aria-describedby={describedBy}
                        aria-invalid={errors.units_per_container ? true : undefined}
                        onChange={(e) => set('units_per_container', e.target.value)}
                      />
                    )}
                  </Field>
                </>
              ) : null}
            </div>
          </section>

          <section className="card card-padded settings-card" aria-labelledby="h-stock">
            <div className="settings-card-head">
              <h2 className="font-h4" id="h-stock">
                {P.stockSection}
              </h2>
            </div>
            <div className="pv-fields">
              <SelectField
                name="default_location"
                label={P.defaultLocation}
                help={P.defaultLocationHelp}
                error={errors.default_location}
                placeholder=""
                defaultValue={v.default_location}
                options={locations.map((l) => ({ value: l.id, label: l.name }))}
                onChange={(x) => set('default_location', x)}
              />
              <Field
                name="reorder_point"
                label={P.col.reorderPoint}
                help={P.reorderPointHelp}
                error={errors.reorder_point}
              >
                {({ id, describedBy }) => (
                  <input
                    id={id}
                    name="reorder_point"
                    className="input"
                    value={v.reorder_point}
                    autoComplete="off"
                    aria-required="true"
                    aria-describedby={describedBy}
                    aria-invalid={errors.reorder_point ? true : undefined}
                    onChange={(e) => set('reorder_point', e.target.value)}
                  />
                )}
              </Field>
              <Field
                name="warning_window_days"
                label={
                  <>
                    {P.warningWindow}
                    {optionalMark}
                  </>
                }
                help={P.windowHelpItem(clinicWindowDays)}
                error={errors.warning_window_days}
              >
                {({ id, describedBy }) => (
                  <div className="pv-suffix">
                    <input
                      id={id}
                      name="warning_window_days"
                      className="input"
                      value={v.warning_window_days}
                      autoComplete="off"
                      aria-describedby={describedBy}
                      aria-invalid={errors.warning_window_days ? true : undefined}
                      onChange={(e) => set('warning_window_days', e.target.value)}
                    />
                    <span aria-hidden="true">{P.daysSuffix}</span>
                  </div>
                )}
              </Field>
            </div>
          </section>

          <section className="card card-padded settings-card" aria-labelledby="h-bc">
            <div className="settings-card-head">
              <div>
                <h2 className="font-h4" id="h-bc">
                  {P.barcodes}
                  {optionalMark}
                </h2>
                <p className="settings-context muted">{P.barcodesHelp(formUnit(v))}</p>
              </div>
            </div>
            <Field name="item_scan" label={P.scanOrTypeTitle} help={P.scanOrTypeHelp}>
              {({ id, describedBy }) => (
                <input
                  id={id}
                  className="input"
                  aria-describedby={describedBy}
                  placeholder={P.scanBarcodePlaceholder}
                  autoComplete="off"
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    const code = (e.target as HTMLInputElement).value.trim();
                    if (!code) return;
                    const next = [...v.barcodes.filter((b) => b.trim()), code];
                    set('barcodes', next.length ? next : ['']);
                    commitBarcode(Math.max(0, next.length - 1), code);
                    (e.target as HTMLInputElement).value = '';
                  }}
                />
              )}
            </Field>
            <BarcodeList
              name="barcode"
              values={v.barcodes}
              onChange={(b) => set('barcodes', b)}
              error={errors.barcodes}
              errorRow={takenRow >= 0 ? takenRow : null}
              onCommit={commitBarcode}
              rowNotes={rowNotes}
            />
          </section>

          {showReason ? (
            <section className="card card-padded settings-card" aria-labelledby="h-reason">
              <div className="settings-card-head">
                <h2 className="font-h4" id="h-reason">
                  {P.reasonTitle}
                </h2>
              </div>
              <div className="pv-fields">
                <Field
                  name="reason"
                  label={P.reason}
                  help={P.reasonHelpControlled}
                  error={errors.reason}
                >
                  {({ id, describedBy }) => (
                    <input
                      id={id}
                      name="reason"
                      className="input"
                      defaultValue={gateReason}
                      autoComplete="off"
                      aria-required="true"
                      aria-describedby={describedBy}
                      aria-invalid={errors.reason ? true : undefined}
                    />
                  )}
                </Field>
              </div>
            </section>
          ) : edit && gateReason ? (
            <input type="hidden" name="reason" value={gateReason} />
          ) : null}

          {edit ? (
            <section className="card card-padded settings-card" aria-labelledby="h-del">
              <div className="settings-card-head">
                <h2 className="font-h4" id="h-del">
                  {P.deleteItem}
                </h2>
              </div>
              {hasRecords ? (
                <p className="muted">{P.deleteItemNo}</p>
              ) : (
                <>
                  <p className="muted">{P.deleteItemOk}</p>
                  <div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setDelOpen(true)}
                    >
                      {P.deleteItem}
                    </button>
                  </div>
                </>
              )}
            </section>
          ) : null}

          <p className="pv-ro">{edit ? P.auditNoteItem : P.addItemNote}</p>
          <div className="pv-foot" onPointerDownCapture={holdForSave}>
            <Link
              href={backHref}
              className="btn btn-secondary"
              aria-disabled={saving || undefined}
              onClick={(e) => {
                if (saving) e.preventDefault();
              }}
            >
              {P.cancel}
            </Link>
            <SubmitButton pending={saving}>{edit ? P.saveChanges : P.addItem}</SubmitButton>
          </div>
        </form>
      )}

      {itemId ? (
        <DeleteItemDialog
          open={delOpen}
          onClose={() => setDelOpen(false)}
          itemId={itemId}
          label={savedLabel ?? ''}
        />
      ) : null}

      {/* B5: Mandatory controlled-substance pop-up gate when saving as a non-controlled item */}
      {gateMatch ? (
        <SwitchDialog
          open={!gateReportOpen}
          onClose={() => setGateMatch(null)}
          title={P.controlledGateTitle}
          strong
          footer={
            <div className="switch-footer">
              <div className="dialog-actions">
                <button type="button" className="btn btn-primary" onClick={confirmGateSwitch}>
                  {edit ? P.controlledGateSwitchAndSave : P.controlledGateSwitchAndAdd}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setGateMatch(null)}
                >
                  {P.cancel}
                </button>
              </div>
              <div className="switch-links">
                <a
                  href={DEA_SCHEDULES_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-tertiary"
                >
                  {P.deaSchedulesLink}
                </a>
                <button
                  type="button"
                  className="btn btn-tertiary"
                  onClick={() => setGateReportOpen(true)}
                >
                  {P.reportIssue}
                </button>
              </div>
            </div>
          }
        >
          <div className="form-stack">
            <ErrorSummary errors={gateErrors} order={[...ITEM_FIELD_ORDER]} focusKey={gateStamp} />
            <p style={{ margin: 0 }}>
              {gateMatch.source === 'clinic_list'
                ? P.controlledGateClinicLead(
                    formLabel(v) || v.name.trim() || gateMatch.substance,
                    gateMatch.substance,
                    gateMatch.schedules,
                    group ? P.productGroups[group] : P.productGroups.non_controlled_drug,
                  )
                : gateMatch.source === 'ndc_catalog' && gateMatch.catalogEntry
                  ? P.controlledGateCatalogLead(
                      formLabel(v) || v.name.trim() || gateMatch.substance,
                      gateMatch.catalogEntry.ndc,
                      gateMatch.schedules,
                      group ? P.productGroups[group] : P.productGroups.non_controlled_drug,
                    )
                  : P.controlledGateFederalLead(
                      formLabel(v) || v.name.trim() || gateMatch.substance,
                      gateMatch.entry,
                      gateMatch.schedules,
                      group ? P.productGroups[group] : P.productGroups.non_controlled_drug,
                    )}
            </p>
            <p className="muted" style={{ margin: 0 }}>
              {P.controlledGateHowToSave}
            </p>
            {!drug || !v.ndc.trim() ? (
              <Field
                name="ndc"
                label={P.ndc}
                help={P.ndcHelp}
                error={gateErrors.ndc || gateErrors.ndc_format}
              >
                {({ id, describedBy }) => (
                  <input
                    id={id}
                    className="input"
                    value={v.ndc}
                    autoComplete="off"
                    aria-required="true"
                    aria-describedby={describedBy}
                    aria-invalid={gateErrors.ndc || gateErrors.ndc_format ? true : undefined}
                    onChange={(e) => set('ndc', e.target.value)}
                  />
                )}
              </Field>
            ) : null}
            {!drug || !v.strength.trim() ? (
              <Field
                name="strength"
                label={P.strength}
                help={P.strengthHelp}
                error={gateErrors.strength}
              >
                {({ id, describedBy }) => (
                  <input
                    id={id}
                    className="input"
                    value={v.strength}
                    autoComplete="off"
                    aria-required="true"
                    aria-describedby={describedBy}
                    aria-invalid={gateErrors.strength ? true : undefined}
                    onChange={(e) => set('strength', e.target.value)}
                  />
                )}
              </Field>
            ) : null}
            {!drug || !v.dosage_form.trim() ? (
              <Field
                name="dosage_form"
                label={P.dosageForm}
                help={P.dosageFormHelp}
                error={gateErrors.dosage_form}
              >
                {({ id, describedBy }) => (
                  <input
                    id={id}
                    className="input"
                    value={v.dosage_form}
                    autoComplete="off"
                    aria-required="true"
                    aria-describedby={describedBy}
                    aria-invalid={gateErrors.dosage_form ? true : undefined}
                    onChange={(e) => set('dosage_form', e.target.value)}
                  />
                )}
              </Field>
            ) : null}
            {!v.manufacturer.trim() ? (
              <Field
                name="manufacturer"
                label={P.manufacturer}
                help={P.manufacturerHelp}
                error={gateErrors.manufacturer}
              >
                {({ id, describedBy }) => (
                  <input
                    id={id}
                    className="input"
                    value={v.manufacturer}
                    autoComplete="off"
                    aria-required="true"
                    aria-describedby={describedBy}
                    aria-invalid={gateErrors.manufacturer ? true : undefined}
                    onChange={(e) => set('manufacturer', e.target.value)}
                  />
                )}
              </Field>
            ) : null}
            <SelectField
              name="schedule"
              label={P.scheduleField}
              error={gateErrors.schedule}
              placeholder=""
              defaultValue={gateSchedule}
              options={SCHEDULES.map((x) => ({ value: x, label: P.schedule(x) }))}
              onChange={(x) => setGateSchedule(isSchedule(x) ? x : '')}
            />
            <Field
              name="units_per_container"
              label={P.unitsPerContainer}
              help={P.unitsPerContainerHelp}
              error={gateErrors.units_per_container}
            >
              {({ id, describedBy }) => (
                <input
                  id={id}
                  className="input"
                  value={gateUpc}
                  autoComplete="off"
                  aria-required="true"
                  aria-describedby={describedBy}
                  aria-invalid={gateErrors.units_per_container ? true : undefined}
                  onChange={(e) => setGateUpc(e.target.value)}
                />
              )}
            </Field>
            {edit ? (
              <Field
                name="reason"
                label={P.reason}
                help={P.reasonHelpControlled}
                error={gateErrors.reason}
              >
                {({ id, describedBy }) => (
                  <input
                    id={id}
                    className="input"
                    value={gateReason}
                    autoComplete="off"
                    aria-required="true"
                    aria-describedby={describedBy}
                    aria-invalid={gateErrors.reason ? true : undefined}
                    onChange={(e) => setGateReason(e.target.value)}
                  />
                )}
              </Field>
            ) : null}
          </div>
        </SwitchDialog>
      ) : null}

      {gateMatch && gateReportOpen ? (
        <GateReportDialog
          open={gateReportOpen}
          onClose={() => setGateReportOpen(false)}
          itemId={itemId}
          itemLabelText={formLabel(v) || v.name.trim() || gateMatch.substance}
          ndc={v.ndc}
          match={`${gateMatch.substance}${gateMatch.schedule ? ` (Schedule ${gateMatch.schedule})` : ''}`}
        />
      ) : null}

      {/* A4a, check 145: into Controlled drug now, confirm 1 ("now") then confirm 2. */}
      {edit ? (
        <>
          <SwitchDialog
            open={confirm === 1}
            onClose={() => setConfirm(0)}
            title={P.switchIntoTitle(savedLabel ?? '')}
            strong
            footer={
              <>
                <button type="button" className="btn btn-primary" onClick={() => setConfirm(2)}>
                  {P.continue}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setConfirm(0)}>
                  {P.cancel}
                </button>
              </>
            }
          >
            <ul className="what-happens">
              <li>{P.switchInto.whenNow}</li>
              {hasLots ? <li>{P.switchInto.log}</li> : null}
              <li>{P.switchInto.access}</li>
              <li>{P.switchInto.reason}</li>
              <li>{P.switchInto.kept}</li>
              <li>{P.switchInto.leave}</li>
            </ul>
          </SwitchDialog>
          <SwitchDialog
            open={confirm === 2}
            onClose={() => setConfirm(0)}
            title={P.switchConfirmTitle}
            strong
            footer={
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setConfirm(0);
                    confirmed.current = true;
                    formRef.current?.requestSubmit();
                  }}
                >
                  {P.switchNowConfirm}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setConfirm(0)}>
                  {P.cancel}
                </button>
              </>
            }
          >
            <p style={{ margin: 0 }}>{P.switchIntoConfirmNow(savedLabel ?? '')}</p>
          </SwitchDialog>
        </>
      ) : null}

      {switchItem && today && switchOpen ? (
        <ScheduleSwitch
          item={switchItem}
          today={today}
          onClose={() => {
            setSwitchOpen(false);
            const el = switchButton.current;
            requestAnimationFrame(() => {
              if (el && el.isConnected) el.focus();
            });
          }}
          onDone={(ok) => {
            setSwitchOpen(false);
            setBlockedNote(false);
            if (ok.status === 'done') {
              const q = new URLSearchParams({ saved: 'switch_done', to: ok.to, date: ok.date });
              router.push(`/app/inventory/${switchItem.id}?${q}`);
            } else {
              // Only the switch is saved; the typed values stay and the group card turns
              // read-only with S20 (§3.10).
              router.refresh();
            }
          }}
        />
      ) : null}
    </>
  );
}

function GateReportDialog({
  open,
  onClose,
  itemId,
  itemLabelText,
  ndc,
  match,
}: {
  open: boolean;
  onClose: () => void;
  itemId?: string;
  itemLabelText: string;
  ndc: string;
  match: string;
}) {
  const [state, onSubmit, pending] = useFormAction<ReportState>(sendReport, {});
  return (
    <SwitchDialog
      open={open}
      onClose={onClose}
      title={P.reportIssueTitle}
      footer={
        <>
          <SubmitButton pending={pending} form="pv-gate-report-form">
            {P.sendReport}
          </SubmitButton>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {P.cancel}
          </button>
        </>
      }
    >
      <form id="pv-gate-report-form" className="form-stack" onSubmit={onSubmit} noValidate>
        <ErrorSummary errors={state.errors ?? {}} order={['details']} focusKey={state.stamp} />
        {state.failed ? <Banner kind="error" title={P.reportSendFailed} /> : null}
        <input type="hidden" name="item_id" value={itemId ?? 'new'} />
        <input type="hidden" name="item_label" value={itemLabelText} />
        <input type="hidden" name="ndc" value={ndc} />
        <input type="hidden" name="match" value={match} />
        <p style={{ margin: 0 }}>{P.reportHelp}</p>
        <p className="muted" style={{ margin: 0 }}>
          {P.reportIncludes}
        </p>
        <Field name="details" label={P.reportDetailsLabel} error={state.errors?.details}>
          {({ id, describedBy }) => (
            <textarea
              id={id}
              name="details"
              className="input"
              rows={3}
              aria-required="true"
              aria-describedby={describedBy}
              aria-invalid={state.errors?.details ? true : undefined}
            />
          )}
        </Field>
      </form>
    </SwitchDialog>
  );
}

/** R4: a confirmation for an item that was never used. Buttons: Delete item, Cancel. */
function DeleteItemDialog({
  open,
  onClose,
  itemId,
  label,
}: {
  open: boolean;
  onClose: () => void;
  itemId: string;
  label: string;
}) {
  const [state, onSubmit, pending] = useFormAction<ItemActionState>(deleteItem, {});
  return (
    <Dialog open={open} onClose={onClose} title={P.deleteItemTitle(label)}>
      <form className="form-stack" onSubmit={onSubmit} noValidate>
        {state.banner ? <Banner kind="error" title={state.banner} /> : null}
        <input type="hidden" name="item_id" value={itemId} />
        <div className="dialog-actions">
          <SubmitButton pending={pending} kind="destructive">
            {P.deleteItem}
          </SubmitButton>
          <CancelButton onClick={onClose} />
        </div>
      </form>
    </Dialog>
  );
}
