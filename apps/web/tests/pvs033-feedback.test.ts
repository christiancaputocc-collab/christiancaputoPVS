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
import { createRatingGuard, UnifiedReportDialog } from '../components/Feedback';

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

describe('PVS-033B rating guard', () => {
  it('treats a response as current until the guard is invalidated', () => {
    const g = createRatingGuard();
    const started = g.start();
    expect(g.isCurrent(started)).toBe(true);
    g.invalidate();
    expect(g.isCurrent(started)).toBe(false);
    expect(g.isCurrent(g.start())).toBe(true);
  });

  it('ignores a stale thumbs-up completion after a screen change and frees the new screen', () => {
    const g = createRatingGuard();
    // Screen A: thumbs up starts.
    const startedOnA = g.start();
    let busy = true;
    let stateA: string | null = null;
    // Navigate to screen B: the screen guard is invalidated and the new screen starts idle.
    g.invalidate();
    busy = false;
    // Screen B: thumbs up starts before A's response lands.
    const startedOnB = g.start();
    busy = true;
    // A's late response arrives: ignored, and it does not re-enable or finish B's request.
    if (g.isCurrent(startedOnA)) {
      stateA = 'sent';
      busy = false;
    }
    expect(stateA).toBeNull();
    expect(busy).toBe(true);
    // B's own response still applies.
    let stateB: string | null = null;
    if (g.isCurrent(startedOnB)) {
      stateB = 'sent';
      busy = false;
    }
    expect(stateB).toBe('sent');
    expect(busy).toBe(false);
  });

  it('drops a cancelled low-rating submit so it cannot call onSent on a reopened dialog', () => {
    const screen = createRatingGuard();
    const first = createRatingGuard();
    const started = first.start();
    const startedScreen = screen.start();
    // User cancels while the submit is in flight; the dialog unmounts (keyed open/closed).
    first.invalidate();
    // User opens the dialog again: a fresh session.
    const second = createRatingGuard();
    let onSentCalls = 0;
    const late = first.isCurrent(started) && screen.isCurrent(startedScreen);
    if (late) onSentCalls += 1;
    expect(onSentCalls).toBe(0);
    // The reopened dialog's own submit still completes.
    const restarted = second.start();
    if (second.isCurrent(restarted) && screen.isCurrent(startedScreen)) onSentCalls += 1;
    expect(onSentCalls).toBe(1);
  });

  it('drops a low-rating submit that finishes after a screen change', () => {
    const screen = createRatingGuard();
    const session = createRatingGuard();
    const started = session.start();
    const startedScreen = screen.start();
    screen.invalidate();
    expect(session.isCurrent(started) && screen.isCurrent(startedScreen)).toBe(false);
  });
});

describe('PVS-033B rating component wiring', () => {
  const fb = () => read('../components/Feedback.tsx');

  it('invalidates in-flight ratings when the screen changes and resets busy', () => {
    const src = fb();
    const rating = src.slice(
      src.indexOf('export function ScreenRating('),
      src.indexOf('function LowRatingDialog('),
    );
    expect(rating).toMatch(
      /if \(ratedPath !== pathname\) \{[\s\S]*?guard\.invalidate\(\);[\s\S]*?setBusy\(false\);/,
    );
    expect(rating).toContain('if (guard.isCurrent(started)) setState(res);');
    expect(rating).toContain('if (guard.isCurrent(started)) setBusy(false);');
    expect(rating).toContain('guard={guard}');
  });

  it('invalidates the low-rating submit on close, cancel, dismiss, unmount and screen change', () => {
    const src = fb();
    const low = src.slice(src.indexOf('function LowRatingDialog('));
    expect(low).toContain('onClose={close}');
    expect(low).toMatch(/className="btn btn-secondary" onClick=\{close\}/);
    expect(low).toMatch(/const close = \(\) => \{\s*session\.invalidate\(\);\s*onClose\(\);/);
    expect(low).toMatch(/mounted\.current = false;\s*session\.invalidate\(\);/);
    expect(low).toContain(
      'mounted.current && session.isCurrent(started) && guard.isCurrent(startedScreen)',
    );
    const apply = low.indexOf('if (!current()) return;');
    expect(apply).toBeGreaterThan(-1);
    expect(apply).toBeLessThan(low.indexOf('if (res.sent) onSent();'));
  });
});
