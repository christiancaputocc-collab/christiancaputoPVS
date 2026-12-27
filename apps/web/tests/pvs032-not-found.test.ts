import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// PVS-032: the web receive and barcode-link actions, and the item and location actions, route a
// missing or removed item or location through the shared plain-message mapper.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

describe('PVS-032 web not-found wiring', () => {
  it('receive and barcode link use the plain not-found messages', () => {
    const src = read('../app/app/(shell)/inventory/scanActions.ts');
    expect(src).toContain(
      'return { banner: notFoundMessage(error.message) ?? P.serverRefusal, stamp: Date.now() };',
    );
    expect(src).toContain('linkBarcodeRefusal(error.message)');
  });

  it('save and delete item use "This item wasn\u2019t found."', () => {
    const src = read('../app/app/(shell)/inventory/itemActions.ts');
    expect(
      src.match(/notFoundMessage\(error\.message, 'item'\) \?\? P\.serverRefusal/g),
    ).toHaveLength(2);
  });

  it('rename and delete location use "This location wasn\u2019t found."', () => {
    const src = read('../app/app/(shell)/locations/actions.ts');
    expect(src).toContain("notFoundMessage(error.message, 'location') ?? P.serverRefusal");
    expect(src).toContain('return refusal(error);');
  });
});
