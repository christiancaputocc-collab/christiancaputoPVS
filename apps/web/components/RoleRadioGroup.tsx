'use client';

import { P, ROLE_LABELS, type Role, type RoleChoice } from '@pvs/shared';
import { useId, useRef, useState } from 'react';
import { FieldError } from './forms';
import { Icon } from './ui';

/**
 * LAYOUT-017 §4.1–4.2: the Role radio group. An APG radio group (role="radiogroup", role="radio"
 * children, aria-checked, roving tabindex) so the unavailable Inventory manager option can take
 * focus without being checked:
 * - arrows move focus and check available options (wrapping); landing on the unavailable option
 *   checks nothing and shows no note;
 * - Space, Enter, click or tap on the unavailable option checks nothing, focuses it and shows the
 *   note in a role="status" region that exists, empty, from the start; the option then gets
 *   aria-describedby pointing at the note. Activating it again re-announces the note.
 * - the note stays until another role is checked or the dialog closes.
 * The value is sent from a hidden input; the database refuses an unavailable IM anyway (§4.9).
 */
export function RoleRadioGroup({
  name,
  label,
  help,
  choices,
  value,
  onChange,
  imName,
  error,
  disabled,
  fieldId,
}: {
  name: string;
  label: string;
  /** Help under the label, part of the group's description ("Was: [role]" in Reactivate). */
  help?: string;
  choices: RoleChoice[];
  value: Role | null;
  onChange: (role: Role) => void;
  /** The clinic's active IM, named in the note. */
  imName?: string;
  error?: string;
  disabled?: boolean;
  /** The id the error summary links to (the first radio). */
  fieldId?: string;
}) {
  const uid = useId();
  const labelId = `${uid}-label`;
  const helpId = `${uid}-help`;
  const errId = `${uid}-err`;
  const noteId = `${uid}-note`;
  const [note, setNote] = useState('');
  // The note stays until another role is checked (§4.2 step 6): it's shown while the checked
  // option is the one that was checked when the note appeared.
  const [noteAt, setNoteAt] = useState<number | null>(null);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const checkedIndex = choices.findIndex((c) => c.role === value && !c.unavailable);
  const [focusIndex, setFocusIndex] = useState(checkedIndex >= 0 ? checkedIndex : 0);
  // The tab stop is the checked option, or the first if none is checked (§2 focus order).
  const tabIndexFor = (i: number) => {
    const stop = checkedIndex >= 0 ? checkedIndex : focusIndex;
    return i === stop ? 0 : -1;
  };

  const noteShown = noteAt !== null && noteAt === checkedIndex;

  const showNote = () => {
    const text = P.imUnavailableNote(imName ?? '');
    // Clear, then set again, so a second activation is announced again (§4.2 step 5).
    setNote('');
    setNoteAt(checkedIndex);
    window.setTimeout(() => setNote(text), 50);
  };

  const activate = (i: number) => {
    if (disabled) return;
    const c = choices[i]!;
    setFocusIndex(i);
    refs.current[i]?.focus();
    if (c.unavailable) {
      showNote();
      return;
    }
    onChange(c.role);
  };

  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    if (disabled) return;
    const n = choices.length;
    let next: number | null = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = (i + 1) % n;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = (i - 1 + n) % n;
    if (next !== null) {
      e.preventDefault();
      setFocusIndex(next);
      refs.current[next]?.focus();
      const c = choices[next]!;
      if (!c.unavailable) onChange(c.role); // APG: arrows check; never the unavailable option
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault(); // Enter doesn't submit the form from inside the group
      activate(i);
    }
  };

  const describedBy = [help ? helpId : null, error ? errId : null].filter(Boolean).join(' ');
  return (
    <div className={`field role-group${error ? ' has-error' : ''}`}>
      <span className="label" id={labelId}>
        {label}
      </span>
      {help ? (
        <p className="help" id={helpId}>
          {help}
        </p>
      ) : null}
      <div id={errId}>
        <FieldError message={error} />
      </div>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={describedBy || undefined}
        aria-required="true"
        aria-invalid={error ? true : undefined}
        className="role-radios"
      >
        {choices.map((c, i) => {
          const checked = !c.unavailable && c.role === value;
          return (
            <div key={c.role} className="role-option-wrap">
              <div
                ref={(el) => {
                  refs.current[i] = el;
                }}
                id={i === 0 && fieldId ? fieldId : undefined}
                role="radio"
                aria-checked={checked}
                aria-disabled={c.unavailable || disabled ? true : undefined}
                aria-describedby={c.unavailable && noteShown ? noteId : undefined}
                tabIndex={tabIndexFor(i)}
                className={`role-option${c.unavailable ? ' unavailable' : ''}`}
                onClick={() => activate(i)}
                onKeyDown={(e) => onKeyDown(e, i)}
                onFocus={() => setFocusIndex(i)}
              >
                <span className="role-circle" aria-hidden="true" />
                <span className="role-label">{P.roleOption(c.role)}</span>
              </div>
              {c.unavailable ? (
                <div role="status" className="role-note-region">
                  {noteShown && note ? (
                    <p className="role-note" id={noteId}>
                      <Icon name="info" size={18} />
                      <span>{note}</span>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <input type="hidden" name={name} value={value ?? ''} />
    </div>
  );
}

export const roleLabel = (r: Role) => ROLE_LABELS[r];
