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
  sendRating: async () => ({}),
}));

import { AppShell } from '../components/AppShell';
import { UnifiedReportDialog } from '../components/Feedback';

// PVS-033 (BRIEF-033): visible Something's wrong button, unified form, privacy reminder, rating.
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
    "shows the Something's wrong button and the thumbs rating for %s",
    (role) => {
      const html = shell(role);
      expect(html).toContain(
        'class="btn-inverse-link something-wrong">Something&#x27;s wrong</button>',
      );
      expect(html).toContain('aria-label="Thumbs up"');
      expect(html).toContain('aria-label="Thumbs down"');
      expect(html).toContain(`aria-label="${P.screenRatingLabel}"`);
    },
  );

  it('wires the Account menu Report an issue and the shell button to the same unified form', () => {
    const shellSrc = read('../components/AppShell.tsx');
    expect(shellSrc).toContain('{P.reportIssue}');
    expect(shellSrc).toMatch(/<UnifiedReportDialog[^>]*kind="issue"/);
    const fb = read('../components/Feedback.tsx');
    const button = fb.slice(
      fb.indexOf('export function SomethingWrongButton('),
      fb.indexOf('export function ScreenRating('),
    );
    expect(button).toContain('{P.somethingWrong}');
    expect(button).toContain('<UnifiedReportDialog');
    expect(button).toContain('kind="something_wrong"');
  });

  it('sends thumbs up as a rating and opens the low-rating prompt on thumbs down', () => {
    const fb = read('../components/Feedback.tsx');
    const rating = fb.slice(fb.indexOf('export function ScreenRating('));
    expect(rating).toContain("data.set('rating', 'up')");
    expect(rating).toContain('onClick={() => setDownOpen(true)}');
    expect(rating).toContain('name="rating" value="down"');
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

  it('is in the low-rating ticket prompt with "What got in the way?"', () => {
    const src = read('../components/Feedback.tsx');
    const low = src.slice(src.indexOf('function LowRatingDialog('));
    expect(low).toContain('title={P.lowRatingPrompt}');
    expect(low).toContain('{P.reportPrivacyReminder}');
    expect(low).toContain('name="rating" value="down"');
  });
});

describe('PVS-033 server actions use the database-first helper', () => {
  it('routes sendReport, sendAppReport and sendRating through submitSupportReport', () => {
    const src = read('../app/app/(shell)/inventory/switchActions.ts');
    expect(src.match(/submitSupportReport\(/g)).toHaveLength(3);
    expect(src).not.toContain('deliverReport');
    expect(src).toContain("rating === 'up' ? 'thumbs_up' : 'low_rating'");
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
