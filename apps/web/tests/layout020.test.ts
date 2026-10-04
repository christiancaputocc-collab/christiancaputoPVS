import { readFileSync } from 'node:fs';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { P } from '@pvs/shared';

vi.mock('next/navigation', () => ({
  usePathname: () => '/app/users',
  useRouter: () => ({ replace: () => {}, push: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/app/auth-actions', () => ({
  chooseClinic: async () => {},
  signOut: async () => {},
}));

const { AppShell } = await import('../components/AppShell');
const { displayValue } = await import('../components/History');
const { PasswordField } = await import('../components/forms');
const { scrollRegionProps, splitEmail } = await import('../lib/tableLayout');

describe('LAYOUT-020 item 1: compact app bar markup', () => {
  const clinicA = { id: 'a', name: 'Test Clinic A' };
  const html = renderToStaticMarkup(
    createElement(AppShell, {
      name: 'Test Owner',
      role: 'owner',
      clinic: clinicA,
      clinics: [clinicA, { id: 'b', name: 'Test Clinic B' }],
      canSwitch: true,
      children: null,
    } as ComponentProps<typeof AppShell>),
  );
  const bar = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  it('C20-1.4: no title attribute anywhere in the bar; the full name is visually hidden text', () => {
    expect(bar).not.toMatch(/\stitle=/);
    expect(bar).toContain(`<span class="visually-hidden">${P.clinic}: Test Clinic A</span>`);
    // The visible lines are hidden from screen readers, so the name is announced once.
    expect(bar).toContain(`<span class="font-label-caps" aria-hidden="true">${P.clinic}</span>`);
    expect(bar).toContain('<span class="clinic-name" aria-hidden="true">Test Clinic A</span>');
    expect(bar).not.toMatch(/clinic-context"[^>]*aria-label/);
  });
  it('C20-1.5: Switch is named "Switch clinic" and carries the short label for compact width', () => {
    const sw = bar.match(/<button[^>]*switch-clinic[^>]*>.*?<\/button>/)![0];
    expect(sw).toContain(`aria-label="${P.switchClinic}"`);
    expect(sw).toContain(`<span class="switch-label-short">${P.switchShort}</span>`);
    expect(sw).toContain(`<span class="switch-label-full">${P.switchClinic}</span>`);
  });
  it('C20-1.5: Menu keeps its name as visually hidden text, with aria-expanded and aria-controls', () => {
    const menu = bar.match(/<button[^>]*menu-toggle[^>]*>.*?<\/button>/)![0];
    expect(menu).toContain(`<span class="visually-hidden">${P.menu}</span>`);
    expect(menu).toContain('aria-expanded="false"');
    expect(menu).toContain('aria-controls="main-nav"');
  });
  it('the compact rules only reuse existing placeholder strings', () => {
    for (const s of [P.menu, P.clinic, P.switchShort, P.switchClinic]) expect(bar).toContain(s);
  });
});

describe('LAYOUT-020 item 1: app bar CSS rules', () => {
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  const compact = css.slice(css.indexOf('@media (max-width: 47.99rem)'));
  it('the clinic context is clipped at every width and its caps label gets an ellipsis', () => {
    expect(css).toMatch(/\.clinic-context \{[^}]*overflow: hidden;/);
    expect(css).toMatch(
      /\.clinic-context \.font-label-caps \{[^}]*white-space: nowrap;[^}]*text-overflow: ellipsis;/,
    );
  });
  it('compact: clinic context flexes with a space-16 floor; the 14ch cap is gone', () => {
    expect(compact).toMatch(
      /\.clinic-context \{\s*flex: 1 1 auto;\s*min-width: var\(--space-16\);/,
    );
    expect(compact).not.toMatch(/\.clinic-name \{\s*max-width: 14ch;/);
  });
});

describe('LAYOUT-020 item 2: Users table helpers', () => {
  it('splits a login email after the @ only (never at a hyphen)', () => {
    expect(splitEmail('tech-plus@clinic-a.pvs.test')).toEqual(['tech-plus@', 'clinic-a.pvs.test']);
    expect(splitEmail('owner@pvs.test')).toEqual(['owner@', 'pvs.test']);
    expect(splitEmail('no-at-sign')).toBeNull();
  });
  it('the container is a focusable, caption-named region only while it overflows', () => {
    expect(scrollRegionProps(true, 'cap1')).toEqual({
      tabIndex: 0,
      role: 'region',
      'aria-labelledby': 'cap1',
    });
    expect(scrollRegionProps(false, 'cap1')).toEqual({});
  });
});

describe('LAYOUT-020 item 3: account history status values', () => {
  it('C20-3.1 / 3.2: status values show the Status badge labels from P', () => {
    expect(displayValue('status', 'active')).toBe(P.active);
    expect(displayValue('status', 'deactivated')).toBe(P.deactivated);
    expect(P.active).toBe('Active [placeholder]');
    expect(P.deactivated).toBe('Deactivated [placeholder]');
  });
  it('C20-3.3 / §4.3: other status values and empties keep the fallback; other fields are unchanged', () => {
    expect(displayValue('status', 'suspended')).toBe('suspended');
    expect(displayValue('status', null)).toBe(P.dash);
    expect(displayValue('status', '')).toBe(P.dash);
    // Non-status fields with the same stored words are not relabelled.
    expect(displayValue('name', 'active')).toBe('active');
    expect(displayValue('role', 'veterinarian')).toBe('Veterinarian');
    expect(displayValue('is_vet', 'yes')).toBe(P.yes);
  });
});

describe('LAYOUT-020 item 5: password field structure (web)', () => {
  const html = renderToStaticMarkup(
    createElement(PasswordField, {
      name: 'temporary_password',
      label: P.temporaryPassword,
      autoComplete: 'new-password',
    }),
  );
  it('the text area and the toggle are siblings in the bordered box, input first', () => {
    const wrap = html.match(/<div class="password-wrap">(.*?)<\/div>/)![1]!;
    expect(wrap.indexOf('<input')).toBe(0);
    expect(wrap).toMatch(/<\/?input[^>]*>\s*<button[^>]*class="password-toggle"/);
    expect(wrap).toContain('aria-pressed="false"');
    expect(wrap).toContain(P.show);
  });
  it('no fixed right padding is reserved for the toggle any more; the toggle is not absolutely positioned', () => {
    const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
    expect(css).not.toContain('padding-right: calc(var(--layout-target) + var(--space-24))');
    const toggle = css.match(/\.password-toggle \{[^}]*\}/)![0];
    expect(toggle).not.toContain('position: absolute');
    expect(toggle).toContain('min-width: var(--layout-target)');
    expect(toggle).toContain('min-height: var(--layout-target)');
    expect(css).toMatch(/\.password-wrap \.input,[^{]*\{[^}]*flex: 1 1 auto;[^}]*min-width: 0;/);
  });
});
