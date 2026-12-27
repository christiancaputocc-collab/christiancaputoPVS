'use client';

import { P, ROLE_LABELS, type Role, type UnifiedReportKind } from '@pvs/shared';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import {
  sendAppReport,
  sendRating,
  type ReportState,
} from '@/app/app/(shell)/inventory/switchActions';
import { SwitchDialog } from './SwitchDialog';
import { ErrorSummary, Field, SubmitButton, useFormAction } from './forms';
import { Banner } from './ui';

/**
 * PVS-033 (BRIEF-033): the unified form opened by both "Something's wrong" (visible shell button)
 * and "Report an issue" (Account menu). `kind` records which entry opened it.
 */
export function UnifiedReportDialog({
  open,
  onClose,
  kind,
  screen,
  clinicName,
  role,
}: {
  open: boolean;
  onClose: () => void;
  kind: UnifiedReportKind;
  screen: string;
  clinicName: string;
  role: Role;
}) {
  const formId = useId();
  const [state, onSubmit, pending] = useFormAction<ReportState>(sendAppReport, {});
  const done = state.sent;
  return (
    <SwitchDialog
      open={open}
      onClose={onClose}
      title={P.reportIssueTitle}
      footer={
        done ? (
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {P.close}
          </button>
        ) : (
          <>
            <SubmitButton pending={pending} form={formId} busyLabel={P.sending}>
              {P.sendReport}
            </SubmitButton>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              {P.cancel}
            </button>
          </>
        )
      }
    >
      {done ? (
        <Banner kind="success" title={P.saved.appReportSent} focus />
      ) : (
        <form id={formId} className="form-stack" onSubmit={onSubmit} noValidate>
          <ErrorSummary errors={state.errors ?? {}} order={['details']} focusKey={state.stamp} />
          {state.failed ? <Banner kind="error" title={P.reportSendFailed} /> : null}
          <input type="hidden" name="screen" value={screen} />
          <input type="hidden" name="kind" value={kind} />
          <p style={{ margin: 0 }}>{P.appReportHelp}</p>
          <p className="muted" style={{ margin: 0 }} data-privacy-reminder="true">
            {P.reportPrivacyReminder}
          </p>
          <p className="muted" style={{ margin: 0 }}>
            {P.appReportIncludes(screen, clinicName, ROLE_LABELS[role])}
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
      )}
    </SwitchDialog>
  );
}

/** Visible "Something's wrong" button in the signed-in desktop shell, for every role. */
export function SomethingWrongButton({ clinicName, role }: { clinicName: string; role: Role }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  return (
    <>
      <button
        type="button"
        className="btn-inverse-link something-wrong"
        onClick={() => setOpen(true)}
      >
        {P.somethingWrong}
      </button>
      <UnifiedReportDialog
        key={open ? 'open' : 'closed'}
        open={open}
        onClose={() => setOpen(false)}
        kind="something_wrong"
        screen={pathname ?? '/app/inventory'}
        clinicName={clinicName}
        role={role}
      />
    </>
  );
}

/**
 * PVS-033B: a counter that goes up whenever in-flight rating responses stop belonging to what is
 * on screen (screen change, dialog close). A request keeps the value it started with and applies
 * its result only while that value is still current.
 */
export function createRatingGuard() {
  let generation = 0;
  return {
    start: () => generation,
    invalidate: () => {
      generation += 1;
    },
    isCurrent: (started: number) => started === generation,
  };
}

/**
 * PVS-033: subtle thumbs rating for the current screen. Thumbs up saves a positive rating
 * (database only). Thumbs down opens the short low-rating ticket prompt.
 */
export function ScreenRating() {
  const pathname = usePathname() ?? '/app/inventory';
  const [state, setState] = useState<ReportState>({});
  const [downOpen, setDownOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ratedPath, setRatedPath] = useState(pathname);
  // PVS-033B: ScreenRating stays mounted across route changes, so a response is tied to the
  // screen that started it. A new screen invalidates older requests and starts idle.
  const [guard] = useState(createRatingGuard);
  if (ratedPath !== pathname) {
    // Adjust state during render when the screen changes, so the new screen never paints the
    // previous screen's result or its disabled thumbs up.
    guard.invalidate();
    setRatedPath(pathname);
    setState({});
    setDownOpen(false);
    setBusy(false);
  }
  const up = async () => {
    if (busy) return;
    const started = guard.start();
    setBusy(true);
    const data = new FormData();
    data.set('rating', 'up');
    data.set('screen', pathname);
    try {
      const res = await sendRating({}, data);
      if (guard.isCurrent(started)) setState(res);
    } finally {
      if (guard.isCurrent(started)) setBusy(false);
    }
  };
  return (
    <div className="screen-rating" role="group" aria-label={P.screenRatingLabel}>
      <button
        type="button"
        className="btn btn-tertiary screen-rating-button"
        aria-label={P.thumbsUp}
        disabled={busy}
        onClick={up}
      >
        <ThumbIcon down={false} />
        <span>{P.thumbsUp}</span>
      </button>
      <button
        type="button"
        className="btn btn-tertiary screen-rating-button"
        aria-label={P.thumbsDown}
        onClick={() => setDownOpen(true)}
      >
        <ThumbIcon down />
        <span>{P.thumbsDown}</span>
      </button>
      {state.sent ? (
        <span className="muted font-small" role="status">
          {P.saved.appReportSent}
        </span>
      ) : null}
      {state.failed ? (
        <span className="font-small" role="alert">
          {P.reportSendFailed}
        </span>
      ) : null}
      <LowRatingDialog
        key={downOpen ? 'open' : 'closed'}
        open={downOpen}
        screen={pathname}
        guard={guard}
        onClose={() => setDownOpen(false)}
        onSent={() => {
          setDownOpen(false);
          setState({ sent: true });
        }}
      />
    </div>
  );
}

function LowRatingDialog({
  open,
  screen,
  guard,
  onClose,
  onSent,
}: {
  open: boolean;
  screen: string;
  guard: ReturnType<typeof createRatingGuard>;
  onClose: () => void;
  onSent: () => void;
}) {
  const formId = useId();
  const [state, setState] = useState<ReportState>({});
  const [pending, setPending] = useState(false);
  // PVS-033B: each submit belongs to this dialog opening. Closing, cancelling, dismissing,
  // unmounting, or a screen change ends it, so a late response is dropped.
  const [session] = useState(createRatingGuard);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      session.invalidate();
    };
  }, [session]);
  const close = () => {
    session.invalidate();
    onClose();
  };
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const started = session.start();
    const startedScreen = guard.start();
    const current = () =>
      mounted.current && session.isCurrent(started) && guard.isCurrent(startedScreen);
    setPending(true);
    try {
      const res = await sendRating({}, data);
      if (!current()) return;
      setState(res);
      if (res.sent) onSent();
    } finally {
      if (current()) setPending(false);
    }
  };
  return (
    <SwitchDialog
      open={open}
      onClose={close}
      title={P.lowRatingPrompt}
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
      <form id={formId} className="form-stack" onSubmit={submit} noValidate>
        {state.failed ? <Banner kind="error" title={P.reportSendFailed} /> : null}
        <input type="hidden" name="rating" value="down" />
        <input type="hidden" name="screen" value={screen} />
        <p className="muted" style={{ margin: 0 }} data-privacy-reminder="true">
          {P.reportPrivacyReminder}
        </p>
        <Field name="details" label={P.lowRatingPrompt}>
          {({ id, describedBy }) => (
            <textarea
              id={id}
              name="details"
              className="input"
              rows={3}
              aria-describedby={describedBy}
            />
          )}
        </Field>
      </form>
    </SwitchDialog>
  );
}

/** Lucide thumbs-up / thumbs-down outline (ISC), drawn inline so the shared icon set is unchanged. */
function ThumbIcon({ down }: { down: boolean }) {
  return (
    <svg
      className="icon"
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={down ? { transform: 'rotate(180deg)' } : undefined}
    >
      <path d="M7 10v12" />
      <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    </svg>
  );
}
