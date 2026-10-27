/**
 * Database refusals arrive as "pvs:<code>" messages (private.fail). This maps them to a field and a
 * placeholder message, or to the neutral server-refusal banner. Raw database text is never shown.
 */
import { P } from './placeholders';

export interface FieldProblem {
  field: string;
  message: string;
}

const FIELD_CODES: Record<string, FieldProblem> = {
  password_empty: { field: 'password', message: P.password_empty },
  password_too_short: { field: 'password', message: P.password_too_short },
  password_too_long: { field: 'password', message: P.password_too_long },
  password_same_as_temporary: { field: 'password', message: P.password_same_as_temporary },
  password_characters: { field: 'password', message: P.password_characters },
  password_same_as_current: { field: 'password', message: P.password_same_as_current },
  password_characters_check: { field: 'current', message: P.password_characters_check },
  current_empty: { field: 'current', message: P.current_empty },
  'invalid:name': { field: 'name', message: P.enterName },
  'invalid:email': { field: 'email', message: P.enterEmailField },
  'invalid:is_vet': { field: 'is_vet', message: P.chooseYesNo },
  'invalid:address': { field: 'address', message: P.enterAddress },
  'invalid:dea_number': { field: 'dea_number', message: P.deaShape },
  'invalid:warning_window_days': { field: 'warning_window_days', message: P.enterWindow },
  'invalid:time_zone': { field: 'time_zone', message: P.chooseTimeZone },
  'invalid:drug_name': { field: 'drug_name', message: P.enterDrugName },
  'invalid:schedule': { field: 'schedule', message: P.chooseSchedule },
  'invalid:reason': { field: 'reason', message: P.enterReason },
  // PVS-028a: Locations and Add or edit item.
  'invalid:location_name': { field: 'name', message: P.enterLocationName },
  'invalid:new_default': { field: 'new_default', message: P.chooseNewDefault },
  'invalid:manufacturer': { field: 'manufacturer', message: P.enterManufacturer },
  'invalid:unit': { field: 'unit', message: P.enterUnit },
  'invalid:product_group': { field: 'product_group', message: P.chooseProductGroup },
  'invalid:units_per_container': {
    field: 'units_per_container',
    message: P.enterUnitsPerContainer,
  },
  'invalid:default_location': { field: 'default_location', message: P.chooseDefaultLocation },
  'invalid:reorder_point': { field: 'reorder_point', message: P.enterReorderPoint },
  'invalid:ndc': { field: 'ndc', message: P.ndcShape },
  // PVS-028a addendum
  'invalid:ndc_required': { field: 'ndc', message: P.enterNdc },
  'invalid:ndc_format': { field: 'ndc_format', message: P.chooseNdcFormat },
  'invalid:unit_length': { field: 'custom_unit', message: P.customUnitTooLong },
  'invalid:switch_date': { field: 'switch_date', message: P.enterSwitchDate },
  switch_date_past: { field: 'switch_date', message: P.switchDatePast },
  'invalid:exemption_reason': { field: 'reason', message: P.enterExemptionReason },
  'invalid:strength': { field: 'strength', message: P.enterStrength },
  'invalid:dosage_form': { field: 'dosage_form', message: P.enterDosageForm },
  role_required: { field: 'role', message: P.chooseARole },
};

export function pvsCode(message: string | null | undefined): string | null {
  if (!message) return null;
  const m = /pvs:([a-z_:]+)/.exec(message);
  return m ? m[1]! : null;
}

/** The outcome of `change_own_password` for the web and phone forms. */
export type OwnPasswordOutcome =
  | { kind: 'saved' }
  | { kind: 'field'; field: 'current' | 'password'; message: string }
  | { kind: 'general' };

/** The server's explicit success result. */
export const OWN_PASSWORD_SAVED = 'password_changed';

/**
 * Reads the `change_own_password` RPC response. Only the explicit success result counts as saved.
 * An empty, null or unknown result (including an empty 204 from a stale API schema cache) is a
 * failure, and so is an unknown error: both show the general error copy, never "Password saved".
 */
export function interpretOwnPasswordResult(
  data: unknown,
  error: { message?: string | null } | null | undefined,
): OwnPasswordOutcome {
  if (error) {
    const f = fieldProblemFor(error.message);
    return f && (f.field === 'current' || f.field === 'password')
      ? { kind: 'field', field: f.field, message: f.message }
      : { kind: 'general' };
  }
  if (data === 'current_wrong' || data === 'current_too_many')
    return { kind: 'field', field: 'current', message: P[data] };
  if (data === OWN_PASSWORD_SAVED) return { kind: 'saved' };
  return { kind: 'general' };
}

export function fieldProblemFor(message: string | null | undefined): FieldProblem | null {
  const code = pvsCode(message);
  return code ? (FIELD_CODES[code] ?? null) : null;
}

/** PVS-027: sign_out_other_devices returns this on success; anything else is a failure. */
export const SIGNED_OUT_OTHERS = 'signed_out';
export function signedOutOthers(
  data: unknown,
  error: { message?: string | null } | null | undefined,
): boolean {
  return !error && data === SIGNED_OUT_OTHERS;
}
