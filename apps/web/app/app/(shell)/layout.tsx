import type { ReactNode } from 'react';
import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { requireShell } from '@/lib/session';

export default async function ShellLayout({ children }: { children: ReactNode }) {
  const ctx = await requireShell();
  return (
    <Suspense>
      <AppShell
        name={ctx.session.name}
        role={ctx.role}
        clinic={ctx.clinic}
        clinics={ctx.session.clinics}
        canSwitch={ctx.canSwitch}
      >
        {children}
      </AppShell>
    </Suspense>
  );
}
