import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { P } from '@pvs/shared';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/app/inventory',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/app/auth-actions', () => ({
  chooseClinic: async () => undefined,
  signOut: async () => undefined,
}));
vi.mock('@/app/app/(shell)/inventory/switchActions', () => ({
  sendAppReport: async () => ({}),
}));

import { AppShell } from '../components/AppShell';
import { PageReportButton, UnifiedReportDialog } from '../components/Feedback';

// PVS-033 (BRIEF-033): visible Something's wrong button, unified form, privacy reminder.
// PVS-033C: the thumbs rating is replaced by "Report an issue with this page".
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const REMINDER = 'Please do not include pet-owner or patient names.';
const clinic = { id: 'c1', name: 'Clinic A', address: null } as never;

function shell(role: 'staff_member' | 'owner') {
  return renderToStaticMarkup(
    createElement(
      AppShell,
      {
        name: 'Test User',
        role,
        clinic,
        clinics: [clinic],
        canSwitch: false,
      } as unknown as Parameters<typeof AppShell>[0],
      createElement('h1', null, 'Inventory'),
    ),
  );
}

describe('PVS-033 signed-in desktop shell', () => {
  it.each(['staff_member', 'owner'] as const)(
    "shows the Something's wrong button and Report an issue with this page for %s",
    (role) => {
      const html = shell(role);
      expect(html).toContain(
        'class="btn-inverse-link something-wrong">Something&#x27;s wrong</button>',
      );
      expect(html).toContain('>Report an issue with this page</button>');
      // The page button sits at the bottom of the page content, after the page itself.
      expect(html.indexOf('<h1>Inventory</h1>')).toBeLessThan(
        html.indexOf('>Report an issue with this page</button>'),
      );
    },
  );

  it('leaves no thumbs-up / thumbs-down widget in the desktop UI', () => {
    for (const role of ['staff_member', 'owner'] as const) {
      const html = shell(role);
      expect(html).not.toContain('Thumbs up');
      expect(html).not.toContain('Thumbs down');
      expect(html).not.toContain('screen-rating');
      expect(html).not.toContain('Rate this screen');
    }
    for (const file of [
      '../components/Feedback.tsx',
      '../components/AppShell.tsx',
      '../app/globals.css',
      '../app/app/(shell)/inventory/switchActions.ts',
    ]) {
      const src = read(file);
      expect(src).not.toMatch(/ScreenRating|LowRatingDialog|createRatingGuard|sendRating/);
      expect(src).not.toMatch(/screen-rating|Thumbs/);
    }
    expect(P.reportPageIssue).toBe('Report an issue with this page');
  });

  it('wires the Account menu Report an issue and the shell button to the same unified form', () => {
    const shellSrc = read('../components/AppShell.tsx');
    expect(shellSrc).toContain('{P.reportIssue}');
    expect(shellSrc).toMatch(/<UnifiedReportDialog[^>]*kind="issue"/);
    const fb = read('../components/Feedback.tsx');
    const button = fb.slice(
      fb.indexOf('export function SomethingWrongButton('),
      fb.indexOf('export function PageReportButton('),
    );
    expect(button).toContain('{P.somethingWrong}');
    expect(button).toContain('<UnifiedReportDialog');
    expect(button).toContain('kind="something_wrong"');
  });

  it('opens the same unified form from Report an issue with this page', () => {
    const fb = read('../components/Feedback.tsx');
    const page = fb.slice(fb.indexOf('export function PageReportButton('));
    expect(page).toContain('{P.reportPageIssue}');
    expect(page).toContain('<UnifiedReportDialog');
    expect(page).toContain('kind="issue"');
    expect(page).toContain("screen={pathname ?? '/app/inventory'}");
    expect(read('../components/AppShell.tsx')).toContain(
      '<PageReportButton clinicName={clinic.name} role={role} />',
    );
    const html = renderToStaticMarkup(
      createElement(PageReportButton, { clinicName: 'Clinic A', role: 'staff_member' }),
    );
    expect(html).toContain('>Report an issue with this page</button>');
    expect(html).toContain('type="button"');
  });
});

describe('PVS-033 privacy reminder', () => {
  it('is in the unified form for both entry kinds', () => {
    for (const kind of ['issue', 'something_wrong'] as const) {
      const html = renderToStaticMarkup(
        createElement(UnifiedReportDialog, {
          open: true,
          onClose: () => undefined,
          kind,
          screen: '/app/inventory',
          clinicName: 'Clinic A',
          role: 'staff_member',
        }),
      );
      expect(html).toContain(REMINDER);
      expect(html).toContain(`name="kind" value="${kind}"`);
    }
  });

  it('is in the unified form opened from Report an issue with this page', () => {
    // The page button renders the same UnifiedReportDialog, which carries the reminder.
    const html = renderToStaticMarkup(
      createElement(UnifiedReportDialog, {
        open: true,
        onClose: () => undefined,
        kind: 'issue',
        screen: '/app/locations',
        clinicName: 'Clinic A',
        role: 'staff_member',
      }),
    );
    expect(html).toContain(REMINDER);
  });
});

describe('PVS-033 server actions use the database-first helper', () => {
  it('routes sendReport and sendAppReport through submitSupportReport', () => {
    const src = read('../app/app/(shell)/inventory/switchActions.ts');
    expect(src.match(/submitSupportReport\(/g)).toHaveLength(2);
    expect(src).not.toContain('deliverReport');
  });
});

describe('PVS-033 no hardcoded inbox and no mailto', () => {
  it('reads the inbox only from PVS_REPORT_INBOX', () => {
    for (const file of [
      '../../../packages/shared/src/supportReports.ts',
      '../lib/supportReportStore.ts',
      '../app/app/(shell)/inventory/switchActions.ts',
      '../components/Feedback.tsx',
    ]) {
      const src = read(file);
      expect(src).not.toContain('mailto:');
      expect(src).not.toContain('support@');
      expect(src).not.toMatch(/PVS_REPORT_INBOX\s*(\?\?|\|\|)\s*['"][^'"]+@/);
    }
  });
});

// PVS-033B: Cursor Bugbot findings on PR #23.
describe('PVS-033B compact header', () => {
  it("hides the top-bar Something's wrong button below the compact breakpoint", () => {
    const css = read('../app/globals.css');
    const blocks = [...css.matchAll(/@media \(max-width: 47\.99rem\) \{([\s\S]*?)\n\}/g)].map(
      (m) => m[1]!,
    );
    expect(blocks.some((b) => /\.something-wrong \{[^}]*display: none;/.test(b))).toBe(true);
    // Above the compact breakpoint the button stays visible.
    const base = css.slice(css.indexOf('.something-wrong {'));
    expect(base.slice(0, base.indexOf('}'))).not.toContain('display: none');
    // The Account menu still offers the same form on compact widths.
    expect(read('../components/AppShell.tsx')).toContain('{P.reportIssue}');
  });
});

// PVS-033C: every report from the three desktop entry points records the page it came from.
describe('PVS-033C current page on submitted reports', () => {
  it('sends the current path from all three entry points to the same server action', () => {
    const fb = read('../components/Feedback.tsx');
    const shellSrc = read('../components/AppShell.tsx');
    const somethingWrong = fb.slice(
      fb.indexOf('export function SomethingWrongButton('),
      fb.indexOf('export function PageReportButton('),
    );
    const pageButton = fb.slice(fb.indexOf('export function PageReportButton('));
    const accountMenu = shellSrc.slice(
      shellSrc.indexOf('<UnifiedReportDialog'),
      shellSrc.indexOf('export function AppBar('),
    );
    for (const entry of [somethingWrong, pageButton, accountMenu]) {
      expect(entry).toContain('<UnifiedReportDialog');
      expect(entry).toContain("screen={pathname ?? '/app/inventory'}");
    }
    expect(fb).toContain('<input type="hidden" name="screen" value={screen} />');
  });

  it('saves the page name and path in the database row and its metadata', () => {
    const src = read('../app/app/(shell)/inventory/switchActions.ts');
    const action = src.slice(
      src.indexOf('export async function sendAppReport('),
      src.indexOf('/** Only an in-app path is stored as the screen. */'),
    );
    expect(action).toContain("const path = screenPath(s(f, 'screen'));");
    expect(action).toContain('screen: describeReportPage(path),');
    expect(action).toContain('metadata: page ? { pathname: path, page } : { pathname: path },');
  });

  it('shows the page name and path in the form before sending', () => {
    const html = renderToStaticMarkup(
      createElement(UnifiedReportDialog, {
        open: true,
        onClose: () => undefined,
        kind: 'issue',
        screen: '/app/users',
        clinicName: 'Clinic A',
        role: 'owner',
      }),
    );
    expect(html).toContain('this screen (Users and roles (/app/users))');
  });
});
