'use client';

import {
  DEA_SCHEDULES_URL,
  federalEntry,
  federalView,
  formatDisplayDate,
  formatTypedDate,
  P,
  SCHEDULES,
  SWITCH_FIELD_ORDER,
  SWITCH_OUT_TARGETS,
  switchDateBounds,
  validateSwitchForm,
  type FederalResult,
  type IsoDate,
  type ProductGroup,
} from '@pvs/shared';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import {
  federalCheck,
  scheduleSwitch,
  sendReport,
  type ReportState,
  type SwitchActionState,
} from '@/app/app/(shell)/inventory/switchActions';
import { DateField } from './DatePicker';
import { ErrorSummary, Field, SubmitButton } from './forms';
import { ProductGroupRadios } from './ProductGroupRadios';
import { SwitchDialog } from './SwitchDialog';
import { Banner, Icon } from './ui';

export interface SwitchItem {
  id: string;
  label: string;
  group: ProductGroup;
  ndc: string | null;
  strength: string | null;
  dosage_form: string | null;
  schedule: string | null;
  units_per_container: number | null;
  hasLots: boolean;
}

type Step = 'warning' | 'a' | 'confirm1' | 'confirm2' | null;

const EMPTY = {
  to: '',
  date: '',
  reason: '',
  schedule: '',
  strength: '',
  dosage_form: '',
  units_per_container: '',
};

/**
 * PVS-028a addendum A4b (LAYOUT-028a §3.11). Out of Controlled drug: the warning, Dialog A, then
 * confirm 2. Into Controlled drug: Dialog A, confirm 1, confirm 2. Cancel at any step discards it
 * all and returns focus to the trigger. The database decides (schedule_switch). The caller mounts
 * it only while a switch is being scheduled, so every open starts fresh.
 */
export function ScheduleSwitch({
  item,
  today,
  onClose,
  onDone,
}: {
  item: SwitchItem;
  today: IsoDate;
  onClose: () => void;
  onDone: (ok: NonNullable<SwitchActionState['ok']>) => void;
}) {
  const out = item.group === 'controlled_drug';
  // Mounted only while open, so every open starts fresh (Cancel discards everything).
  const [step, setStep] = useState<Step>(out ? 'warning' : 'a');
  const [v, setV] = useState(() => ({
    ...EMPTY,
    strength: item.strength ?? '',
    dosage_form: item.dosage_form ?? '',
    schedule: item.schedule ?? '',
    units_per_container: item.units_per_container ? String(item.units_per_container) : '',
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [stamp, setStamp] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  const [fed, setFed] = useState<FederalResult | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportSent, setReportSent] = useState(false);
  const formId = useId();

  const fetchCheck = () =>
    federalCheck(item.id)
      .then(setFed)
      .catch(() => setFed({ kind: 'unavailable' }));
  const runCheck = () => {
    setFed(null);
    void fetchCheck();
  };
  useEffect(() => {
    if (out) void fetchCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cancel = () => {
    setStep(null);
    onClose();
  };
  const set = (k: keyof typeof EMPTY, val: string) => setV((p) => ({ ...p, [k]: val }));

  const view = out && fed ? federalView(fed, item.label) : null;
  const exemption = !!view?.exemption;
  const blocked = out && (!fed || !view?.canContinue);
  const showRest = !out || (!!v.to && !!view?.canContinue);
  const parsedDate = validateSwitchForm(v, { from: item.group, today, exemption }).date;
  const isToday = parsedDate === today;
  const dateShown = parsedDate ? formatDisplayDate(parsedDate) : '';
  const toName = out
    ? v.to
      ? P.productGroups[v.to as ProductGroup]
      : ''
    : P.productGroups.controlled_drug;

  const continueA = () => {
    const r = validateSwitchForm(v, { from: item.group, today, exemption });
    if (out && !v.to) r.errors.switch_to = P.chooseProductGroup;
    if (Object.keys(r.errors).length) {
      setErrors(r.errors);
      setStamp(Date.now());
      return;
    }
    setErrors({});
    setStep(out ? 'confirm2' : 'confirm1');
  };

  const [pending, start] = useTransition();
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    start(async () => {
      const res: SwitchActionState = await scheduleSwitch({}, data);
      if (res.ok) {
        setStep(null);
        onDone(res.ok);
        return;
      }
      // Refused: back to Dialog A with the server's field errors or the banner.
      setErrors(res.errors ?? {});
      setBanner(res.banner ?? null);
      setStamp(Date.now());
      setStep('a');
      if (out) runCheck();
    });
  };

  const hidden = (
    <>
      <input type="hidden" name="item_id" value={item.id} />
      <input type="hidden" name="from" value={item.group} />
      <input type="hidden" name="switch_to" value={v.to} />
      <input type="hidden" name="switch_date" value={v.date} />
      <input type="hidden" name="reason" value={v.reason} />
      <input type="hidden" name="exemption" value={exemption ? '1' : '0'} />
      {!out ? (
        <>
          <input type="hidden" name="schedule" value={v.schedule} />
          <input type="hidden" name="strength" value={v.strength} />
          <input type="hidden" name="dosage_form" value={v.dosage_form} />
          <input type="hidden" name="units_per_container" value={v.units_per_container} />
        </>
      ) : null}
    </>
  );

  const entry = fed ? federalEntry(fed) : null;
  const toGroup = v.to as ProductGroup;

  return (
    <>
      {/* The warning, out of Controlled drug (P2): no fields, a strong confirm. */}
      <SwitchDialog
        open={step === 'warning'}
        onClose={cancel}
        title={P.switchOutTitle(item.label)}
        strong
        footer={
          <>
            <button type="button" className="btn btn-primary" onClick={() => setStep('a')}>
              {P.continue}
            </button>
            <button type="button" className="btn btn-secondary" onClick={cancel}>
              {P.cancel}
            </button>
          </>
        }
      >
        <ul className="what-happens">
          <li>{P.switchOutWarn.date}</li>
          <li>{P.switchOutWarn.log}</li>
          <li>{P.switchOutWarn.kept}</li>
          <li>{P.switchOutWarn.check}</li>
        </ul>
      </SwitchDialog>

      {/* Dialog A, the fields (S3 to S10, S21 to S24, O1 to O4). */}
      <SwitchDialog
        open={step === 'a'}
        onClose={cancel}
        title={P.scheduleSwitchTitle}
        footer={
          <>
            <button
              type="button"
              className="btn btn-primary"
              disabled={blocked}
              onClick={continueA}
            >
              {P.continue}
            </button>
            <button type="button" className="btn btn-secondary" onClick={cancel}>
              {P.cancel}
            </button>
          </>
        }
      >
        <ErrorSummary errors={errors} order={[...SWITCH_FIELD_ORDER]} focusKey={stamp} />
        {banner ? <Banner kind="error" title={banner} /> : null}
        {reportSent ? <Banner kind="success" title={P.saved.reportSent} focus /> : null}
        <p className="muted" style={{ margin: 0 }}>
          {item.label}
        </p>
        {out ? (
          <ProductGroupRadios
            name="switch_to"
            legend={P.switchTo}
            options={SWITCH_OUT_TARGETS}
            value={v.to ? (v.to as ProductGroup) : null}
            onChange={(g) => set('to', g)}
            error={errors.switch_to}
          />
        ) : (
          <dl className="summary-list" style={{ margin: 0 }}>
            <dt>{P.switchTo}</dt>
            <dd>{P.productGroups.controlled_drug}</dd>
          </dl>
        )}
        {out && v.to ? (
          <section aria-labelledby={`${formId}-fed`} className="pv-fedlines">
            <h3 className="font-h4" id={`${formId}-fed`} style={{ margin: 0 }}>
              {P.federalCheckTitle}
            </h3>
            {!fed ? (
              <p className="muted" role="status">
                {P.loading}
              </p>
            ) : view ? (
              <FederalPanel
                view={view}
                onTryAgain={runCheck}
                onReport={() => setReportOpen(true)}
              />
            ) : null}
            {fed ? <p className="help">{P.federalListNote}</p> : null}
          </section>
        ) : null}
        {showRest ? (
          <>
            <DateField
              name="switch_date"
              className="pv-datefield"
              label={P.switchDate}
              help={P.switchDateHelp}
              chooseName={P.chooseSwitchDate}
              chooseNameSelected={P.chooseSwitchDateSelected}
              value={v.date}
              onChange={(t) => set('date', t)}
              error={errors.switch_date}
              bounds={switchDateBounds(today)}
              today={today}
              after={
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => set('date', formatTypedDate(today))}
                >
                  {P.switchDateToday}
                </button>
              }
            />
            {!out ? (
              <>
                <Field name="schedule" label={P.scheduleField} error={errors.schedule}>
                  {({ id, describedBy }) => (
                    <select
                      id={id}
                      className="select"
                      value={v.schedule}
                      aria-required="true"
                      aria-describedby={describedBy}
                      aria-invalid={errors.schedule ? true : undefined}
                      onChange={(e) => set('schedule', e.target.value)}
                    >
                      <option value="" disabled />
                      {SCHEDULES.map((x) => (
                        <option key={x} value={x}>
                          {P.schedule(x)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <TextInput
                  name="strength"
                  label={P.strength}
                  help={P.strengthHelp}
                  v={v}
                  set={set}
                  errors={errors}
                />
                <TextInput
                  name="dosage_form"
                  label={P.dosageForm}
                  help={P.dosageFormHelp}
                  v={v}
                  set={set}
                  errors={errors}
                />
                <TextInput
                  name="units_per_container"
                  label={P.unitsPerContainer}
                  help={P.unitsPerContainerHelp}
                  v={v}
                  set={set}
                  errors={errors}
                />
              </>
            ) : null}
            <Field
              name="reason"
              label={exemption ? P.exemptionReason : P.reason}
              help={exemption ? P.exemptionReasonHelp : P.reasonHelpSwitch}
              error={errors.reason}
            >
              {({ id, describedBy }) => (
                <input
                  id={id}
                  className="input"
                  value={v.reason}
                  autoComplete="off"
                  aria-required="true"
                  aria-describedby={describedBy}
                  aria-invalid={errors.reason ? true : undefined}
                  onChange={(e) => set('reason', e.target.value)}
                />
              )}
            </Field>
          </>
        ) : null}
      </SwitchDialog>

      {/* Confirm 1, into Controlled drug only (S11, S12). */}
      <SwitchDialog
        open={step === 'confirm1'}
        onClose={cancel}
        title={P.switchIntoTitle(item.label)}
        strong
        footer={
          <>
            <button type="button" className="btn btn-primary" onClick={() => setStep('confirm2')}>
              {P.continue}
            </button>
            <button type="button" className="btn btn-secondary" onClick={cancel}>
              {P.cancel}
            </button>
          </>
        }
      >
        <ul className="what-happens">
          <li>{isToday ? P.switchInto.whenNow : P.switchInto.when(dateShown)}</li>
          {item.hasLots ? <li>{P.switchInto.log}</li> : null}
          <li>{P.switchInto.access}</li>
          <li>{P.switchInto.reason}</li>
          <li>{P.switchInto.kept}</li>
          <li>{P.switchInto.leave}</li>
        </ul>
      </SwitchDialog>

      {/* Confirm 2, final (S16 to S19, O5, O6). */}
      <SwitchDialog
        open={step === 'confirm2'}
        onClose={cancel}
        title={P.switchConfirmTitle}
        strong
        footer={
          <>
            <SubmitButton pending={pending} form={formId}>
              {isToday ? P.switchNowConfirm : P.scheduleSwitchConfirm}
            </SubmitButton>
            <button type="button" className="btn btn-secondary" onClick={cancel}>
              {P.cancel}
            </button>
          </>
        }
      >
        <form id={formId} onSubmit={onSubmit} noValidate className="form-stack">
          {hidden}
          <p style={{ margin: 0 }}>
            {!out
              ? isToday
                ? P.switchIntoConfirmNow(item.label)
                : P.switchIntoConfirm(item.label, dateShown)
              : exemption
                ? isToday
                  ? P.switchOutConfirmExemptNow(item.label, toName)
                  : P.switchOutConfirmExempt(item.label, toName, dateShown)
                : isToday
                  ? P.switchOutConfirmNow(item.label, toName)
                  : P.switchOutConfirm(item.label, toName, dateShown)}
          </p>
          {out ? (
            <ul className="what-happens">
              <li>
                {toGroup === 'non_controlled_drug'
                  ? P.switchOut.accessDrug
                  : P.switchOut.accessOther}
              </li>
              <li>{P.switchOut.reason}</li>
              {exemption && entry ? (
                <>
                  <li>{P.switchOut.exemption(entry)}</li>
                  <li>{P.switchOut.exemptionLogged}</li>
                </>
              ) : null}
            </ul>
          ) : null}
        </form>
      </SwitchDialog>

      <ReportDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        onSent={() => {
          setReportOpen(false);
          setReportSent(true);
        }}
        item={item}
        rowId={fed && 'row_id' in fed ? fed.row_id : ''}
      />
    </>
  );
}

function TextInput({
  name,
  label,
  help,
  v,
  set,
  errors,
}: {
  name: 'strength' | 'dosage_form' | 'units_per_container';
  label: string;
  help?: string;
  v: typeof EMPTY;
  set: (k: keyof typeof EMPTY, val: string) => void;
  errors: Record<string, string>;
}) {
  return (
    <Field name={name} label={label} help={help} error={errors[name]}>
      {({ id, describedBy }) => (
        <input
          id={id}
          className="input"
          value={v[name]}
          autoComplete="off"
          aria-required="true"
          aria-describedby={describedBy}
          aria-invalid={errors[name] ? true : undefined}
          onChange={(e) => set(name, e.target.value)}
        />
      )}
    </Field>
  );
}

/** The result of the Federal list check (§3.11 item 3; rulings 16:09 and 16:18 CT). */
function FederalPanel({
  view,
  onTryAgain,
  onReport,
}: {
  view: ReturnType<typeof federalView>;
  onTryAgain: () => void;
  onReport: () => void;
}) {
  const [first, ...rest] = view.lines;
  return (
    <div className={`banner banner-${view.tone}`} role={view.tone === 'error' ? 'alert' : 'status'}>
      <Icon name={view.tone === 'error' ? 'octagon-alert' : 'info'} />
      <div className="pv-fedlines">
        <p className="banner-title">{view.title ?? first}</p>
        {(view.title ? view.lines : rest).map((l) => (
          <p key={l} className="font-small">
            {l}
          </p>
        ))}
        {view.blockLinks ? (
          <div className="pv-linkrow font-small">
            <a href={DEA_SCHEDULES_URL} target="_blank" rel="noopener">
              {P.federalDeaLink} {P.opensNewTab}
            </a>
            <button type="button" className="btn btn-tertiary" onClick={onReport}>
              {P.reportIssue}
            </button>
          </div>
        ) : null}
        {view.tryAgain ? (
          <div>
            <button type="button" className="btn btn-secondary" onClick={onTryAgain}>
              {P.tryAgain}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Report an issue (P4d to P4g): stacked over Dialog A. Fails safely while no inbox is set. */
function ReportDialog({
  open,
  onClose,
  onSent,
  item,
  rowId,
}: {
  open: boolean;
  onClose: () => void;
  onSent: () => void;
  item: SwitchItem;
  rowId: string;
}) {
  const formId = useId();
  const [details, setDetails] = useState('');
  const [state, setState] = useState<ReportState>({});
  const [pending, start] = useTransition();
  const failRef = useRef<HTMLDivElement>(null);
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    start(async () => {
      const res = await sendReport({}, data);
      setState(res);
      if (res.sent) {
        setDetails('');
        onSent();
      } else if (res.failed) requestAnimationFrame(() => failRef.current?.focus());
    });
  };
  const close = () => {
    setDetails('');
    setState({});
    onClose();
  };
  return (
    <SwitchDialog
      open={open}
      onClose={close}
      title={P.reportIssueTitle}
      footer={
        <>
          <SubmitButton pending={pending} form={formId} busyLabel={P.sending}>
            {P.sendReport}
          </SubmitButton>
          <button type="button" className="btn btn-secondary" onClick={close}>
            {P.cancel}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="form-stack">
        <ErrorSummary errors={state.errors ?? {}} order={['details']} focusKey={state.stamp} />
        {state.failed && !state.errors ? (
          <div ref={failRef} tabIndex={-1}>
            <Banner kind="error" title={P.reportSendFailed} />
          </div>
        ) : null}
        <input type="hidden" name="item_id" value={item.id} />
        <input type="hidden" name="label" value={item.label} />
        <input type="hidden" name="ndc" value={item.ndc ?? ''} />
        <input type="hidden" name="row_id" value={rowId} />
        <Field
          name="details"
          label={P.reportIssueDetails}
          help={P.reportIssueHelp}
          error={state.errors?.details}
        >
          {({ id, describedBy }) => (
            <textarea
              id={id}
              name="details"
              className="input"
              rows={4}
              value={details}
              aria-required="true"
              aria-describedby={describedBy}
              aria-invalid={state.errors?.details ? true : undefined}
              onChange={(e) => setDetails(e.target.value)}
            />
          )}
        </Field>
        <p className="help" style={{ margin: 0 }}>
          {P.reportIssueIncludes}
        </p>
      </form>
    </SwitchDialog>
  );
}
