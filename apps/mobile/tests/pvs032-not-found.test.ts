import { readFileSync } from 'fs';
import { join } from 'path';

// PVS-032: the phone receive and barcode-link handlers route a missing or removed item or location
// through the shared plain-message mapper.
describe('PVS-032 phone not-found wiring', () => {
  const src = readFileSync(join(__dirname, '..', 'app', 'scan-or-type.tsx'), 'utf8');

  it('receive uses the plain not-found messages', () => {
    expect(src).toContain('setMessage(notFoundMessage(error.message) ?? P.serverRefusal);');
  });

  it('barcode link uses linkBarcodeRefusal, which maps a missing item', () => {
    expect(src).toContain('setLinkError(linkBarcodeRefusal(error?.message));');
  });
});
