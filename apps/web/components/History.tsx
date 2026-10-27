import { formatDateTimeInZone, P, timeZoneDisplay } from '@pvs/shared';
import type { Ref } from 'react';
import { ZeroState } from './ui';

export interface AuditLine {
  id: number;
  category: string;
  action: string;
  actor_name: string;
  recorded_at: string;
  target_name: string | null;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  reason: string | null;
  /** PVS-018 (Round 4): why an IM line was written (deactivated, reactivated, role_changed, …). */
  cause?: string | null;
}

const ROLE_VALUE: Record<string, string> = {
  owner: 'Owner',
  inventory_manager: 'Inventory manager',
  veterinarian: 'Veterinarian',
  technician_controlled: 'Technician with controlled permissions',
  technician: 'Technician without controlled permissions',
  staff_member: 'Staff member',
};

const IM_ACTIONS = new Set(['im_assigned', 'im_removed', 'im_replaced']);
/** COPY-028a H1 to H3: a location line is the clinic's event; the name is in Before and After. */
const LOCATION_ACTIONS = new Set(['location_added', 'location_renamed', 'location_deleted']);

/** Values as stored, shown with the friendly labels the screens use (G6). */
export function displayValue(field: string | null, value: string | null): string {
  if (value == null || value === '') return P.dash;
  if (field === 'time_zone') return timeZoneDisplay(value);
  if (field === 'role') return ROLE_VALUE[value] ?? value;
  // Round 4: an IM line's "no IM" value is the Clinics badge wording (P.noImBadge).
  if (field === 'inventory_manager' && value === 'none') return P.noImBadge;
  // LAYOUT-020 item 3: the Status badge's labels; any other status value shows as stored.
  if (field === 'status' && value === 'active') return P.active;
  if (field === 'status' && value === 'deactivated') return P.deactivated;
  if (value === 'on') return P.on;
  if (value === 'off') return P.off;
  if (value === 'yes') return P.yes;
  if (value === 'no') return P.no;
  return value;
}

/** Password lines: who and whom only; no old or new value (COPY-023-024 T12, COPY-023b H1–H3). */
const PASSWORD_ACTIONS = new Set([
  'temporary_password_set',
  'signed_out_other_devices',
  'password_changed',
  'password_reset',
  'temporary_password_replaced',
]);

export function whatChanged(line: AuditLine): string {
  const h = P.history[line.action];
  if (line.action === 'temporary_password_set')
    return (h as (admin: string, person: string) => string)(
      line.actor_name,
      line.target_name ?? '',
    );
  // H1–H3: the person acted on their own account, so the line names them once.
  if (PASSWORD_ACTIONS.has(line.action))
    return (h as (person: string) => string)(line.target_name ?? line.actor_name);
  // COPY-028a H4: "Item deleted · {label}", the label being the one the audit line recorded.
  if (line.action === 'item_deleted')
    return (h as (label: string) => string)(line.target_name ?? '');
  if (LOCATION_ACTIONS.has(line.action)) return typeof h === 'string' ? h : line.action;
  // Round 4: an IM line is the clinic's event; the people are in Old and New value.
  if (IM_ACTIONS.has(line.action)) return typeof h === 'string' ? h : line.action;
  const field = line.field ? (P.fields[line.field] ?? line.field) : '';
  if (line.category === 'account') {
    const base = typeof h === 'string' && h ? h : field;
    return [
      line.target_name,
      line.action === 'account_added' ||
      line.action === 'deleted' ||
      line.action === 'deactivated' ||
      line.action === 'reactivated'
        ? base
        : field,
    ]
      .filter(Boolean)
      .join(' – ');
  }
  if (line.action === 'controlled_drug_added' || line.action === 'controlled_drug_removed')
    return `${typeof h === 'string' ? h : ''} – ${line.target_name ?? ''}`;
  if (line.action === 'clinic_added') return `${typeof h === 'string' ? h : ''} – ${field}`;
  return field;
}

/**
 * The Reason column. An IM line shows its cause with the history's own label for that event
 * ("Deactivated", "Reactivated", "Account added", "Role"): no wording exists for causes, so none is
 * invented (HANDOFF, spec gaps).
 */
export function reasonText(line: AuditLine): string | null {
  if (line.reason) return line.reason;
  if (line.cause) {
    const h = P.history[line.cause];
    return typeof h === 'string' && h ? h : null;
  }
  return null;
}

/** The G6 table and its compact cards. `focusIndex` marks the first newly loaded line (§4.5). */
export function HistoryList({
  lines,
  timeZone,
  focusIndex,
  focusRefs,
}: {
  lines: AuditLine[];
  timeZone: string;
  focusIndex?: number | null;
  focusRefs?: { row: Ref<HTMLTableCellElement>; card: Ref<HTMLParagraphElement> };
}) {
  return (
    <>
      <div className="table-container responsive">
        <table className="data history-lines">
          <thead>
            <tr>
              <th scope="col">{P.col.when}</th>
              <th scope="col">{P.col.who}</th>
              <th scope="col">{P.col.whatChanged}</th>
              <th scope="col">{P.col.oldValue}</th>
              <th scope="col">{P.col.newValue}</th>
              <th scope="col">{P.col.reason}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.id}>
                <th
                  scope="row"
                  className="date"
                  tabIndex={i === focusIndex ? -1 : undefined}
                  ref={i === focusIndex ? focusRefs?.row : undefined}
                >
                  {formatDateTimeInZone(l.recorded_at, timeZone)}
                </th>
                <td>{l.actor_name}</td>
                <td>{whatChanged(l)}</td>
                <td>
                  {PASSWORD_ACTIONS.has(l.action) ? P.dash : displayValue(l.field, l.old_value)}
                </td>
                <td>
                  {PASSWORD_ACTIONS.has(l.action) ? P.dash : displayValue(l.field, l.new_value)}
                </td>
                <td>{reasonText(l) ?? P.dash}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul
        className="card-list history-lines-cards"
        style={{ listStyle: 'none', margin: 0, padding: 0 }}
      >
        {lines.map((l, i) => (
          <li key={l.id} className="card font-small">
            <p
              className="font-small-600"
              tabIndex={i === focusIndex ? -1 : undefined}
              ref={i === focusIndex ? focusRefs?.card : undefined}
            >
              {whatChanged(l)}
            </p>
            <p className="muted num">
              {formatDateTimeInZone(l.recorded_at, timeZone)} · {l.actor_name}
            </p>
            {/* LAYOUT-023-024: this line has no old or new value, so the card omits "— → —". */}
            {PASSWORD_ACTIONS.has(l.action) ? null : (
              <p>
                {displayValue(l.field, l.old_value)} → {displayValue(l.field, l.new_value)}
              </p>
            )}
            {reasonText(l) ? <p>{reasonText(l)}</p> : null}
          </li>
        ))}
      </ul>
    </>
  );
}

/** G6 audit history list: read-only, newest first, times in the clinic's current zone (A28). */
export function AuditHistory({
  lines,
  timeZone,
  title,
  more,
  headless,
}: {
  lines: AuditLine[];
  timeZone: string;
  title: string;
  more?: string | null;
  /** PVS-027: just the list and Show more, for a caller that supplies the heading (a disclosure). */
  headless?: boolean;
}) {
  const content =
    lines.length === 0 ? (
      <ZeroState icon="info" text={P.noChanges} />
    ) : (
      <>
        <HistoryList lines={lines} timeZone={timeZone} />
        {more ? (
          <div>
            <a href={more} className="btn btn-secondary">
              {P.showMore}
            </a>
          </div>
        ) : null}
      </>
    );
  if (headless) return content;
  return (
    <section className="section" aria-labelledby={`h-${title}`}>
      <h2 className="font-h3" id={`h-${title}`}>
        {title}
      </h2>
      {lines.length === 0 ? (
        <ZeroState icon="info" text={P.noChanges} />
      ) : (
        <>
          <HistoryList lines={lines} timeZone={timeZone} />
          {more ? (
            <div>
              <a href={more} className="btn btn-secondary">
                {P.showMore}
              </a>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
