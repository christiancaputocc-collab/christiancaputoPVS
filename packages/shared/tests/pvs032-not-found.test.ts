import { describe, expect, it } from 'vitest';
import { P, linkBarcodeRefusal, notFoundMessage } from '../src';

// PVS-032 (Session 4 Q2, BRIEF-032): a missing or removed item or location gets a plain message.
describe('PVS-032 not-found messages', () => {
  it('has the approved plain copy', () => {
    expect(P.itemNotFound).toBe('This item wasn\u2019t found.');
    expect(P.locationNotFound).toBe('This location wasn\u2019t found.');
  });

  it('maps receive_stock and link_item_barcode not-found codes', () => {
    expect(notFoundMessage('pvs:not_found:item')).toBe(P.itemNotFound);
    expect(notFoundMessage('pvs:not_found:location')).toBe(P.locationNotFound);
  });

  it('maps the older pvs:not_found from item and location actions by kind', () => {
    expect(notFoundMessage('pvs:not_found', 'item')).toBe(P.itemNotFound);
    expect(notFoundMessage('pvs:not_found', 'location')).toBe(P.locationNotFound);
    expect(notFoundMessage('pvs:not_found')).toBeNull();
  });

  it('leaves other refusals to the existing copy', () => {
    expect(notFoundMessage('pvs:forbidden')).toBeNull();
    expect(notFoundMessage('pvs:not_found:attachment')).toBeNull();
    expect(notFoundMessage(null)).toBeNull();
    expect(notFoundMessage(undefined)).toBeNull();
  });

  it('linkBarcodeRefusal shows the item message for a missing or removed item', () => {
    expect(linkBarcodeRefusal('pvs:not_found:item')).toBe(P.itemNotFound);
    expect(linkBarcodeRefusal('pvs:taken:barcode')).toContain('another item');
    expect(linkBarcodeRefusal('pvs:forbidden')).toBe(P.serverRefusal);
  });
});
