'use client';

import { describeReportPage, P, ROLE_LABELS, type Role, type UnifiedReportKind } from '@pvs/shared';
import { usePathname } from 'next/navigation';
import { useId, useState } from 'react';
import { sendAppReport, type ReportState } from '@/app/app/(shell)/inventory/switchActions';
import { SwitchDialog } from './SwitchDialog';
import { ErrorSummary, Field, SubmitButton, useFormAction } from './forms';
import { Banner } from './ui';

/**
 * PVS-033 (BRIEF-033): the unified form opened by "Something's wrong" (visible shell button)
 * and "Report an issue" (Account menu). PVS-033C: also opened by "Report an issue with this page"
 * at the bottom of desktop page content. `kind` records which entry opened it.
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
            {P.appReportIncludes(describeReportPage(screen), clinicName, ROLE_LABELS[role])}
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
 * PVS-033C: subtle "Report an issue with this page" button at the bottom of desktop page content,
 * replacing the thumbs rating. It opens the same unified form as "Something's wrong" and the
 * Account menu's "Report an issue", and sends the current path so the report records the page.
 */
export function PageReportButton({ clinicName, role }: { clinicName: string; role: Role }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  return (
    <div className="page-report">
      <button
        type="button"
        className="btn btn-tertiary page-report-button"
        onClick={() => setOpen(true)}
      >
        {P.reportPageIssue}
      </button>
      <UnifiedReportDialog
        key={open ? 'open' : 'closed'}
        open={open}
        onClose={() => setOpen(false)}
        kind="issue"
        screen={pathname ?? '/app/inventory'}
        clinicName={clinicName}
        role={role}
      />
    </div>
  );
}
