'use client';

import {
  addMonths,
  CALENDAR_KEYS,
  canGoToNextMonth,
  canGoToPreviousMonth,
  formatDisplayDate,
  formatTypedDate,
  initialFocusDate,
  isWithin,
  monthGrid,
  monthHasAllowedDay,
  monthOf,
  moveFocus,
  normalizeOnBlur,
  P,
  parseTypedDate,
  partsOf,
  weekday,
  type Bounds,
  type CalendarKey,
  type IsoDate,
  WEEKDAYS,
} from '@pvs/shared';
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FieldError } from './forms';
import { Sheet } from './Sheet';
import { Icon } from './ui';

/** The compact layout (G2): below 48rem the picker is a bottom sheet (LAYOUT-016 §4.6). */
const COMPACT = '(max-width: 47.99rem)';
export function useCompact(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(COMPACT);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(COMPACT).matches,
    () => false,
  );
}

/** A day's accessible name: the full date (interim display until BRAND picks a format). */
function dayName(iso: IsoDate): string {
  return `${WEEKDAYS[weekday(iso)]!.abbr}, ${formatDisplayDate(iso)}`;
}

/**
 * The calendar (WAI-ARIA APG Date Picker Dialog grid, LAYOUT-016 §4.2.2): previous and next month
 * buttons (aria-disabled at the bounds), a live month heading, a role="grid" table with a roving
 * tabindex, and Cancel. Disabled days keep focus but can't be chosen.
 */
function CalendarBody({
  bounds,
  today,
  selected,
  onChoose,
  onCancel,
  autoFocus,
  headingId,
}: {
  bounds: Bounds;
  today: IsoDate;
  selected: IsoDate | null;
  onChoose: (iso: IsoDate) => void;
  onCancel: () => void;
  autoFocus: boolean;
  headingId: string;
}) {
  const [focusDate, setFocusDate] = useState(() => initialFocusDate(selected, today, bounds));
  const [moved, setMoved] = useState(autoFocus);
  const gridRef = useRef<HTMLTableElement>(null);
  const view = monthOf(focusDate);
  const canPrev = canGoToPreviousMonth(view, bounds);
  const canNext = canGoToNextMonth(view, bounds);

  useEffect(() => {
    if (!moved) return;
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${focusDate}"]`)?.focus();
  }, [focusDate, moved]);

  const go = (iso: IsoDate) => {
    setMoved(true);
    setFocusDate(iso);
  };
  const shiftView = (n: number) => {
    const next = addMonths(focusDate, n);
    if (!monthHasAllowedDay(monthOf(next), bounds)) return;
    setFocusDate(next); // focus stays on the month button (APG)
  };

  const onGridKey = (e: React.KeyboardEvent) => {
    if ((CALENDAR_KEYS as readonly string[]).includes(e.key)) {
      e.preventDefault();
      go(moveFocus(focusDate, e.key as CalendarKey, e.shiftKey, bounds));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (isWithin(focusDate, bounds)) onChoose(focusDate);
    }
  };

  const weeks = monthGrid(view);
  return (
    <div className="calendar">
      <div className="calendar-top">
        <button
          type="button"
          className="icon-button calendar-month"
          aria-label={P.previousMonth}
          aria-disabled={canPrev ? undefined : true}
          onClick={() => canPrev && shiftView(-1)}
        >
          <Icon name="chevron-left" />
        </button>
        <h2 id={headingId} className="calendar-heading" aria-live="polite">
          {P.monthHeading(view.y, view.m)}
        </h2>
        <button
          type="button"
          className="icon-button calendar-month"
          aria-label={P.nextMonth}
          aria-disabled={canNext ? undefined : true}
          onClick={() => canNext && shiftView(1)}
        >
          <Icon name="chevron-right" />
        </button>
      </div>
      <table
        role="grid"
        className="calendar-grid"
        aria-labelledby={headingId}
        ref={gridRef}
        onKeyDown={onGridKey}
      >
        <thead>
          <tr>
            {WEEKDAYS.map((w) => (
              <th key={w.abbr} scope="col" abbr={w.abbr}>
                {w.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((w, i) => (
            <tr key={i}>
              {w.map((d, j) =>
                d ? (
                  <td
                    key={d}
                    data-date={d}
                    tabIndex={d === focusDate ? 0 : -1}
                    aria-label={dayName(d)}
                    aria-selected={d === selected}
                    aria-current={d === today ? 'date' : undefined}
                    aria-disabled={isWithin(d, bounds) ? undefined : true}
                    className="calendar-day"
                    onClick={() => {
                      setMoved(true);
                      setFocusDate(d);
                      if (isWithin(d, bounds)) onChoose(d);
                    }}
                  >
                    <span className="calendar-mark" aria-hidden="true">
                      {partsOf(d).d}
                    </span>
                  </td>
                ) : (
                  <td key={`b${j}`} className="calendar-blank" />
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="calendar-actions">
        <button type="button" className="btn btn-tertiary" onClick={onCancel}>
          {P.cancel}
        </button>
      </div>
    </div>
  );
}

/**
 * From or To (LAYOUT-016 §4.2.1–4.2.4): a typed text input with a calendar button joined to it.
 * The four parts (label, help, message, control) sit on the range row's shared subgrid tracks, so
 * a message on one field never pushes the other field's control down.
 */
export function DateField({
  name,
  field,
  value,
  onChange,
  error,
  bounds,
  today,
}: {
  name: 'from' | 'to';
  field: 'From' | 'To';
  value: string;
  onChange: (text: string) => void;
  error?: string;
  bounds: Bounds;
  today: IsoDate;
}) {
  const uid = useId();
  const inputId = `field-${name}`;
  const helpId = `${uid}-help`;
  const errId = `${uid}-err`;
  const dialogId = `${uid}-dialog`;
  const headingId = `${uid}-month`;
  const titleId = `${uid}-title`;
  const compact = useCompact();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ right: boolean; above: boolean }>({
    right: false,
    above: false,
  });

  const parsed = parseTypedDate(value);
  const valid = parsed.kind === 'ok' && isWithin(parsed.date, bounds) ? parsed.date : null;
  const buttonName = valid
    ? P.chooseDateSelected(field, formatDisplayDate(valid))
    : P.chooseDate(field);

  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  };
  const choose = (iso: IsoDate) => {
    onChange(formatTypedDate(iso)); // exactly as if it had been typed (§4.2.1), MM/DD/YYYY
    close();
  };

  // Desktop popover: anchored under the field; right-aligned if it would overflow, flipped above
  // if there's no room below (§4.2.2).
  useLayoutEffect(() => {
    if (!open || compact) return;
    const w = wrapRef.current?.getBoundingClientRect();
    const p = popRef.current?.getBoundingClientRect();
    if (!w || !p) return;
    setPlace({
      right: w.left + p.width > window.innerWidth,
      above: w.bottom + p.height > window.innerHeight && w.top - p.height > 0,
    });
  }, [open, compact]);

  // Desktop popover: a click outside closes with no change (focus back to the button).
  useEffect(() => {
    if (!open || compact) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || buttonRef.current?.contains(t)) return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open, compact]);

  // Focus is trapped while the popover is open: previous, next, the grid's day, Cancel (§4.2.2).
  const onPopKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = Array.from(
      popRef.current?.querySelectorAll<HTMLElement>('button, td[tabindex="0"]') ?? [],
    );
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i + 1) % items.length;
    items[next]!.focus();
  };

  const body = open ? (
    <CalendarBody
      bounds={bounds}
      today={today}
      selected={valid}
      onChoose={choose}
      onCancel={() => close()}
      autoFocus={!compact}
      headingId={headingId}
    />
  ) : null;

  return (
    <div className={`range-item date-field${error ? ' has-error' : ''}`}>
      <label htmlFor={inputId}>{field === 'From' ? P.dateFrom : P.dateTo}</label>
      <p className="help" id={helpId}>
        {P.dateHint}
      </p>
      <div className="range-msg" id={errId}>
        <FieldError message={error} />
      </div>
      <div className="date-control" ref={wrapRef}>
        <input
          id={inputId}
          name={name}
          className="input"
          type="text"
          autoComplete="off"
          spellCheck={false}
          value={value}
          aria-describedby={[helpId, error ? errId : null].filter(Boolean).join(' ')}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
          onBlur={(e) => onChange(normalizeOnBlur(e.target.value))}
        />
        <button
          ref={buttonRef}
          type="button"
          className="date-button"
          aria-label={buttonName}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={dialogId}
          onClick={() => (open ? close() : setOpen(true))}
        >
          <Icon name="calendar" />
        </button>
        {!compact && open ? (
          <div
            ref={popRef}
            id={dialogId}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className={`calendar-popover${place.right ? ' align-right' : ''}${place.above ? ' above' : ''}`}
            onKeyDown={onPopKey}
          >
            <span id={titleId} className="visually-hidden">
              {P.chooseDate(field)}
            </span>
            {body}
          </div>
        ) : null}
      </div>
      {compact ? (
        <Sheet
          id={dialogId}
          open={open}
          onClose={() => close()}
          title={P.chooseDate(field)}
          className="calendar-sheet"
          onOpened={() =>
            document
              .getElementById(dialogId)
              ?.querySelector<HTMLElement>('td[tabindex="0"]')
              ?.focus()
          }
        >
          {body}
        </Sheet>
      ) : null}
    </div>
  );
}
