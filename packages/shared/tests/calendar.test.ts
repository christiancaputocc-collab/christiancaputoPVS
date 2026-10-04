import { describe, expect, it } from 'vitest';
import {
  addMonths,
  addYears,
  canGoToNextMonth,
  canGoToPreviousMonth,
  checkCustomRange,
  endOfWeek,
  initialFocusDate,
  monthGrid,
  moveFocus,
  formatDisplayDate,
  formatTypedDate,
  MONTHS_SHORT,
  normalizeOnBlur,
  parseTypedDate,
  rangeDays,
  startOfWeek,
  toBounds,
  weekday,
} from '../src';

// The Designer's mockup calendar (LAYOUT-016 §4.10): clinic today Saturday 2026-10-03, first day
// Wednesday 2026-04-22.
const TODAY = '2026-10-03';
const FIRST = '2026-04-22';
const B = { min: FIRST, max: TODAY };

describe('weeks start on Sunday (SITEMAP decision 43)', () => {
  it('knows the weekday of the bounds', () => {
    expect(weekday(TODAY)).toBe(6); // Saturday
    expect(weekday(FIRST)).toBe(3); // Wednesday
  });
  it('starts and ends weeks on Sunday and Saturday', () => {
    expect(startOfWeek(TODAY)).toBe('2026-09-27');
    expect(endOfWeek(TODAY)).toBe('2026-10-03');
    expect(startOfWeek('2026-09-27')).toBe('2026-09-27');
    expect(endOfWeek('2026-11-01')).toBe('2026-11-07');
  });
  it('lays October 2026 out Sunday-first with blank neighbour days', () => {
    const g = monthGrid({ y: 2026, m: 10 });
    expect(g[0]).toEqual([null, null, null, null, '2026-10-01', '2026-10-02', '2026-10-03']);
    expect(g.at(-1)).toEqual([
      '2026-10-25',
      '2026-10-26',
      '2026-10-27',
      '2026-10-28',
      '2026-10-29',
      '2026-10-30',
      '2026-10-31',
    ]);
    expect(g.every((w) => w.length === 7)).toBe(true);
  });
  it('lays a Sunday-first month out with no leading blanks (November 2026)', () => {
    expect(monthGrid({ y: 2026, m: 11 })[0]![0]).toBe('2026-11-01');
  });
});

describe('the min date and today bound the calendar (check 67, decision 42)', () => {
  it('disables the month buttons at the bounds', () => {
    expect(canGoToNextMonth({ y: 2026, m: 10 }, B)).toBe(false);
    expect(canGoToPreviousMonth({ y: 2026, m: 10 }, B)).toBe(true);
    expect(canGoToPreviousMonth({ y: 2026, m: 4 }, B)).toBe(false);
  });
  it('a clinic added today allows only today', () => {
    const one = { min: TODAY, max: TODAY };
    expect(canGoToPreviousMonth({ y: 2026, m: 10 }, one)).toBe(false);
    expect(canGoToNextMonth({ y: 2026, m: 10 }, one)).toBe(false);
  });
  it('opens on the field date, else today, else the nearest allowed day', () => {
    expect(initialFocusDate('2026-05-01', TODAY, B)).toBe('2026-05-01');
    expect(initialFocusDate('2026-01-01', TODAY, B)).toBe(TODAY);
    expect(initialFocusDate(null, TODAY, B)).toBe(TODAY);
    expect(initialFocusDate(null, TODAY, { min: '2026-10-05', max: '2026-10-09' })).toBe(
      '2026-10-05',
    );
  });
  it("From sets To's minimum; To never limits From", () => {
    expect(toBounds(FIRST, TODAY, '2026-09-01')).toEqual({ min: '2026-09-01', max: TODAY });
    expect(toBounds(FIRST, TODAY, null)).toEqual(B);
    expect(toBounds(FIRST, TODAY, '2020-01-01')).toEqual(B); // an out-of-bounds From is ignored
  });
});

describe('APG keyboard navigation (§4.2.2)', () => {
  it('moves by day and week', () => {
    expect(moveFocus('2026-10-01', 'ArrowLeft', false, B)).toBe('2026-09-30');
    expect(moveFocus('2026-09-30', 'ArrowRight', false, B)).toBe('2026-10-01');
    expect(moveFocus('2026-10-01', 'ArrowUp', false, B)).toBe('2026-09-24');
    expect(moveFocus('2026-09-24', 'ArrowDown', false, B)).toBe('2026-10-01');
  });
  it('Home and End go to Sunday and Saturday', () => {
    expect(moveFocus('2026-10-01', 'Home', false, B)).toBe('2026-09-27');
    expect(moveFocus('2026-10-01', 'End', false, B)).toBe('2026-10-03');
  });
  it('PageUp/PageDown move a month, clamped to the month length', () => {
    expect(moveFocus('2026-07-31', 'PageUp', false, B)).toBe('2026-06-30');
    expect(addMonths('2024-03-31', -1)).toBe('2024-02-29');
    expect(moveFocus('2026-08-31', 'PageDown', false, B)).toBe('2026-09-30');
  });
  it('Shift+PageUp/PageDown move a year (clamped for 29 February)', () => {
    expect(addYears('2024-02-29', 1)).toBe('2025-02-28');
    const wide = { min: '2020-01-01', max: '2026-10-03' };
    expect(moveFocus('2026-05-10', 'PageUp', true, wide)).toBe('2025-05-10');
  });
  it('disabled days inside an allowed month still take focus', () => {
    // Oct 4 is after today, but October has allowed days.
    expect(moveFocus(TODAY, 'ArrowRight', false, B)).toBe('2026-10-04');
    expect(moveFocus('2026-04-22', 'ArrowLeft', false, B)).toBe('2026-04-21');
  });
  it('a key that would leave for a month entirely outside the bounds does nothing', () => {
    expect(moveFocus('2026-10-31', 'ArrowRight', false, B)).toBe('2026-10-31');
    expect(moveFocus(TODAY, 'PageDown', false, B)).toBe(TODAY);
    expect(moveFocus('2026-04-01', 'ArrowLeft', false, B)).toBe('2026-04-01');
    expect(moveFocus(TODAY, 'PageDown', true, B)).toBe(TODAY);
  });
});

describe('typed entry (§4.2.1)', () => {
  it('accepts ISO with tolerance', () => {
    expect(parseTypedDate('2026-10-03')).toEqual({ kind: 'ok', date: '2026-10-03' });
    expect(parseTypedDate('  2026/9/7 ')).toEqual({ kind: 'ok', date: '2026-09-07' });
    expect(parseTypedDate('2026.10.3')).toEqual({ kind: 'ok', date: '2026-10-03' });
    expect(parseTypedDate('2026 10 03')).toEqual({ kind: 'ok', date: '2026-10-03' });
    expect(parseTypedDate('2026, 10, 03')).toEqual({ kind: 'ok', date: '2026-10-03' });
  });
  it("accepts MM/DD/YYYY, the owner's typed format (PVS-022)", () => {
    expect(parseTypedDate('10/02/2026')).toEqual({ kind: 'ok', date: '2026-10-02' });
    expect(parseTypedDate(' 6/8/2026 ')).toEqual({ kind: 'ok', date: '2026-06-08' });
    expect(parseTypedDate('10-2-2026')).toEqual({ kind: 'ok', date: '2026-10-02' });
    expect(parseTypedDate('03/10/2026')).toEqual({ kind: 'ok', date: '2026-03-10' }); // month first
    expect(parseTypedDate('02/29/2026').kind).toBe('not_real');
    expect(parseTypedDate('13/01/2026').kind).toBe('not_real'); // day-first is not read
    expect(parseTypedDate('02/29/2028').kind).toBe('ok');
  });
  it('refuses two-digit years, other orders, words and times', () => {
    expect(parseTypedDate('26-10-03').kind).toBe('unreadable');
    expect(parseTypedDate('10/02/26').kind).toBe('unreadable');
    expect(parseTypedDate('2026/10').kind).toBe('unreadable');
    expect(parseTypedDate('Oct 2, 2026').kind).toBe('unreadable');
    expect(parseTypedDate('10/02/2026 2:05 PM').kind).toBe('unreadable');
    expect(parseTypedDate('yesterday').kind).toBe('unreadable');
    expect(parseTypedDate('2026-10-03 10:00').kind).toBe('unreadable');
    expect(parseTypedDate('   ').kind).toBe('empty');
  });
  it('tells a non-existent date apart', () => {
    expect(parseTypedDate('2026-09-31').kind).toBe('not_real');
    expect(parseTypedDate('2026-02-29').kind).toBe('not_real');
    expect(parseTypedDate('2028-02-29').kind).toBe('ok');
    expect(parseTypedDate('2026-13-01').kind).toBe('not_real');
  });
  it('rewrites on blur to MM/DD/YYYY only what reads as one date, never to the display format', () => {
    expect(normalizeOnBlur('9/7/2026')).toBe('09/07/2026');
    expect(normalizeOnBlur(' 10/02/2026 ')).toBe('10/02/2026');
    expect(normalizeOnBlur(' 2026/9/7')).toBe('09/07/2026');
    expect(normalizeOnBlur('02/30/2026')).toBe('02/30/2026');
    expect(normalizeOnBlur('next week')).toBe('next week');
  });
  it('shows dates as "Oct 9, 2026" and types them as "10/02/2026"', () => {
    expect(formatDisplayDate('2026-10-09')).toBe('Oct 9, 2026');
    expect(formatDisplayDate('2026-09-30')).toBe('Sep 30, 2026');
    expect(formatDisplayDate('2027-01-01')).toBe('Jan 1, 2027');
    expect(formatTypedDate('2026-10-02')).toBe('10/02/2026');
    expect(formatTypedDate('2026-06-08')).toBe('06/08/2026');
    expect(MONTHS_SHORT).toHaveLength(12);
  });
});

describe('Apply checks (§4.3)', () => {
  it('stops at the first failure per field, in order', () => {
    expect(checkCustomRange('', 'x', FIRST, TODAY).errors).toEqual({
      from: 'empty',
      to: 'unreadable',
    });
    expect(checkCustomRange('2026-02-30', '2026-10-04', FIRST, TODAY).errors).toEqual({
      from: 'not_real',
      to: 'after_today',
    });
    expect(checkCustomRange('2026-04-21', TODAY, FIRST, TODAY).errors).toEqual({
      from: 'before_first_day',
    });
  });
  it('reports To before From on To, only when both are valid', () => {
    expect(checkCustomRange('2026-10-02', '2026-10-01', FIRST, TODAY).errors).toEqual({
      to: 'order',
    });
    expect(checkCustomRange('2026-10-02', '', FIRST, TODAY).errors).toEqual({ to: 'empty' });
  });
  it('accepts a single day and the bounds themselves', () => {
    expect(checkCustomRange(FIRST, FIRST, FIRST, TODAY)).toEqual({
      errors: {},
      from: FIRST,
      to: FIRST,
    });
    expect(checkCustomRange(FIRST, TODAY, FIRST, TODAY).to).toBe(TODAY);
  });
});

describe('Custom pre-fill from the range in effect (§4.2)', () => {
  it('uses the quick range days, never before the first day', () => {
    expect(rangeDays('last_7', TODAY, FIRST)).toEqual({ from: '2026-09-27', to: TODAY });
    expect(rangeDays('this_year', TODAY, FIRST)).toEqual({ from: FIRST, to: TODAY });
    expect(rangeDays('all_time', TODAY, FIRST)).toEqual({ from: FIRST, to: TODAY });
    expect(rangeDays('last_90', TODAY, '2026-01-01')).toEqual({ from: '2026-07-06', to: TODAY });
    expect(rangeDays('custom', TODAY, FIRST, { from: '2026-05-01', to: '2026-05-02' })).toEqual({
      from: '2026-05-01',
      to: '2026-05-02',
    });
  });
});
