import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { P } from '@pvs/shared';
import { SubmitButton } from '../components/forms';

/** SubmitButton's props; children come as createElement's third argument. */
type Props = Parameters<typeof SubmitButton>[0];

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');

/** The declarations of the rule whose selector list starts with `selector`. */
function rule(selector: string): string {
  const at =
    css.indexOf(`${selector},`) >= 0 ? css.indexOf(`${selector},`) : css.indexOf(`${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
}

describe('busy submit button (BRAND Busy rows, LAYOUT-009 G4.1)', () => {
  it('shows the busy label, aria-busy and aria-disabled, and a status region announces it', () => {
    const html = renderToStaticMarkup(
      createElement(SubmitButton, { pending: true } as Props, 'Save'),
    );
    expect(html).toContain('class="btn btn-primary"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain(' disabled=""'); // keeps focus; can't be pressed (onClick)
    expect(html).toContain(`aria-disabled="true">${P.saving}</button>`);
    expect(html).toContain(`<span role="status" class="visually-hidden">${P.saving}</span>`);
  });
  it('at rest: the label, no busy state, an empty status region', () => {
    const html = renderToStaticMarkup(
      createElement(SubmitButton, { pending: false } as Props, 'Save'),
    );
    expect(html).not.toContain('aria-busy');
    expect(html).toContain('>Save</button>');
    expect(html).toContain('<span role="status" class="visually-hidden"></span>');
  });
  it('keeps the rest fill and white label (primary and destructive), never the disabled grey', () => {
    const primary = rule(".btn-primary[aria-busy='true']");
    expect(primary).toContain('background: var(--color-action-primary);');
    expect(primary).toContain('color: var(--color-text-inverse);');
    const destructive = rule(".btn-destructive[aria-busy='true']");
    expect(destructive).toContain('background: var(--color-action-destructive);');
    expect(destructive).toContain('color: var(--color-text-inverse);');
    for (const r of [primary, destructive]) expect(r).not.toMatch(/neutral-(100|300|500)/);
    // The busy rules come after the disabled rule, so they win for an aria-disabled busy button.
    expect(css.indexOf(".btn-primary[aria-busy='true']")).toBeGreaterThan(
      css.indexOf(".btn[aria-disabled='true']"),
    );
    // Hover and pressed don't change a busy button.
    expect(css).toContain(".btn-primary[aria-busy='true']:hover,");
    expect(css).toContain(".btn-primary[aria-busy='true']:active {");
  });
});
