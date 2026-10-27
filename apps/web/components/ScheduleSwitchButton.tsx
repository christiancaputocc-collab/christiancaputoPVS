'use client';

import type { IsoDate } from '@pvs/shared';
import { P } from '@pvs/shared';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ScheduleSwitch, type SwitchItem } from './ScheduleSwitch';

/**
 * S2 "Schedule a switch" in the Item detail head (IM and Owner, web, hidden while a switch is
 * pending; LAYOUT-028a §3.11 "Entry"). After a confirm, Item detail shows S32.
 */
export function ScheduleSwitchButton({ item, today }: { item: SwitchItem; today: IsoDate }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  return (
    <>
      <button ref={ref} type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
        {P.scheduleSwitch}
      </button>
      {open ? (
        <ScheduleSwitch
          item={item}
          today={today}
          onClose={() => {
            setOpen(false);
            const el = ref.current;
            requestAnimationFrame(() => {
              if (el && el.isConnected) el.focus();
            });
          }}
          onDone={(ok) => {
            setOpen(false);
            const q = new URLSearchParams({
              saved: ok.status === 'done' ? 'switch_done' : 'switch_scheduled',
              to: ok.to,
              date: ok.date,
            });
            router.replace(`/app/inventory/${item.id}?${q}`);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
