'use client';

import {
  checkCustomRange,
  formatDisplayDate,
  formatTypedDate,
  HISTORY_RANGES,
  type HistoryScope,
  isHistoryRange,
  P,
  parseTypedDate,
  QUICK_RANGE_DAYS,
  rangeDays,
  toBounds,
  type DateProblem,
  type HistoryRange,
} from '@pvs/shared';
import { useEffect, useId, useRef, useState } from 'react';
import { DateField } from '@/components/DatePicker';
import { ErrorSummary } from '@/components/forms';
import { HistoryList } from '@/components/History';
import { Banner, Icon, ZeroState } from '@/components/ui';
import { loadAccountHistory, type HistoryData } from './actions';

const PAGE = 25;

interface Applied {
  range: HistoryRange;
  from: string | null;
  to: string | null;
}

/** "in the last 90 days", "this year", "from … to …"; null for All time (its own wording). */
function scopeOf(d: {
  range: HistoryRange;
  from: string | null;
  to: string | null;
}): HistoryScope | null {
  const n = QUICK_RANGE_DAYS[d.range];
  if (n) return { kind: 'last_days', days: n };
  if (d.range === 'this_year') return { kind: 'this_year' };
  if (d.range === 'custom' && d.from && d.to)
    return { kind: 'custom', from: formatDisplayDate(d.from), to: formatDisplayDate(d.to) };
  return null;
}

/**
 * LAYOUT-016 rev 2: Account history as a disclosure (collapsed on every visit, never opens by
 * itself), with a date range: five quick ranges that apply at once, and a custom From/To with typed
 * entry and the APG calendar, checked on Apply. n is always the server's count for the range.
 * Show more fetches in the page, keeping the range, the open state and the list's filters.
 */
export function AccountHistory({
  initial,
  timeZone,
  account,
}: {
  initial: HistoryData | null;
  timeZone: string;
  /**
   * LAYOUT-027b: one person's history at the end of Manage. It fetches its first page when Manage
   * opens (so the heading has its count), starts collapsed, and always shows the card list.
   */
  account?: string;
}) {
  const panelId = useId();
  const selectId = `${panelId}-range`;
  const [expanded, setExpanded] = useState(false);
  const [data, setData] = useState<HistoryData | null>(initial);
  const [select, setSelect] = useState<HistoryRange>(initial?.range ?? 'last_90');
  const [applied, setApplied] = useState<Applied>({
    range: initial?.range ?? 'last_90',
    from: null,
    to: null,
  });
  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');
  const [problems, setProblems] = useState<{ from?: DateProblem; to?: DateProblem }>({});
  const [summaryKey, setSummaryKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [failed, setFailed] = useState<null | 'load' | 'refused'>(
    initial || account ? null : 'load',
  );
  const [focusIndex, setFocusIndex] = useState<number | null>(null);
  const req = useRef(0);
  const selectRef = useRef<HTMLSelectElement>(null);
  const rowRef = useRef<HTMLTableCellElement>(null);
  const cardRef = useRef<HTMLParagraphElement>(null);
  const lastInitial = useRef(initial);

  const today = data?.today ?? initial?.today ?? null;
  const firstDay = data?.first_day ?? initial?.first_day ?? null;

  /** Fetches a range; the last request wins (§4.5). */
  const run = async (a: Applied, limit: number, opts: { more?: boolean } = {}) => {
    const id = ++req.current;
    const before = data?.lines.length ?? 0;
    if (!opts.more) setLoading(true);
    setSlow(false);
    setFailed(null);
    // A signed-out session redirects to S1 from the action itself (G5.5); a call that throws for
    // any other reason (network) is the existing load-failed state, never an endless skeleton.
    let r: Awaited<ReturnType<typeof loadAccountHistory>> | undefined;
    try {
      r = await loadAccountHistory(a.range, a.from, a.to, limit, account);
    } catch {
      r = undefined;
    }
    if (id !== req.current) return;
    setLoading(false);
    if (!r) {
      setFailed('load');
      return;
    }
    if (!r.ok) {
      setFailed(r.refused ? 'refused' : 'load');
      return;
    }
    setApplied(a);
    setData(r.data);
    setFocusIndex(opts.more && r.data.lines.length > before ? before : null);
  };

  // "Still loading" after 10 seconds (G5.1).
  useEffect(() => {
    if (!loading) return;
    const t = window.setTimeout(() => setSlow(true), 10000);
    return () => window.clearTimeout(t);
  }, [loading]);

  // Focus after Show more: the first newly loaded line (§4.5).
  useEffect(() => {
    if (focusIndex === null) return;
    const row = rowRef.current;
    const target = row && row.offsetParent !== null ? row : cardRef.current;
    target?.focus();
  }, [focusIndex, data]);

  // LAYOUT-027b: Manage mounts this fresh on every open; load the default range once.
  useEffect(() => {
    if (!account) return;
    const t = window.setTimeout(
      () => void run({ range: 'last_90', from: null, to: null }, PAGE),
      0,
    );
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);

  // After a save the page re-renders with fresh data: reload the range in effect so n and the
  // lines follow (§4.5 "While on the screen"). The section never opens by itself.
  useEffect(() => {
    if (lastInitial.current === initial) return;
    lastInitial.current = initial;
    void run(applied, Math.max(PAGE, data?.lines.length ?? PAGE));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const chooseRange = (v: string) => {
    if (!isHistoryRange(v)) return;
    setSelect(v);
    if (v === 'custom') {
      if (today && firstDay) {
        const pre = rangeDays(
          applied.range,
          today,
          firstDay,
          applied.from && applied.to ? { from: applied.from, to: applied.to } : undefined,
        );
        setFromText(formatTypedDate(pre.from));
        setToText(formatTypedDate(pre.to));
      }
      return; // nothing changes until Apply
    }
    setProblems({});
    void run({ range: v, from: null, to: null }, PAGE);
  };

  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!today || !firstDay) return;
    const c = checkCustomRange(fromText, toText, firstDay, today);
    setProblems(c.errors);
    if (c.errors.from || c.errors.to) {
      setSummaryKey((k) => k + 1);
      return;
    }
    void run({ range: 'custom', from: c.from!, to: c.to! }, PAGE);
  };

  const showAllTime = () => {
    setSelect('all_time');
    setProblems({});
    selectRef.current?.focus();
    void run({ range: 'all_time', from: null, to: null }, PAGE);
  };

  const message = (field: 'From' | 'To', p?: DateProblem) =>
    p ? P.dateError[p](field, firstDay ? formatDisplayDate(firstDay) : '') : undefined;
  const errors: Record<string, string> = {};
  if (problems.from) errors.from = message('From', problems.from)!;
  if (problems.to) errors.to = message('To', problems.to)!;

  const scope = data ? scopeOf(data) : null;
  const heading =
    data == null
      ? P.accountHistory
      : scope
        ? P.historyHeading(data.total, scope)
        : P.historyHeadingAllTime(data.total);
  const loaded = data?.lines.length ?? 0;
  const countLine =
    data == null
      ? ''
      : loaded < data.total
        ? scope
          ? P.historyShowing(loaded, data.total, scope)
          : P.historyShowingAllTime(loaded, data.total)
        : scope
          ? P.historyCount(data.total, scope)
          : P.historyCountAllTime(data.total);

  const fromParsed = parseTypedDate(fromText);
  const fromBounds = today && firstDay ? { min: firstDay, max: today } : null;
  const toB =
    today && firstDay
      ? toBounds(firstDay, today, fromParsed.kind === 'ok' ? fromParsed.date : null)
      : null;

  return (
    <section
      className={`history-section${account ? ' history-person' : ''}`}
      aria-labelledby={`${panelId}-h`}
    >
      <h2 id={`${panelId}-h`}>
        <button
          type="button"
          className="disclosure"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((o) => !o)}
        >
          <Icon name={expanded ? 'chevron-down' : 'chevron-right'} />
          <span className="font-h4">{heading}</span>
        </button>
      </h2>
      <div id={panelId} className="history-content" hidden={!expanded}>
        <ErrorSummary focusKey={summaryKey} errors={errors} order={['from', 'to']} />
        <form
          className={`range-row${select === 'custom' ? ' custom' : ''}`}
          onSubmit={apply}
          noValidate
        >
          <div className="range-item">
            <label htmlFor={selectId}>{P.dateRange}</label>
            <span aria-hidden="true" />
            <span aria-hidden="true" />
            <select
              ref={selectRef}
              id={selectId}
              className="select"
              value={select}
              onChange={(e) => chooseRange(e.target.value)}
            >
              {HISTORY_RANGES.map((r) => (
                <option key={r} value={r}>
                  {P.rangeOption[r]}
                </option>
              ))}
            </select>
          </div>
          {select === 'custom' && fromBounds && toB && today ? (
            <>
              <fieldset className="range-dates">
                <legend className="visually-hidden">{P.customRangeLegend}</legend>
                <DateField
                  name="from"
                  field="From"
                  value={fromText}
                  onChange={setFromText}
                  error={errors.from}
                  bounds={fromBounds}
                  today={today}
                />
                <DateField
                  name="to"
                  field="To"
                  value={toText}
                  onChange={setToText}
                  error={errors.to}
                  bounds={toB}
                  today={today}
                />
              </fieldset>
              <div className="range-item range-apply">
                <span aria-hidden="true" />
                <span aria-hidden="true" />
                <span aria-hidden="true" />
                <button type="submit" className="btn btn-secondary">
                  {P.applyRange}
                </button>
              </div>
            </>
          ) : null}
        </form>
        <p role="status" className="font-small muted history-count">
          {loading ? '' : countLine}
        </p>
        {failed === 'load' ? (
          <Banner kind="error" title={P.loadFailed}>
            <button
              type="button"
              className="btn btn-tertiary"
              onClick={() => void run(applied, PAGE)}
            >
              {P.tryAgain}
            </button>
          </Banner>
        ) : failed === 'refused' ? (
          <Banner kind="error" title={P.serverRefusal} />
        ) : null}
        <div className="history-list" aria-busy={loading || undefined}>
          {loading ? (
            <>
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton-row" aria-hidden="true" />
              ))}
              {slow ? <p className="font-small muted">{P.stillLoading}</p> : null}
            </>
          ) : data == null ? null : data.total === 0 ? (
            data.range === 'all_time' ? (
              <ZeroState icon="info" text={P.noChanges} />
            ) : (
              <div className="history-empty">
                <Icon name="calendar-search" size={28} />
                <p className="history-empty-title">{scope ? P.historyEmpty(scope) : P.noChanges}</p>
                <p className="font-small muted">{P.historyTryLonger}</p>
                <button type="button" className="btn btn-tertiary" onClick={showAllTime}>
                  {P.showAllTime}
                </button>
              </div>
            )
          ) : (
            <HistoryList
              lines={data.lines}
              timeZone={timeZone}
              focusIndex={focusIndex}
              focusRefs={{ row: rowRef, card: cardRef }}
            />
          )}
        </div>
        {!loading && data && loaded < data.total ? (
          <div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void run(applied, loaded + PAGE, { more: true })}
            >
              {P.showMore}
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
