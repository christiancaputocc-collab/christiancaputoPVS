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
  password_too_long_to_store: { field: 'password', message: P.password_too_long_to_store },
  password_same_as_temporary: { field: 'password', message: P.password_same_as_temporary },
  'invalid:name': { field: 'name', message: P.enterName },
  'invalid:email': { field: 'email', message: P.enterEmailField },
  'invalid:is_vet': { field: 'is_vet', message: P.chooseYesNo },
  'invalid:outgoing_im_role': { field: 'outgoing_role', message: P.chooseNewRole },
  'invalid:address': { field: 'address', message: P.enterAddress },
  'invalid:dea_number': { field: 'dea_number', message: P.deaShape },
  'invalid:warning_window_days': { field: 'warning_window_days', message: P.enterWindow },
  'invalid:time_zone': { field: 'time_zone', message: P.chooseTimeZone },
  'invalid:drug_name': { field: 'drug_name', message: P.enterDrugName },
  'invalid:schedule': { field: 'schedule', message: P.chooseSchedule },
  'invalid:reason': { field: 'reason', message: P.enterReason },
};

export function pvsCode(message: string | null | undefined): string | null {
  if (!message) return null;
  const m = /pvs:([a-z_:]+)/.exec(message);
  return m ? m[1]! : null;
}

export function fieldProblemFor(message: string | null | undefined): FieldProblem | null {
  const code = pvsCode(message);
  return code ? (FIELD_CODES[code] ?? null) : null;
}
