'use server';

import {
  fieldProblemFor,
  isAdminRole,
  isProductGroup,
  P,
  pvsCode,
  submitSupportReport,
  todayInZone,
  validateSwitchForm,
  type FederalResult,
  type ProductGroup,
} from '@pvs/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireShell } from '@/lib/session';
import { supportReportStore } from '@/lib/supportReportStore';
import { supabaseServer } from '@/lib/supabase/server';

/**
 * PVS-028a addendum A4b: the scheduled group switch (LAYOUT-028a §3.11 to §3.13). Thin: the shared
 * package checks the dialog's fields, the database (schedule_switch, cancel_switch, federal_check)
 * has the last word, IM and Owner only (check 152).
 */
export interface SwitchActionState {
  errors?: Record<string, string>;
  banner?: string;
  stamp?: number;
  /** Scheduled (pending) or applied at once (done, a date of today). */
  ok?: { status: 'pending' | 'done'; to: ProductGroup; date: string };
}

const s = (f: FormData, k: string) => String(f.get(k) ?? '');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const refused = (banner: string = P.serverRefusal): SwitchActionState => ({
  banner,
  stamp: Date.now(),
});

async function clinicToday(clinicId: string): Promise<string> {
  const supabase = await supabaseServer();
  const { data } = await supabase.from('clinics').select('time_zone').eq('id', clinicId).single();
  return todayInZone(data?.time_zone ?? 'America/Chicago');
}

/** The Federal list check (S21 to S24), shown before any confirm (check 156). */
export async function federalCheck(itemId: string): Promise<FederalResult> {
  const { clinic, role } = await requireShell();
  if (!isAdminRole(role) || !UUID.test(itemId)) return { kind: 'unavailable' };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('federal_check', {
    p_clinic: clinic.id,
    p_item: itemId,
  });
  if (error || !data) return { kind: 'unavailable' };
  return data as FederalResult;
}

export async function scheduleSwitch(
  _p: SwitchActionState,
  f: FormData,
): Promise<SwitchActionState> {
  const { clinic, role } = await requireShell();
  if (!isAdminRole(role)) return refused();
  const itemId = s(f, 'item_id');
  const from = s(f, 'from');
  if (!UUID.test(itemId) || !isProductGroup(from)) return refused();
  const into = from !== 'controlled_drug';
  const v = {
    to: into ? 'controlled_drug' : s(f, 'switch_to'),
    date: s(f, 'switch_date'),
    reason: s(f, 'reason'),
    schedule: s(f, 'schedule'),
    strength: s(f, 'strength'),
    dosage_form: s(f, 'dosage_form'),
    units_per_container: s(f, 'units_per_container'),
  };
  const { errors, date } = validateSwitchForm(v, {
    from,
    today: await clinicToday(clinic.id),
    exemption: s(f, 'exemption') === '1',
  });
  if (Object.keys(errors).length || !date) return { errors, stamp: Date.now() };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('schedule_switch', {
    p_clinic: clinic.id,
    p_item: itemId,
    p_to: v.to as ProductGroup,
    p_effective_on: date,
    p_reason: v.reason.trim(),
    p_schedule: into ? (v.schedule as 'II' | 'III' | 'IV' | 'V') : null,
    p_strength: into ? v.strength.trim() : null,
    p_dosage_form: into ? v.dosage_form.trim() : null,
    p_units_per_container: into ? Number(v.units_per_container.trim()) : null,
  });
  if (error) {
    const code = pvsCode(error.message);
    if (code === 'federal_unavailable') return refused(P.federalUnavailable);
    if (code === 'federal_block') return refused(P.federalBlockTitle);
    const p = fieldProblemFor(error.message);
    return p ? { errors: { [p.field]: p.message }, stamp: Date.now() } : refused();
  }
  revalidatePath('/app', 'layout');
  const status = (data as { status?: string } | null)?.status === 'done' ? 'done' : 'pending';
  return { ok: { status, to: v.to as ProductGroup, date }, stamp: Date.now() };
}

/** Cancel switch (S30, S31): back to Item detail with "Switch canceled." */
export async function cancelSwitch(_p: SwitchActionState, f: FormData): Promise<SwitchActionState> {
  const { clinic, role } = await requireShell();
  if (!isAdminRole(role)) return refused();
  const itemId = s(f, 'item_id');
  const switchId = s(f, 'switch_id');
  if (!UUID.test(itemId) || !UUID.test(switchId)) return refused();
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('cancel_switch', {
    p_clinic: clinic.id,
    p_switch: switchId,
  });
  if (error) return refused();
  revalidatePath('/app', 'layout');
  redirect(`/app/inventory/${itemId}?saved=switch_canceled`);
}

/** Dismiss reminder (S29, §3.13): for this person only, stored on the server. */
export async function dismissReminder(switchId: string): Promise<boolean> {
  const { clinic, role } = await requireShell();
  if (!isAdminRole(role) || !UUID.test(switchId)) return false;
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('dismiss_switch_reminder', {
    p_clinic: clinic.id,
    p_switch: switchId,
  });
  revalidatePath('/app', 'layout');
  return !error;
}

export interface ReportState {
  errors?: Record<string, string>;
  /** P4g: nothing was sent; the dialog keeps everything as typed. */
  failed?: boolean;
  sent?: boolean;
  stamp?: number;
}

/**
 * Report an issue (P4d to P4g; owner 14:51 CT; addendum check 185), from the schedule-switch flow.
 * PVS-033: saved to support_reports first, then emailed through Resend. Once saved, the report
 * counts as sent even if email is not configured or fails. No address is written in code, and
 * there is no mailto path.
 */
export async function sendReport(_p: ReportState, f: FormData): Promise<ReportState> {
  const { clinic, role, session } = await requireShell();
  if (!isAdminRole(role)) return { failed: true, stamp: Date.now() };
  const details = s(f, 'details');
  if (!details.trim()) return { errors: { details: P.enterReportDetails }, stamp: Date.now() };
  const result = await submitSupportReport(
    await supportReportStore(),
    {
      clinicId: clinic.id,
      clinicName: clinic.name,
      userId: session.id,
      userName: session.name,
      userEmail: session.email || null,
      userRole: role,
      kind: 'issue',
      screen: `/app/inventory/${s(f, 'item_id')}`,
      details: details.trim(),
      metadata: {
        source: 'schedule_switch',
        item_id: s(f, 'item_id'),
        label: s(f, 'label'),
        ndc: s(f, 'ndc'),
        matched_row: s(f, 'row_id'),
      },
    },
    reportEnv(),
  );
  return result.submitted ? { sent: true, stamp: Date.now() } : { failed: true, stamp: Date.now() };
}

/**
 * PVS-028b B6 (owner 12:55 CT, Checks 215–218): App-wide "Report an issue" reachable by every
 * signed-in user in every role. PVS-033: the same unified form also opens from the
 * "Something's wrong" button; `kind` records which entry was used. Database first, then Resend.
 */
export async function sendAppReport(_p: ReportState, f: FormData): Promise<ReportState> {
  const { clinic, role, session } = await requireShell();
  const details = s(f, 'details');
  if (!details.trim()) return { errors: { details: P.enterAppReportDetails }, stamp: Date.now() };
  const kind = s(f, 'kind') === 'something_wrong' ? 'something_wrong' : 'issue';
  const result = await submitSupportReport(
    await supportReportStore(),
    {
      clinicId: clinic.id,
      clinicName: clinic.name,
      userId: session.id,
      userName: session.name,
      userEmail: session.email || null,
      userRole: role,
      kind,
      screen: screenPath(s(f, 'screen')),
      details: details.trim(),
    },
    reportEnv(),
  );
  return result.submitted ? { sent: true, stamp: Date.now() } : { failed: true, stamp: Date.now() };
}

/**
 * PVS-033: thumbs rating for the current screen. Thumbs up saves `thumbs_up` (database only).
 * Thumbs down saves a `low_rating` ticket with the optional short note, then emails it.
 */
export async function sendRating(_p: ReportState, f: FormData): Promise<ReportState> {
  const { clinic, role, session } = await requireShell();
  const rating = s(f, 'rating');
  if (rating !== 'up' && rating !== 'down') return { failed: true, stamp: Date.now() };
  const details = s(f, 'details').trim();
  const result = await submitSupportReport(
    await supportReportStore(),
    {
      clinicId: clinic.id,
      clinicName: clinic.name,
      userId: session.id,
      userName: session.name,
      userEmail: session.email || null,
      userRole: role,
      kind: rating === 'up' ? 'thumbs_up' : 'low_rating',
      screen: screenPath(s(f, 'screen')),
      details: rating === 'down' && details ? details : null,
    },
    reportEnv(),
  );
  return result.submitted ? { sent: true, stamp: Date.now() } : { failed: true, stamp: Date.now() };
}

/** Only an in-app path is stored as the screen. */
function screenPath(v: string): string {
  const path = v.trim();
  return path.startsWith('/app') && path.length <= 300 ? path : '/app';
}

function reportEnv() {
  return {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    PVS_REPORT_INBOX: process.env.PVS_REPORT_INBOX,
    PVS_REPORT_FROM: process.env.PVS_REPORT_FROM,
  };
}
