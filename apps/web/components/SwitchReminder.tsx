'use client';

import { P } from '@pvs/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { dismissReminder } from '@/app/app/(shell)/inventory/switchActions';
import { Icon } from './ui';

/**
 * PVS-028a addendum A8 (LAYOUT-028a §3.13): the reminder banner. Not a pop-up and not a live
 * region; it never takes focus. S27 clamps at 2 lines with the full text kept for screen readers
 * and in the tooltip. The screen places it.
 */
export function SwitchReminder({
  switchId,
  label,
  group,
  n,
  date,
  more,
  itemId,
}: {
  switchId: string;
  label: string;
  group: string;
  n: number;
  date: string;
  more: number;
  itemId: string;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const text = P.switchReminder(label, group, n, date);
  const moreText = more > 0 ? P.switchRemindersMore(more) : '';
  return (
    <section className="pv-reminder" aria-label={[text, moreText].filter(Boolean).join(' ')}>
      <div className="banner banner-info">
        <Icon name="info" />
        <div>
          <p className="pv-clamp" title={text}>
            {text}
          </p>
          <Link href={`/app/inventory/${itemId}`} className="btn btn-tertiary">
            {P.reviewSwitch}
          </Link>
          {moreText ? <p className="pv-more">{moreText}</p> : null}
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label={P.dismissReminder}
          aria-disabled={busy || undefined}
          onClick={() =>
            start(async () => {
              await dismissReminder(switchId);
              router.refresh();
              // Focus: the next banner if one replaces it, otherwise the page H1 (§3.13).
              window.setTimeout(() => {
                const next = document.querySelector<HTMLElement>('.pv-reminder .icon-button');
                (next ?? document.querySelector<HTMLElement>('main h1'))?.focus();
              }, 300);
            })
          }
        >
          <Icon name="x" />
        </button>
      </div>
    </section>
  );
}
