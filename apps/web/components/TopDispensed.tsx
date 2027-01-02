'use client';

import {
  formatDisplayDate,
  P,
  topItemLabel,
  unitTabLabel,
  usageAmountText,
  type TopDispensed,
} from '@pvs/shared';
import Link from 'next/link';
import { useId, useState } from 'react';
import { loadTopDispensedAction } from '@/app/app/(shell)/usageActions';
import { Banner, Icon, ProductGroupBadge, ZeroState } from './ui';
import { UsageDownload } from './UsageDownload';

export function TopDispensedCard({
  initial,
  loadError,
}: {
  initial: TopDispensed | null;
  loadError: boolean;
}) {
  const headingId = 'top-h';
  const [data, setData] = useState(initial);
  const [error, setError] = useState(loadError);
  const [tab, setTab] = useState(initial?.default_unit ?? initial?.units[0]?.unit ?? '');
  const [csvError, setCsvError] = useState(false);
  const [announce, setAnnounce] = useState('');
  const statusId = useId();
  const empty = !data || data.units.length === 0;
  const current = data?.units.find((u) => u.unit === tab) ?? data?.units[0];

  const retry = async () => {
    document.getElementById(headingId)?.focus();
    const res = await loadTopDispensedAction();
    if (!res.ok) {
      setError(true);
      return;
    }
    setError(false);
    setData(res.data);
    setTab(res.data.default_unit ?? res.data.units[0]?.unit ?? '');
  };

  return (
    <section className="card usage-card" aria-labelledby={headingId}>
      <div className="usage-header">
        <div>
          <h2 id={headingId} className="font-h3" tabIndex={-1}>
            {P.usageTopHeading}
          </h2>
          {data ? (
            <p className="muted font-small">
              {P.usageTopPeriod(formatDisplayDate(data.from), formatDisplayDate(data.to))}
            </p>
          ) : null}
        </div>
        <UsageDownload
          ariaLabel={P.usageDownloadTop}
          screenHelp={P.usageTopScreenHelp(unitTabLabel(current?.unit ?? ''))}
          entriesHelp={P.usageTopEntriesHelp}
          disabled={empty || error}
          hrefFor={(choice) =>
            `/app/usage/export?${new URLSearchParams({
              kind: 'top',
              choice,
              unit: current?.unit ?? '',
            })}`
          }
          onDone={() => {
            setCsvError(false);
            setAnnounce(P.usageCsvStarted);
          }}
          onFail={() => setCsvError(true)}
        />
      </div>
      {csvError ? <Banner kind="error" title={P.usageCsvFailed} /> : null}
      {error ? (
        <Banner kind="error" title={P.loadFailed}>
          <button type="button" className="btn btn-secondary" onClick={() => void retry()}>
            {P.tryAgain}
          </button>
        </Banner>
      ) : null}
      {!error && empty ? (
        <div id="top-empty">
          <ZeroState icon="info" text={P.usageTopEmpty} />
        </div>
      ) : null}
      {!error && data && current ? (
        <>
          <div
            role="tablist"
            aria-label={P.usageTopUnit}
            aria-orientation="horizontal"
            className="usage-pills"
          >
            {data.units.map((u) => {
              const selected = u.unit === current.unit;
              return (
                <button
                  key={u.unit}
                  type="button"
                  role="tab"
                  id={`top-tab-${u.unit}`}
                  aria-selected={selected}
                  aria-controls={`top-panel-${u.unit}`}
                  tabIndex={selected ? 0 : -1}
                  className={`usage-pill${selected ? ' on' : ''}`}
                  onClick={() => setTab(u.unit)}
                  onKeyDown={(e) => {
                    const i = data.units.findIndex((x) => x.unit === current.unit);
                    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                      e.preventDefault();
                      const dir = e.key === 'ArrowRight' ? 1 : -1;
                      const next = data.units[(i + dir + data.units.length) % data.units.length]!;
                      setTab(next.unit);
                      document.getElementById(`top-tab-${next.unit}`)?.focus();
                    } else if (e.key === 'Home') {
                      e.preventDefault();
                      const first = data.units[0]!.unit;
                      setTab(first);
                      document.getElementById(`top-tab-${first}`)?.focus();
                    } else if (e.key === 'End') {
                      e.preventDefault();
                      const last = data.units[data.units.length - 1]!.unit;
                      setTab(last);
                      document.getElementById(`top-tab-${last}`)?.focus();
                    }
                  }}
                >
                  {selected ? <Icon name="check" /> : null}
                  {unitTabLabel(u.unit)}
                </button>
              );
            })}
          </div>
          {data.units.map((u) => {
            const names = u.items.map((it) => topItemLabel(it));
            return (
              <div
                key={u.unit}
                role="tabpanel"
                id={`top-panel-${u.unit}`}
                aria-labelledby={`top-tab-${u.unit}`}
                hidden={u.unit !== current.unit}
                tabIndex={-1}
              >
                <ol className="usage-top-list" start={1} role="list">
                  {u.items.map((item) => {
                    const label = topItemLabel(item);
                    const dup = names.filter((n) => n === label).length > 1;
                    const controlled = item.product_group === 'controlled_drug';
                    return (
                      <li key={item.item_id}>
                        <Link href={`/app/inventory/${item.item_id}`} className="usage-top-row">
                          <span className="visually-hidden">
                            {`${P.usageRankHidden(item.rank)}, ${label}${controlled ? `, ${P.productGroups.controlled_drug}` : ''}, ${usageAmountText(item.amount, item.unit)}`}
                          </span>
                          <span className="usage-top-rank" aria-hidden="true">
                            {item.rank}
                          </span>
                          <span className="usage-top-name" aria-hidden="true">
                            <span>{label}</span>
                            {dup && item.manufacturer ? (
                              <span className="muted font-small">{item.manufacturer}</span>
                            ) : null}
                            {controlled ? <ProductGroupBadge group="controlled_drug" /> : null}
                          </span>
                          <span className="usage-top-amount" aria-hidden="true">
                            {usageAmountText(item.amount, item.unit)}
                          </span>
                          <Icon name="chevron-right" />
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })}
        </>
      ) : null}
      <div id={statusId} className="visually-hidden" role="status" aria-live="polite">
        {announce}
      </div>
    </section>
  );
}
