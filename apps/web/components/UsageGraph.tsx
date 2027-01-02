'use client';

import {
  checkCustomRange,
  customRangeTooLong,
  formatDisplayDate,
  formatTypedDate,
  P,
  periodIsPartial,
  periodLabel,
  rangeDescription,
  timeZoneDisplay,
  tooltipText,
  usageAmountText,
  usageSummaryText,
  type DateProblem,
  type ItemUsage,
  type UsagePreferences,
  type ProductGroup,
  type UsageRange,
} from '@pvs/shared';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { loadItemUsageAction, saveUsagePreferencesAction } from '@/app/app/(shell)/usageActions';
import { DateField } from './DatePicker';
import { ErrorSummary } from './forms';
import { Banner, Icon, ProductGroupBadge, ZeroState } from './ui';
import { UsageDownload } from './UsageDownload';

const RANGES: UsageRange[] = ['30d', '90d', '12m', 'custom'];

export function UsageGraph({
  itemId,
  itemName,
  productGroup,
  initial,
  prefs,
  firstDay,
  today,
  timeZone,
  loadError,
}: {
  itemId: string;
  itemName: string;
  productGroup: ProductGroup;
  initial: ItemUsage | null;
  prefs: UsagePreferences | null;
  firstDay: string;
  today: string;
  timeZone: string;
  loadError: boolean;
}) {
  const headingId = 'usage-h';
  const rangeDescId = 'usage-range';
  const summaryId = 'usage-summary';
  const helpId = 'usage-help';
  const noteId = 'usage-history-note';
  const statusId = useId();
  const tableId = useId();
  const [range, setRange] = useState<UsageRange>('30d');
  const [applied, setApplied] = useState<{
    range: UsageRange;
    from: string | null;
    to: string | null;
  }>({ range: '30d', from: null, to: null });
  const [customOpen, setCustomOpen] = useState(false);
  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');
  const [problems, setProblems] = useState<{ from?: DateProblem | 'too_long'; to?: DateProblem }>(
    {},
  );
  const [summaryKey, setSummaryKey] = useState(0);
  const [data, setData] = useState<ItemUsage | null>(initial);
  const [showDispensed, setShowDispensed] = useState(prefs?.show_dispensed ?? true);
  const [showWasted, setShowWasted] = useState(prefs?.show_wasted ?? true);
  const savedPrefs = useRef(prefs ?? { show_dispensed: true, show_wasted: true });
  const [prefError, setPrefError] = useState(false);
  const [error, setError] = useState(loadError || !prefs);
  const [loading, setLoading] = useState(false);
  const [still, setStill] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [tip, setTip] = useState(false);
  const [announce, setAnnounce] = useState('');
  const [csvError, setCsvError] = useState(false);
  const req = useRef(0);
  const chartRef = useRef<HTMLDivElement>(null);
  const applyRef = useRef<HTMLButtonElement>(null);
  const customBtn = useRef<HTMLButtonElement>(null);

  const neverUsed = (data?.usage_entry_count ?? 0) === 0;
  const bothOff = !showDispensed && !showWasted;
  const rangeHasEntries = (data?.buckets ?? []).some((b) => b.dispensed > 0 || b.wasted > 0);

  const load = async (next: { range: UsageRange; from: string | null; to: string | null }) => {
    const id = ++req.current;
    setLoading(true);
    setStill(false);
    setError(false);
    setTip(false);
    const t = window.setTimeout(() => setStill(true), 10000);
    const res = await loadItemUsageAction(itemId, next.range, next.from, next.to);
    window.clearTimeout(t);
    if (id !== req.current) return;
    setLoading(false);
    if (!res.ok) {
      setError(true);
      return;
    }
    setData(res.data);
    setApplied(next);
    setActive(Math.max(0, res.data.buckets.length - 1));
    setAnnounce(
      usageSummaryText({
        data: res.data,
        itemName,
        showDispensed,
        showWasted,
      }),
    );
  };

  useEffect(() => {
    if (!loading) return;
    const t = window.setTimeout(() => setStill(true), 10000);
    return () => window.clearTimeout(t);
  }, [loading]);

  const savePrefs = async (d: boolean, w: boolean) => {
    const res = await saveUsagePreferencesAction(d, w);
    if (!res.ok) {
      setShowDispensed(savedPrefs.current.show_dispensed);
      setShowWasted(savedPrefs.current.show_wasted);
      setPrefError(true);
      return;
    }
    savedPrefs.current = { show_dispensed: d, show_wasted: w };
    setPrefError(false);
  };

  const selectRange = (next: UsageRange) => {
    setRange(next);
    if (next === 'custom') {
      setCustomOpen(true);
      if (data) {
        setFromText(formatTypedDate(data.from));
        setToText(formatTypedDate(data.to));
      }
      return;
    }
    setCustomOpen(false);
    setProblems({});
    void load({ range: next, from: null, to: null });
  };

  const applyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const c = checkCustomRange(fromText, toText, firstDay, today);
    const nextProblems: { from?: DateProblem | 'too_long'; to?: DateProblem } = { ...c.errors };
    if (c.from && c.to && customRangeTooLong(c.from, c.to)) nextProblems.from = 'too_long';
    setProblems(nextProblems);
    if (nextProblems.from || nextProblems.to) {
      setSummaryKey((k) => k + 1);
      return;
    }
    void load({ range: 'custom', from: c.from!, to: c.to! });
  };

  const cancelCustom = () => {
    setCustomOpen(false);
    setProblems({});
    setRange(applied.range);
    customBtn.current?.focus();
  };

  const message = (field: 'From' | 'To', p?: DateProblem | 'too_long') => {
    if (p === 'too_long') return P.usageRangeTooLong;
    return p ? P.dateError[p](field, formatDisplayDate(firstDay)) : undefined;
  };
  const fieldErrors: Record<string, string> = {};
  if (problems.from) fieldErrors.usageFrom = message('From', problems.from)!;
  if (problems.to) fieldErrors.usageTo = message('To', problems.to)!;

  const summary = data ? usageSummaryText({ data, itemName, showDispensed, showWasted }) : '';
  const bucket = data?.buckets[active];
  const tipText =
    data && bucket
      ? tooltipText({
          bucket,
          grouping: data.grouping,
          unit: data.unit,
          today: data.today,
          showDispensed,
          showWasted,
        })
      : '';

  const describedBy = [summaryId, helpId, data?.little_history ? noteId : null]
    .filter(Boolean)
    .join(' ');

  return (
    <section className="card usage-card" aria-labelledby={headingId}>
      <div className="usage-header">
        <div>
          <div className="usage-title-row">
            <h2 id={headingId} className="font-h3" tabIndex={-1}>
              {P.usageHeading}
            </h2>
            {productGroup === 'controlled_drug' ? (
              <ProductGroupBadge group="controlled_drug" />
            ) : null}
          </div>
          {data ? (
            <p id={rangeDescId} className="muted font-small">
              {rangeDescription({
                from: data.from,
                to: data.to,
                grouping: data.grouping,
                timeZoneLabel: timeZoneDisplay(timeZone),
              })}
            </p>
          ) : null}
        </div>
        <UsageDownload
          ariaLabel={P.usageDownloadUsage}
          screenHelp={P.usageDownloadScreenHelp}
          entriesHelp={P.usageDownloadEntriesHelp}
          screenDisabled={bothOff || neverUsed || error || loading}
          entriesDisabled={neverUsed || error || loading || !rangeHasEntries}
          screenDisabledHelp={bothOff ? P.usageDownloadNeedLine : undefined}
          entriesDisabledHelp={!rangeHasEntries ? P.usageDownloadNoEntries : undefined}
          disabled={neverUsed || error || loading}
          hrefFor={(choice) => {
            const q = new URLSearchParams({
              kind: 'item',
              choice,
              item: itemId,
              range: applied.range,
            });
            if (applied.range === 'custom' && applied.from && applied.to) {
              q.set('from', applied.from);
              q.set('to', applied.to);
            }
            return `/app/usage/export?${q}`;
          }}
          onDone={() => {
            setCsvError(false);
            setAnnounce(P.usageCsvStarted);
          }}
          onFail={() => setCsvError(true)}
        />
      </div>
      {csvError ? <Banner kind="error" title={P.usageCsvFailed} /> : null}
      {data?.little_history && !neverUsed ? (
        <Banner kind="info" title={P.usageLittleHistory} id={noteId} live={false} />
      ) : null}

      <div className="usage-controls">
        <div>
          <p id="usage-range-label" className="usage-control-label">
            {P.usageRangeLabel}
          </p>
          <div role="radiogroup" aria-labelledby="usage-range-label" className="usage-pills">
            {RANGES.map((r) => (
              <button
                key={r}
                ref={r === 'custom' ? customBtn : undefined}
                type="button"
                role="radio"
                aria-checked={range === r || (r === 'custom' && customOpen)}
                className={`usage-pill${range === r || (r === 'custom' && (customOpen || applied.range === 'custom')) ? ' on' : ''}`}
                aria-disabled={loading && !data ? true : undefined}
                onClick={() => selectRange(r)}
              >
                {range === r || (r === 'custom' && customOpen) ? <Icon name="check" /> : null}
                {P.usageRangeOption[r]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p id="usage-lines-label" className="usage-control-label">
            {P.usageLinesLabel}
          </p>
          <div role="group" aria-labelledby="usage-lines-label" className="usage-pills">
            <button
              type="button"
              className={`usage-pill${showDispensed ? ' on' : ''}`}
              aria-pressed={showDispensed}
              aria-disabled={neverUsed || error || (loading && !data) || undefined}
              onClick={() => {
                if (neverUsed || error) return;
                const next = !showDispensed;
                setShowDispensed(next);
                void savePrefs(next, showWasted);
                if (data) {
                  setAnnounce(
                    usageSummaryText({
                      data,
                      itemName,
                      showDispensed: next,
                      showWasted,
                    }),
                  );
                }
              }}
            >
              {showDispensed ? <Icon name="check" /> : <span className="usage-sample dispensed" />}
              {P.usageDispensed}
            </button>
            <button
              type="button"
              className={`usage-pill${showWasted ? ' on' : ''}`}
              aria-pressed={showWasted}
              aria-disabled={neverUsed || error || (loading && !data) || undefined}
              onClick={() => {
                if (neverUsed || error) return;
                const next = !showWasted;
                setShowWasted(next);
                void savePrefs(showDispensed, next);
                if (data) {
                  setAnnounce(
                    usageSummaryText({
                      data,
                      itemName,
                      showDispensed,
                      showWasted: next,
                    }),
                  );
                }
              }}
            >
              {showWasted ? <Icon name="check" /> : <span className="usage-sample wasted" />}
              {P.usageWasted}
            </button>
          </div>
        </div>
      </div>
      {prefError ? <Banner kind="error" title={P.usagePrefFailed} /> : null}

      {customOpen ? (
        <form className="usage-custom" onSubmit={applyCustom}>
          <fieldset>
            <legend>{P.customRangeLegend}</legend>
            <ErrorSummary
              errors={fieldErrors}
              order={['usageFrom', 'usageTo']}
              labels={{
                usageFrom: fieldErrors.usageFrom ?? '',
                usageTo: fieldErrors.usageTo ?? '',
              }}
              focusKey={summaryKey}
            />
            <div className="usage-custom-grid">
              <DateField
                name="usageFrom"
                className="usage-date-field"
                field="From"
                value={fromText}
                onChange={(t) => {
                  setFromText(t);
                  setProblems((p) => ({ ...p, from: undefined }));
                }}
                error={fieldErrors.usageFrom}
                bounds={{ min: firstDay, max: today }}
                today={today}
              />
              <DateField
                name="usageTo"
                className="usage-date-field"
                field="To"
                value={toText}
                onChange={(t) => {
                  setToText(t);
                  setProblems((p) => ({ ...p, to: undefined }));
                }}
                error={fieldErrors.usageTo}
                bounds={{ min: firstDay, max: today }}
                today={today}
              />
              <div className="usage-custom-actions">
                <button ref={applyRef} type="submit" className="btn btn-primary">
                  {P.applyRange}
                </button>
                <button type="button" className="btn btn-secondary" onClick={cancelCustom}>
                  {P.cancel}
                </button>
              </div>
            </div>
          </fieldset>
        </form>
      ) : null}

      {error ? (
        <Banner kind="error" title={P.loadFailed}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              document.getElementById(headingId)?.focus();
              void load(applied);
            }}
          >
            {P.tryAgain}
          </button>
        </Banner>
      ) : null}

      {loading ? (
        <div aria-busy="true">
          <p className="muted">{P.loading}</p>
          {still ? <p className="muted">{P.stillLoading}</p> : null}
          <div className="usage-skeleton skeleton-row" />
        </div>
      ) : null}

      {!loading && !error && data && neverUsed ? (
        <ZeroState icon="info" text={P.usageNeverTitle}>
          <p className="muted font-small">{P.usageNeverLine}</p>
        </ZeroState>
      ) : null}

      {!loading && !error && data && !neverUsed ? (
        <>
          <p id={summaryId}>{summary}</p>
          {!rangeHasEntries ? (
            <p className="muted">
              {P.usageRangeEmpty(formatDisplayDate(data.from), formatDisplayDate(data.to))}
            </p>
          ) : null}
          {bothOff ? (
            <ZeroState icon="info" text={P.usageBothOff} />
          ) : (
            <UsageChart
              data={data}
              itemName={itemName}
              showDispensed={showDispensed}
              showWasted={showWasted}
              active={active}
              setActive={setActive}
              tip={tip}
              setTip={setTip}
              tipText={tipText}
              describedBy={describedBy}
              chartRef={chartRef}
            />
          )}
          <ul aria-label={P.usageLegend} className="usage-legend">
            <li>
              <span className={`usage-sample dispensed${showDispensed ? '' : ' off'}`} />
              {showDispensed ? P.usageDispensed : P.usageDispensedOff}
            </li>
            <li>
              <span className={`usage-sample wasted${showWasted ? '' : ' off'}`} />
              {showWasted ? P.usageWasted : P.usageWastedOff}
            </li>
          </ul>
          {!bothOff ? (
            <p id={helpId} className="muted font-small">
              {P.usageChartHelp}
            </p>
          ) : null}
          {!bothOff ? (
            <>
              <button
                type="button"
                className="btn btn-tertiary usage-disclosure"
                aria-expanded={tableOpen}
                aria-controls={tableId}
                onClick={() => setTableOpen((o) => !o)}
              >
                <Icon name={tableOpen ? 'chevron-down' : 'chevron-right'} />
                {tableOpen ? P.usageHideTable : P.usageShowTable}
              </button>
              {tableOpen ? (
                <div className="table-container" id={tableId}>
                  <table className="data">
                    <caption>
                      {P.usageTableCaption(
                        itemName,
                        formatDisplayDate(data.from),
                        formatDisplayDate(data.to),
                      )}
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">{P.usagePeriodCol}</th>
                        {showDispensed ? (
                          <th scope="col" className="right">
                            {P.usageDispensed}
                          </th>
                        ) : null}
                        {showWasted ? (
                          <th scope="col" className="right">
                            {P.usageWasted}
                          </th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody>
                      {data.buckets.map((b) => (
                        <tr key={`${b.period_start}-${b.period_end}`}>
                          <th scope="row">
                            {periodLabel(b, data.grouping)}
                            {periodIsPartial(b, data.grouping) ? ` ${P.usagePartialPeriod}` : ''}
                            {b.period_end === data.today ? ` ${P.usageInProgress}` : ''}
                          </th>
                          {showDispensed ? (
                            <td className="right">{usageAmountText(b.dispensed, data.unit)}</td>
                          ) : null}
                          {showWasted ? (
                            <td className="right">{usageAmountText(b.wasted, data.unit)}</td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}

      <div id={statusId} className="visually-hidden" role="status" aria-live="polite">
        {announce}
      </div>
    </section>
  );
}

function UsageChart({
  data,
  itemName,
  showDispensed,
  showWasted,
  active,
  setActive,
  tip,
  setTip,
  tipText,
  describedBy,
  chartRef,
}: {
  data: ItemUsage;
  itemName: string;
  showDispensed: boolean;
  showWasted: boolean;
  active: number;
  setActive: (n: number) => void;
  tip: boolean;
  setTip: (v: boolean) => void;
  tipText: string;
  describedBy: string;
  chartRef: React.RefObject<HTMLDivElement | null>;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 926, h: 384 });
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setSize({ w: el.clientWidth, h: el.clientHeight });
    });
    ro.observe(el);
    setSize({ w: el.clientWidth || 926, h: el.clientHeight || 384 });
    return () => ro.disconnect();
  }, []);

  const values = data.buckets.flatMap((b) => [
    showDispensed ? Number(b.dispensed) : 0,
    showWasted ? Number(b.wasted) : 0,
  ]);
  const maxVal = Math.max(1, ...values);
  const ticks = niceTicks(maxVal);
  const yMax = ticks[ticks.length - 1] ?? 1;
  const pad = { l: 56, r: 108, t: 28, b: 52 };
  const plotW = Math.max(40, size.w - pad.l - pad.r);
  const plotH = Math.max(40, size.h - pad.t - pad.b);
  const n = data.buckets.length;
  const xAt = (i: number) => pad.l + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const yAt = (v: number) => pad.t + plotH - (v / yMax) * plotH;

  const line = (key: 'dispensed' | 'wasted') =>
    data.buckets.map((b, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i)} ${yAt(Number(b[key]))}`).join(' ');

  const labelIdx = useMemo(() => tickIndexes(n, 8, plotW), [n, plotW]);
  const lastDispY = yAt(Number(data.buckets[n - 1]?.dispensed ?? 0));
  const lastWasteY = yAt(Number(data.buckets[n - 1]?.wasted ?? 0));
  let dispLabelY = Math.max(pad.t + 12, lastDispY - 10);
  let wasteLabelY = Math.min(pad.t + plotH - 4, lastWasteY + 18);
  if (showDispensed && showWasted && Math.abs(dispLabelY - wasteLabelY) < 16) {
    dispLabelY = Math.max(pad.t + 12, Math.min(lastDispY, lastWasteY) - 12);
    wasteLabelY = Math.min(pad.t + plotH - 2, Math.max(lastDispY, lastWasteY) + 16);
    if (Math.abs(dispLabelY - wasteLabelY) < 16) {
      wasteLabelY = dispLabelY + 16;
    }
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActive(Math.max(0, active - 1));
      setTip(true);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActive(Math.min(n - 1, active + 1));
      setTip(true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActive(0);
      setTip(true);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActive(n - 1);
      setTip(true);
    } else if (e.key === 'Escape') {
      setTip(false);
    }
  };

  const pick = (clientX: number) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = clientX - rect.left;
    let best = 0;
    let dist = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(xAt(i) - x);
      if (d < dist) {
        dist = d;
        best = i;
      }
    }
    setActive(best);
  };

  return (
    <figure className="usage-figure">
      <div
        ref={(node) => {
          wrapRef.current = node;
          chartRef.current = node;
        }}
        className="usage-chart"
        role="slider"
        tabIndex={0}
        aria-orientation="horizontal"
        aria-label={P.usageChartName(itemName)}
        aria-describedby={describedBy}
        aria-valuemin={1}
        aria-valuemax={n}
        aria-valuenow={active + 1}
        aria-valuetext={tipText}
        onKeyDown={onKey}
        onFocus={() => setTip(true)}
        onBlur={() => setTip(false)}
        onMouseMove={(e) => {
          pick(e.clientX);
          setTip(true);
        }}
        onMouseLeave={() => {
          if (document.activeElement !== chartRef.current) setTip(false);
        }}
      >
        <svg width={size.w} height={size.h} aria-hidden="true">
          <text x={pad.l} y={16} className="usage-axis-title">
            {P.usageAmountAxis(data.unit)}
          </text>
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={pad.l}
                x2={pad.l + plotW}
                y1={yAt(t)}
                y2={yAt(t)}
                className={t === 0 ? 'usage-baseline' : 'usage-grid'}
              />
              <text x={pad.l - 8} y={yAt(t) + 4} textAnchor="end" className="usage-axis">
                {t}
              </text>
            </g>
          ))}
          {showDispensed ? (
            <path d={line('dispensed')} className="usage-line dispensed" fill="none" />
          ) : null}
          {showWasted ? (
            <path d={line('wasted')} className="usage-line wasted" fill="none" />
          ) : null}
          {data.buckets.map((b, i) => {
            const showMarker = data.grouping === 'day' || i === 0 || i === n - 1 || i === active;
            if (!showMarker) return null;
            return (
              <g key={b.period_start}>
                {showDispensed ? (
                  <circle
                    cx={xAt(i)}
                    cy={yAt(Number(b.dispensed))}
                    r={i === active ? 6 : 4}
                    className="usage-marker dispensed"
                  />
                ) : null}
                {showWasted ? (
                  <polygon
                    points={diamond(xAt(i), yAt(Number(b.wasted)), i === active ? 6 : 4)}
                    className="usage-marker wasted"
                  />
                ) : null}
              </g>
            );
          })}
          {tip ? (
            <line
              x1={xAt(active)}
              x2={xAt(active)}
              y1={pad.t}
              y2={pad.t + plotH}
              className="usage-guide"
            />
          ) : null}
          {labelIdx.map((i) => (
            <text
              key={data.buckets[i]!.period_start}
              x={xAt(i)}
              y={size.h - 12}
              textAnchor="middle"
              className="usage-axis"
            >
              {formatDisplayDate(data.buckets[i]!.period_start)}
            </text>
          ))}
          {showDispensed ? (
            <text x={Math.min(size.w - 4, xAt(n - 1) + 12)} y={dispLabelY} className="usage-direct">
              {P.usageDispensed}
            </text>
          ) : null}
          {showWasted ? (
            <text
              x={Math.min(size.w - 4, xAt(n - 1) + 12)}
              y={wasteLabelY}
              className="usage-direct"
            >
              {P.usageWasted}
            </text>
          ) : null}
        </svg>
        {tip ? (
          <div className="tooltip usage-tooltip" role="tooltip" aria-hidden="true">
            {tipText.split('. ').map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        ) : null}
      </div>
    </figure>
  );
}

function niceTicks(max: number): number[] {
  if (max <= 1) return [0, 1];
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((n) => n * mag).find((n) => n >= raw) ?? mag * 10;
  const top = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += step) out.push(Number(v.toFixed(3)));
  return out;
}

function tickIndexes(n: number, max: number, plotW: number): number[] {
  const labelW = 92;
  const fit = Math.max(2, Math.floor(plotW / labelW));
  const cap = Math.min(max, fit, n);
  if (n <= cap) {
    const step = Math.max(1, Math.ceil((n - 1) / Math.max(1, cap - 1)));
    const all: number[] = [];
    for (let i = 0; i < n; i += step) all.push(i);
    if (all[all.length - 1] !== n - 1) {
      if (n - 1 - all[all.length - 1]! < step && all.length > 1) all[all.length - 1] = n - 1;
      else all.push(n - 1);
    }
    return all;
  }
  const out = new Set<number>([0, n - 1]);
  const inner = cap - 2;
  for (let i = 1; i <= inner; i++) out.add(Math.round((i * (n - 1)) / (inner + 1)));
  const sorted = [...out].sort((a, b) => a - b);
  const kept: number[] = [];
  for (const idx of sorted) {
    const prev = kept[kept.length - 1];
    if (prev == null || idx === n - 1 || ((idx - prev) / Math.max(1, n - 1)) * plotW >= labelW) {
      kept.push(idx);
    }
  }
  if (kept[kept.length - 1] !== n - 1) kept.push(n - 1);
  // Always keep first and last; drop the inner label next to last if it would overlap.
  if (kept.length >= 3) {
    const last = kept[kept.length - 1]!;
    const prev = kept[kept.length - 2]!;
    if (((last - prev) / Math.max(1, n - 1)) * plotW < labelW) {
      kept.splice(kept.length - 2, 1);
    }
  }
  return kept;
}

function diamond(cx: number, cy: number, r: number): string {
  return `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`;
}
