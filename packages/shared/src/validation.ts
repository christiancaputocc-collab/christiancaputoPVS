/**
 * Form checks shared by the web program and the phone app (zod; STACK "one set of input checks").
 * Each returns field -> placeholder message. The database runs the same rules again.
 */
import { z } from 'zod';
import { cleanDea, isDeaShape } from './dea';
import { checkConfirm, checkNewPassword } from './password';
import { P } from './placeholders';
import { OUTGOING_IM_ROLES, ROLES, SCHEDULES, type Role } from './roles';
import { isTimeZone } from './timezones';

export type FieldErrors = Record<string, string>;

const nonBlank = (msg: string) => z.string().trim().min(1, msg);

export function validateNewPassword(password: string, confirm?: string): FieldErrors {
  const errors: FieldErrors = {};
  const p = checkNewPassword(password);
  if (p) errors.password = P[p];
  if (confirm !== undefined) {
    const c = checkConfirm(password, confirm);
    if (c) errors.confirm = P[c];
  }
  return errors;
}

export const clinicFieldsSchema = z.object({
  name: nonBlank(P.enterClinicName),
  address: nonBlank(P.enterAddress),
  dea_number: z
    .string()
    .transform(cleanDea)
    .refine((v) => v.length > 0, P.enterDea)
    .refine((v) => v.length === 0 || isDeaShape(v), P.deaShape),
  warning_window_days: z
    .string()
    .trim()
    .refine((v) => /^[0-9]+$/.test(v) && Number(v) >= 1, P.enterWindow)
    .transform((v) => Number(v)),
  time_zone: z.string().refine(isTimeZone, P.chooseTimeZone),
});

export type ClinicFields = z.output<typeof clinicFieldsSchema>;

export function zodErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export function validateClinicFields(
  input: Record<string, string | undefined>,
): { ok: true; value: ClinicFields } | { ok: false; errors: FieldErrors } {
  const r = clinicFieldsSchema.safeParse({
    name: input.name ?? '',
    address: input.address ?? '',
    dea_number: input.dea_number ?? '',
    warning_window_days: input.warning_window_days ?? '',
    time_zone: input.time_zone ?? '',
  });
  return r.success ? { ok: true, value: r.data } : { ok: false, errors: zodErrors(r.error) };
}

export interface AddAccountInput {
  name: string;
  email: string;
  role: string;
  is_vet?: string;
  outgoing_role?: string;
  temporary_password: string;
  clinicHasIm: boolean;
  allowedRoles: Role[];
}

export function validateAddAccount(input: AddAccountInput): FieldErrors {
  const errors: FieldErrors = {};
  if (!input.name.trim()) errors.name = P.enterName;
  if (!/^[^@\s]+@[^@\s]+$/.test(input.email.trim())) errors.email = P.enterEmailField;
  const role = input.role as Role;
  if (!ROLES.includes(role) || !input.allowedRoles.includes(role)) errors.role = P.chooseRole;
  if (role === 'inventory_manager') {
    if (input.is_vet !== 'yes' && input.is_vet !== 'no') errors.is_vet = P.chooseYesNo;
    if (input.clinicHasIm && !OUTGOING_IM_ROLES.includes(input.outgoing_role as Role))
      errors.outgoing_role = P.chooseNewRole;
  }
  const p = checkNewPassword(input.temporary_password);
  if (p) errors.temporary_password = P[p];
  return errors;
}

export function validateDrug(input: {
  drug_name: string;
  schedule: string;
  reason: string;
}): FieldErrors {
  const errors: FieldErrors = {};
  if (!input.drug_name.trim()) errors.drug_name = P.enterDrugName;
  if (!(SCHEDULES as readonly string[]).includes(input.schedule))
    errors.schedule = P.chooseSchedule;
  if (!input.reason.trim()) errors.reason = P.enterReason;
  return errors;
}

export function validateReason(reason: string): FieldErrors {
  return reason.trim() ? {} : { reason: P.enterReason };
}
