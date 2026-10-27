import {
  formatDisplayDate,
  isAdminRole,
  itemLabel,
  P,
  pickReminder,
  type SwitchReminderRow,
} from '@pvs/shared';
import type { ReactNode } from 'react';
import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { SwitchReminder } from '@/components/SwitchReminder';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';

export default async function ShellLayout({ children }: { children: ReactNode }) {
  const ctx = await requireShell();
  const supabase = await supabaseServer();
  // PVS-028a addendum: switches whose date has come apply on page load (a scheduled job can run
  // the same function; see the deploy notes). Then the IM's or Owner's soonest reminder (§3.13).
  await supabase.rpc('apply_due_switches', { p_clinic: ctx.clinic.id });
  let reminder: ReactNode = null;
  if (isAdminRole(ctx.role)) {
    const { data } = await supabase.rpc('my_switch_reminders', { p_clinic: ctx.clinic.id });
    const pick = pickReminder((data ?? []) as SwitchReminderRow[]);
    if (pick) {
      const r = pick.first;
      reminder = (
        <SwitchReminder
          key={r.switch_id}
          switchId={r.switch_id}
          itemId={r.item_id}
          label={itemLabel({
            name: r.name,
            product_group: r.product_group,
            strength: r.strength,
            dosage_form: r.dosage_form,
          })}
          group={P.productGroups[r.to_group]}
          n={r.days}
          date={formatDisplayDate(r.effective_on)}
          more={pick.more}
        />
      );
    }
  }
  return (
    <Suspense>
      <AppShell
        name={ctx.session.name}
        role={ctx.role}
        clinic={ctx.clinic}
        clinics={ctx.session.clinics}
        canSwitch={ctx.canSwitch}
        reminder={reminder}
      >
        {children}
      </AppShell>
    </Suspense>
  );
}
