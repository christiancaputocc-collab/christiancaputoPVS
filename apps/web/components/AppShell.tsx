'use client';

import { P, ROLE_LABELS, screensFor, type Role, type SessionClinic } from '@pvs/shared';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { chooseClinic, signOut } from '@/app/app/auth-actions';
import { AddClinicForm } from './ClinicDialogs';
import { CancelButton, Dialog } from './Dialog';
import { sendAppReport, type ReportState } from '@/app/app/(shell)/inventory/switchActions';
import { ErrorSummary, Field, SubmitButton, useFormAction } from './forms';
import { SwitchDialog } from './SwitchDialog';
import { Badge, Banner, Icon } from './ui';

const NAV: Record<string, { href: string; label: string }> = {
  inventory: { href: '/app/inventory', label: P.nav.inventory },
  locations: { href: '/app/locations', label: P.nav.locations },
  users: { href: '/app/users', label: P.nav.users },
  settings: { href: '/app/settings', label: P.nav.settings },
};

export function ClinicRows({
  clinics,
  currentId,
  back,
  onCurrent,
}: {
  clinics: SessionClinic[];
  currentId?: string;
  back?: string;
  onCurrent?: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <ul className="clinic-rows">
      {clinics.map((c) => {
        const current = c.id === currentId;
        return (
          <li key={c.id}>
            <form
              action={chooseClinic}
              onSubmit={(e) => {
                if (current) {
                  e.preventDefault();
                  onCurrent?.();
                } else setBusy(c.id);
              }}
            >
              <input type="hidden" name="clinic_id" value={c.id} />
              <input type="hidden" name="back" value={back ?? ''} />
              <button
                type="submit"
                className={`clinic-row${current ? ' current' : ''}`}
                disabled={busy !== null && busy !== c.id}
                aria-busy={busy === c.id || undefined}
              >
                <span>
                  <span className="name">{c.name}</span>
                  {c.address ? (
                    <span className="address" style={{ display: 'block' }}>
                      {c.address}
                    </span>
                  ) : null}
                </span>
                {current ? (
                  <Badge kind="badge-controlled" icon="check">
                    {P.current}
                  </Badge>
                ) : (
                  <Icon name="chevron-right" />
                )}
              </button>
            </form>
          </li>
        );
      })}
    </ul>
  );
}

/** PVS-027: the first item opens Account settings (details, Change password, Sign out other
 * devices) for every role. The shell only renders once a temporary password is replaced (S1b). */
export function AccountMenu({
  name,
  role,
  clinicName = '',
  accountSettings = true,
}: {
  name: string;
  role: Role;
  clinicName?: string;
  accountSettings?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  return (
    <div className="account-menu" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        className="account-button"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={`${P.account}: ${name}, ${ROLE_LABELS[role]}`}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="user" />
        <span className="account-text">
          <span className="name">{name}</span>
          <span className="role">{ROLE_LABELS[role]}</span>
        </span>
        <span className="account-chevron">
          <Icon name="chevron-down" />
        </span>
      </button>
      {open ? (
        <div className="menu-popover">
          {/* LAYOUT-027 §2 D: first item, same look as Sign out. */}
          {accountSettings ? (
            <Link href="/app/account" className="btn btn-tertiary" onClick={() => setOpen(false)}>
              <Icon name="user" />
              {P.accountSettings}
            </Link>
          ) : null}
          {accountSettings ? (
            <button
              type="button"
              className="btn btn-tertiary"
              onClick={() => {
                setOpen(false);
                setReportOpen(true);
              }}
            >
              <Icon name="info" />
              {P.reportIssue}
            </button>
          ) : null}
          <form action={signOut}>
            <button type="submit" className="btn btn-tertiary">
              <Icon name="log-out" />
              {P.signOut}
            </button>
          </form>
        </div>
      ) : null}
      <AppReportDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        screen={pathname ?? '/app/inventory'}
        clinicName={clinicName}
        role={role}
      />
    </div>
  );
}

function AppReportDialog({
  open,
  onClose,
  screen,
  clinicName,
  role,
}: {
  open: boolean;
  onClose: () => void;
  screen: string;
  clinicName: string;
  role: Role;
}) {
  const [state, onSubmit, pending] = useFormAction<ReportState>(sendAppReport, {});
  return (
    <SwitchDialog
      open={open}
      onClose={onClose}
      title={P.reportIssueTitle}
      footer={
        <>
          <SubmitButton pending={pending} form="pv-app-report-form">
            {P.sendReport}
          </SubmitButton>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {P.cancel}
          </button>
        </>
      }
    >
      <form id="pv-app-report-form" className="form-stack" onSubmit={onSubmit} noValidate>
        <ErrorSummary errors={state.errors ?? {}} order={['details']} focusKey={state.stamp} />
        {state.failed ? <Banner kind="error" title={P.reportSendFailed} /> : null}
        <input type="hidden" name="screen" value={screen} />
        <p style={{ margin: 0 }}>{P.appReportHelp}</p>
        <p className="muted" style={{ margin: 0 }}>
          {P.appReportIncludes(screen, clinicName, ROLE_LABELS[role])}
        </p>
        <Field name="details" label={P.reportDetailsLabel} error={state.errors?.details}>
          {({ id, describedBy }) => (
            <textarea
              id={id}
              name="details"
              className="input"
              rows={3}
              aria-required="true"
              aria-describedby={describedBy}
              aria-invalid={state.errors?.details ? true : undefined}
            />
          )}
        </Field>
      </form>
    </SwitchDialog>
  );
}

export function AppBar({
  clinic,
  children,
  menuButton,
}: {
  clinic?: SessionClinic;
  children?: ReactNode;
  menuButton?: ReactNode;
}) {
  return (
    <header className="appbar">
      <div className="appbar-inner">
        {menuButton}
        {/* Not a link (A4). In the first 15% of the bar (BRAND). */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/pvs-logo-horizontal-reversed.svg"
          alt={P.logoAlt}
          className="appbar-logo appbar-logo-full"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/pvs-mark-reversed.svg" alt={P.logoAlt} className="appbar-logo-mark" />
        {clinic ? (
          <>
            <span className="appbar-divider" aria-hidden="true" />
            {/* LAYOUT-020 item 1: both visible lines may be cut with an ellipsis, so screen
                readers get the full name from visually hidden text instead (no title tooltip). */}
            <div className="clinic-context">
              <span className="font-label-caps" aria-hidden="true">
                {P.clinic}
              </span>
              <span className="clinic-name" aria-hidden="true">
                {clinic.name}
              </span>
              <span className="visually-hidden">{`${P.clinic}: ${clinic.name}`}</span>
            </div>
          </>
        ) : null}
        {children}
      </div>
      <div className="appbar-rule" aria-hidden="true" />
    </header>
  );
}

export function AppShell({
  name,
  role,
  clinic,
  clinics,
  canSwitch,
  children,
  reminder,
}: {
  name: string;
  role: Role;
  clinic: SessionClinic;
  clinics: SessionClinic[];
  canSwitch: boolean;
  children: ReactNode;
  /** PVS-028a addendum §3.13: the switch reminder, first in main on every program page. */
  reminder?: ReactNode;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [switchOpen, setSwitchOpen] = useState(false);
  // PVS-027: Add clinic lives in the switcher (web only); the dialog shows its form in place.
  const [adding, setAdding] = useState(false);
  const closeSwitcher = () => {
    setSwitchOpen(false);
    setAdding(false);
  };
  const [navOpen, setNavOpen] = useState(false);
  const saved = params.get('saved');
  useEffect(() => {
    if (!saved) return;
    const main = document.getElementById('main');
    if (!main) return;
    const focusBanner = () => {
      const b = main.querySelector<HTMLElement>('.banner[tabindex="-1"]');
      if (b) {
        b.focus();
        return true;
      }
      return false;
    };
    if (focusBanner()) {
      const raf = requestAnimationFrame(() => {
        focusBanner();
      });
      return () => cancelAnimationFrame(raf);
    }
    const obs = new MutationObserver(() => {
      if (focusBanner()) obs.disconnect();
    });
    obs.observe(main, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [pathname, saved, params, children]);
  const switched = params.get('switched');
  const switchedClinic = switched ? clinics.find((c) => c.id === switched) : undefined;
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastPaused = useRef(false);
  useEffect(() => {
    if (!switchedClinic) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show the toast once after a switch
    setToast(P.nowViewing(switchedClinic.name));
    document.querySelector<HTMLElement>('main h1')?.focus();
    router.replace(pathname);
  }, [switchedClinic, router, pathname]);
  useEffect(() => {
    if (!toast) return;
    const tick = () => {
      toastTimer.current = setTimeout(() => (toastPaused.current ? tick() : setToast(null)), 6000);
    };
    tick();
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [toast]);
  const screens = screensFor(role);
  const back = pathname.startsWith('/app/inventory/') ? '/app/inventory' : pathname;
  return (
    <>
      <a href="#main" className="skip-link">
        {P.skipToContent}
      </a>
      <AppBar
        clinic={clinic}
        menuButton={
          <button
            type="button"
            className="btn-inverse-link menu-toggle"
            aria-expanded={navOpen}
            aria-controls="main-nav"
            onClick={() => setNavOpen((o) => !o)}
          >
            <Icon name="menu" size={24} />
            <span className="visually-hidden">{P.menu}</span>
          </button>
        }
      >
        {canSwitch ? (
          <button
            type="button"
            className="btn-inverse-link switch-clinic"
            aria-label={P.switchClinic}
            onClick={() => setSwitchOpen(true)}
          >
            <Icon name="arrow-right-left" />
            {/* Compact width shows the existing short label; the name stays the full one. */}
            <span className="switch-label-full">{P.switchClinic}</span>
            <span className="switch-label-short">{P.switchShort}</span>
          </button>
        ) : null}
        <span className="appbar-spacer" />
        <AccountMenu name={name} role={role} clinicName={clinic.name} />
      </AppBar>
      <div className="shell">
        <nav id="main-nav" aria-label={P.mainNav} className={`sidenav${navOpen ? ' open' : ''}`}>
          <ul>
            {screens.map((s) => {
              const item = NAV[s]!;
              const current = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <li key={s}>
                  <Link
                    href={item.href}
                    aria-current={current ? 'page' : undefined}
                    onClick={() => setNavOpen(false)}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <main id="main" className="content" tabIndex={-1}>
          <div className="content-inner">
            {reminder}
            {children}
          </div>
        </main>
      </div>
      {canSwitch ? (
        <Dialog
          open={switchOpen}
          onClose={closeSwitcher}
          title={adding ? P.addClinic : P.switchClinicTitle}
        >
          {adding ? (
            <AddClinicForm
              onDone={(m) => {
                closeSwitcher();
                setToast(m);
              }}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <>
              <p className="muted font-small" style={{ marginBottom: 'var(--space-4)' }}>
                {P.switchClinicHelp}
              </p>
              <ClinicRows
                clinics={clinics}
                currentId={clinic.id}
                back={back}
                onCurrent={closeSwitcher}
              />
              {role === 'owner' ? (
                <div className="switcher-add" style={{ marginTop: 'var(--space-4)' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setAdding(true)}
                  >
                    <Icon name="plus" />
                    {P.addClinic}
                  </button>
                </div>
              ) : null}
              <div className="dialog-actions">
                <CancelButton onClick={closeSwitcher} />
              </div>
            </>
          )}
        </Dialog>
      ) : null}
      {toast ? (
        <div
          className="toast"
          role="status"
          onMouseEnter={() => (toastPaused.current = true)}
          onMouseLeave={() => (toastPaused.current = false)}
          onFocus={() => (toastPaused.current = true)}
          onBlur={() => (toastPaused.current = false)}
        >
          <Icon name="circle-check" />
          <span>{toast}</span>
          <button
            type="button"
            className="icon-button"
            aria-label={P.close}
            onClick={() => setToast(null)}
          >
            <Icon name="x" />
          </button>
        </div>
      ) : null}
    </>
  );
}
