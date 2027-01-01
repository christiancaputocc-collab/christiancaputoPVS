import { P } from './placeholders';

/**
 * PVS-033 (BRIEF-033; Session 8, ticket 15): support and feedback reports. Every submission is saved
 * to the database first, then emailed through Resend's HTTP API. Once the database save succeeds the
 * submission counts as received, whether the email was sent, failed, or was skipped because email
 * is not configured. The inbox comes only from configuration; no address is written here.
 */

export const SUPPORT_REPORT_KINDS = [
  'issue',
  'something_wrong',
  'low_rating',
  'thumbs_up',
] as const;
export type SupportReportKind = (typeof SUPPORT_REPORT_KINDS)[number];

export type EmailStatus = 'pending' | 'sent' | 'failed' | 'skipped';

export function isSupportReportKind(v: unknown): v is SupportReportKind {
  return typeof v === 'string' && (SUPPORT_REPORT_KINDS as readonly string[]).includes(v);
}

/** The two entries that open the unified form. */
export type UnifiedReportKind = 'issue' | 'something_wrong';

const SUBJECT_TAGS: Record<Exclude<SupportReportKind, 'thumbs_up'>, string> = {
  issue: '[Report an issue]',
  something_wrong: "[Something's wrong]",
  low_rating: '[Low rating]',
};

/** Default sender when PVS_REPORT_FROM is unset (Session 8: pilot subdomain sender). */
export const DEFAULT_REPORT_FROM = 'Pyrenees Veterinary Solutions <noreply@pilot.pyreneesvet.com>';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const ERROR_LIMIT = 500;

/** "[Report an issue] /app/inventory · Clinic name" (tag by type, then screen, then clinic). */
export function reportSubject(
  kind: Exclude<SupportReportKind, 'thumbs_up'>,
  screen: string,
  clinicName: string,
): string {
  return `${SUBJECT_TAGS[kind]} ${screen} · ${clinicName}`;
}

export interface SupportReportInput {
  clinicId: string;
  clinicName: string;
  userId: string;
  userName: string;
  userEmail: string | null;
  userRole: string;
  kind: SupportReportKind;
  screen: string;
  details: string | null;
  metadata?: Record<string, string>;
}

export interface SavedReport {
  id: string;
}

/** The database calls the helper needs; the web server action supplies them with the user's client. */
export interface SupportReportStore {
  insert(row: {
    clinic_id: string;
    user_id: string;
    user_name: string;
    user_email: string | null;
    user_role: string;
    kind: SupportReportKind;
    screen: string;
    details: string | null;
    metadata: Record<string, string>;
  }): Promise<SavedReport | null>;
  setEmailStatus(
    id: string,
    status: Exclude<EmailStatus, 'pending'>,
    error: string | null,
  ): Promise<void>;
}

export interface ReportEnv {
  RESEND_API_KEY?: string;
  PVS_REPORT_INBOX?: string;
  PVS_REPORT_FROM?: string;
}

export interface DeliveryResult {
  /** True once the report is saved to the database. */
  submitted: boolean;
  emailStatus?: Exclude<EmailStatus, 'pending'>;
}

function clip(text: string): string {
  return text.length > ERROR_LIMIT ? text.slice(0, ERROR_LIMIT) : text;
}

function emailBody(input: SupportReportInput): string {
  const lines = [
    `Type: ${SUBJECT_TAGS[input.kind as Exclude<SupportReportKind, 'thumbs_up'>]}`,
    `Screen: ${input.screen}`,
    `Clinic: ${input.clinicName}`,
    `From: ${input.userName} (${input.userRole})`,
    '',
    input.details ?? '',
  ];
  const meta = Object.entries(input.metadata ?? {}).filter(([, v]) => v);
  if (meta.length) lines.push('', ...meta.map(([k, v]) => `${k}: ${v}`));
  return lines.join('\n');
}

async function record(
  store: SupportReportStore,
  id: string,
  status: Exclude<EmailStatus, 'pending'>,
  error: string | null,
): Promise<void> {
  try {
    await store.setEmailStatus(id, status, error);
  } catch {
    // The report is already saved; a status write failure must not turn it into a user error.
  }
}

export async function submitSupportReport(
  store: SupportReportStore,
  input: SupportReportInput,
  env: ReportEnv,
  fetchFn: typeof fetch = fetch,
): Promise<DeliveryResult> {
  let saved: SavedReport | null = null;
  try {
    saved = await store.insert({
      clinic_id: input.clinicId,
      user_id: input.userId,
      user_name: input.userName,
      user_email: input.userEmail,
      user_role: input.userRole,
      kind: input.kind,
      screen: input.screen,
      details: input.details,
      metadata: input.metadata ?? {},
    });
  } catch {
    saved = null;
  }
  if (!saved) return { submitted: false };

  if (input.kind === 'thumbs_up') {
    await record(store, saved.id, 'skipped', null);
    return { submitted: true, emailStatus: 'skipped' };
  }

  const apiKey = env.RESEND_API_KEY?.trim() ?? '';
  const inbox = env.PVS_REPORT_INBOX?.trim() ?? '';
  if (!apiKey || !inbox) {
    await record(store, saved.id, 'skipped', null);
    return { submitted: true, emailStatus: 'skipped' };
  }

  const payload: Record<string, unknown> = {
    from: env.PVS_REPORT_FROM?.trim() || DEFAULT_REPORT_FROM,
    to: [inbox],
    subject: reportSubject(input.kind, input.screen, input.clinicName),
    text: emailBody(input),
  };
  if (input.userEmail?.trim()) payload.reply_to = input.userEmail.trim();

  let status: 'sent' | 'failed' = 'sent';
  let error: string | null = null;
  try {
    const res = await fetchFn(RESEND_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      status = 'failed';
      error = clip(`Resend responded ${res.status}`);
    }
  } catch (e) {
    status = 'failed';
    error = clip(`Resend request failed: ${e instanceof Error ? e.name : 'error'}`);
  }
  await record(store, saved.id, status, error);
  return { submitted: true, emailStatus: status };
}

/**
 * PVS-033C: readable names for the desktop pages a report can come from, using each page's own
 * title. Matched in order; the first match wins. A path with no match is reported by path alone.
 */
const REPORT_PAGES: ReadonlyArray<readonly [RegExp, string]> = [
  [/^\/app\/inventory$/, P.inventoryTitle],
  [/^\/app\/inventory\/new$/, P.addItem],
  [/^\/app\/inventory\/[^/]+\/edit$/, P.editItem],
  [/^\/app\/inventory\/[^/]+$/, P.itemDetails],
  [/^\/app\/locations$/, P.locationsTitle],
  [/^\/app\/users$/, P.usersTitle],
  [/^\/app\/settings$/, P.settingsTitle],
  [/^\/app\/clinics$/, P.settingsTitle],
  [/^\/app\/account$/, P.accountSettings],
  [/^\/app\/choose-clinic$/, P.chooseClinicTitle],
];

/** The readable name of the page at `pathname`, or null when the path is not a known page. */
export function reportPageName(pathname: string): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  for (const [pattern, name] of REPORT_PAGES) if (pattern.test(path)) return name;
  return null;
}

/** "Inventory (/app/inventory)", or the path alone when the page has no known name. */
export function describeReportPage(pathname: string): string {
  const name = reportPageName(pathname);
  return name ? `${name} (${pathname})` : pathname;
}
