import { formatDateTimeInZone, P, timeZoneDisplay } from '@pvs/shared';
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
}

const ROLE_VALUE: Record<string, string> = {
  owner: 'Owner',
  inventory_manager: 'Inventory manager',
  veterinarian: 'Veterinarian',
  technician_controlled: 'Technician with controlled permissions',
  technician: 'Technician without controlled permissions',
  staff_member: 'Staff member',
};

/** Values as stored, shown with the friendly labels the screens use (G6). */
export function displayValue(field: string | null, value: string | null): string {
  if (value == null || value === '') return P.dash;
  if (field === 'time_zone') return timeZoneDisplay(value);
  if (field === 'role') return ROLE_VALUE[value] ?? value;
  if (value === 'on') return P.on;
  if (value === 'off') return P.off;
  if (value === 'yes') return P.yes;
  if (value === 'no') return P.no;
  return value;
}

export function whatChanged(line: AuditLine): string {
  const h = P.history[line.action];
  if (line.action === 'temporary_password_set')
    return (h as (n: string) => string)(line.actor_name);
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

/** G6 audit history list: read-only, newest first, times in the clinic's current zone (A28). */
export function AuditHistory({
  lines,
  timeZone,
  title,
  more,
}: {
  lines: AuditLine[];
  timeZone: string;
  title: string;
  more?: string | null;
}) {
  return (
    <section className="section" aria-labelledby={`h-${title}`}>
      <h2 className="font-h3" id={`h-${title}`}>
        {title}
      </h2>
      {lines.length === 0 ? (
        <ZeroState icon="info" text={P.noChanges} />
      ) : (
        <>
          <div className="table-container responsive">
            <table className="data">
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
                {lines.map((l) => (
                  <tr key={l.id}>
                    <th scope="row" className="date">
                      {formatDateTimeInZone(l.recorded_at, timeZone)}
                    </th>
                    <td>{l.actor_name}</td>
                    <td>{whatChanged(l)}</td>
                    <td>
                      {l.action === 'temporary_password_set'
                        ? P.dash
                        : displayValue(l.field, l.old_value)}
                    </td>
                    <td>
                      {l.action === 'temporary_password_set'
                        ? P.dash
                        : displayValue(l.field, l.new_value)}
                    </td>
                    <td>{l.reason ?? P.dash}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="card-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {lines.map((l) => (
              <li key={l.id} className="card font-small">
                <p className="font-small-600">{whatChanged(l)}</p>
                <p className="muted num">
                  {formatDateTimeInZone(l.recorded_at, timeZone)} · {l.actor_name}
                </p>
                <p>
                  {displayValue(l.field, l.old_value)} → {displayValue(l.field, l.new_value)}
                </p>
                {l.reason ? <p>{l.reason}</p> : null}
              </li>
            ))}
          </ul>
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
