/**
 * PVS-028d addendum: live phone scan (256/257), Take photo on receive (258), label-photo fill
 * with confirm/edit and required expiration (246/259), the camera-off fallback (252), and the
 * 2026-11-12 wording fix (261 label-photo camera-off line, 262 photo-filled help).
 */
import { P } from '@pvs/shared';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Image, Text, TextInput } from 'react-native';

type CamProps = { onBarcodeScanned?: (r: { data: string }) => void; [k: string]: unknown };
const cam: { last: CamProps | null; perm: { granted: boolean; canAskAgain: boolean } } = {
  last: null,
  perm: { granted: true, canAskAgain: true },
};
const mockRequest = jest.fn(async () => cam.perm);

jest.mock('expo-camera', () => {
  const React = jest.requireActual('react');
  const CameraView = React.forwardRef(function MockCameraView(props: CamProps, ref: unknown) {
    if (props.barcodeScannerSettings) cam.last = props;
    React.useImperativeHandle(ref, () => ({
      takePictureAsync: async () => ({ uri: 'file:///label.jpg', width: 1, height: 1 }),
    }));
    return null;
  });
  return { CameraView, useCameraPermissions: () => [cam.perm, mockRequest] };
});

const mockExtract = jest.fn(async (_uri: string) => [
  'Gabapentin 100 mg',
  'LOT: A12B345',
  'EXP 12/2027',
]);
jest.mock('expo-text-extractor', () => ({
  isSupported: true,
  extractTextFromImage: (uri: string) => mockExtract(uri),
}));

const mockRpc = jest.fn(async (..._args: unknown[]) => ({ data: {}, error: null }));
const mockUpload = jest.fn(async () => ({ data: { path: 'ok' }, error: null }));
const rows: Record<string, unknown[]> = {
  item_rows: [
    {
      item_id: 'gaba',
      item_name: 'Gabapentin',
      manufacturer: 'Northfield Labs',
      product_group: 'controlled_drug',
      strength: '100 mg',
      dosage_form: 'capsule',
      default_location_id: 'loc1',
      schedule: 'V',
    },
    {
      item_id: 'gloves',
      item_name: 'Exam gloves M',
      manufacturer: null,
      product_group: 'not_medication',
      strength: null,
      dosage_form: null,
      default_location_id: 'loc1',
      schedule: null,
    },
  ],
  locations: [{ id: 'loc1', name: 'Pharmacy' }],
  item_barcodes: [{ item_id: 'gloves', barcode: '0611111111116' }],
  items: [
    { id: 'gaba', ndc: '12345-678-10', schedule: 'V', default_location_id: 'loc1' },
    { id: 'gloves', ndc: null, schedule: null, default_location_id: 'loc1' },
  ],
};
jest.mock('../src/lib/supabase', () => {
  const q = (table: string) => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      order: () => chain,
      then: (res: (v: unknown) => unknown) => Promise.resolve({ data: rows[table] }).then(res),
    };
    return chain;
  };
  return {
    supabase: {
      from: q,
      rpc: (...a: unknown[]) => mockRpc(...a),
      storage: { from: () => ({ upload: (...a: unknown[]) => mockUpload(...a) }) },
    },
  };
});
const mockAuth = { clinic: { id: 'c1' } };
jest.mock('../src/lib/auth', () => ({ useAuth: () => mockAuth }));
jest.mock('../src/components/Shell', () => ({
  Screen: ({ children }: { children: unknown }) => children,
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));

// eslint-disable-next-line import/first
import ScanOrTypeScreen from '../app/scan-or-type';
// eslint-disable-next-line import/first
import { LabelPhotoField } from '../src/components/LabelPhotoField';
// eslint-disable-next-line import/first
import { TextField } from '../src/components/ui';

const texts = (r: ReactTestRenderer) =>
  r.root.findAllByType(Text).map((t) => [t.props.children].flat().join(''));
const press = async (r: ReactTestRenderer, label: string) => {
  const btn = r.root.findAll((n) => n.props.accessibilityLabel === label && n.props.onPress)[0];
  if (!btn) throw new Error(`no button ${label}`);
  await act(async () => btn.props.onPress());
};
const input = (r: ReactTestRenderer, label: string) =>
  r.root.findAllByType(TextInput).find((t) => t.props.accessibilityLabel === label)!;

async function mount() {
  let r!: ReactTestRenderer;
  await act(async () => {
    r = create(<ScanOrTypeScreen />);
  });
  return r;
}
async function liveRead(value: string, times = 2) {
  for (let i = 0; i < times; i++) {
    await act(async () => cam.last?.onBarcodeScanned?.({ data: value }));
  }
}

beforeEach(() => {
  cam.last = null;
  cam.perm = { granted: true, canAskAgain: true };
  mockRpc.mockClear();
  mockUpload.mockClear();
  mockExtract.mockClear();
  globalThis.fetch = jest.fn(async () => ({
    blob: async () => ({ type: 'image/jpeg' }),
  })) as unknown as typeof fetch;
});

async function confirmDrug(r: ReactTestRenderer) {
  await press(r, P.drugFactsConfirmContinue);
}

describe('Check 256: live viewfinder identifies without a shutter', () => {
  it('a known clinic barcode held in view opens Add to inventory', async () => {
    const r = await mount();
    expect(cam.last).not.toBeNull();
    expect(texts(r)).not.toContain(P.scanCameraPermission);
    await liveRead('0611111111116', 1);
    expect(texts(r)).not.toContain(P.addToInventory); // one partial/unconfirmed read is not enough
    await liveRead('0611111111116', 1);
    expect(texts(r)).toContain(P.addToInventory);
    expect(texts(r)).toContain('Exam gloves M');
    // Viewfinder unmounts while the receive form is open (no overwrite by a second scan).
    expect(r.root.findAll((n) => Boolean(n.props.barcodeScannerSettings))).toHaveLength(0);
  });
});

describe('Check 257: GS1 in the live viewfinder prefills lot and expiration', () => {
  it('uses the existing decoder; serial ignored', async () => {
    const r = await mount();
    await liveRead('(01)00312345678104(17)271231(10)LOT-DEMO(21)SERIAL-IGNORE');
    await confirmDrug(r);
    expect(input(r, P.receiveLot).props.value).toBe('LOT-DEMO');
    expect(input(r, P.receiveExpiration).props.value).toBe('2027-12-31');
    expect(texts(r)).toContain(P.receiveLotPrefillHelp);
  });
});

describe('Check 258 / 246 / 259: Take photo on the same receive screen', () => {
  it('shows Take photo + phone help; photo fills lot/expiration editable; saved with receipt', async () => {
    const r = await mount();
    await liveRead('1234567810'); // Gabapentin by NDC → expiration required
    const t = texts(r);
    expect(t).toContain(P.addToInventory);
    expect(t).toContain(P.labelPhoto);
    expect(t).toContain(P.labelPhotoHelpPhone);
    expect(t.join(' ')).not.toMatch(/comes later/i);

    await press(r, P.labelPhotoAddPhone); // opens label camera
    await press(r, P.labelPhotoAddPhone); // shutter (label photo only)
    expect(mockExtract).toHaveBeenCalledWith('file:///label.jpg');
    expect(
      r.root.findAllByType(Image).some((i) => i.props.source?.uri === 'file:///label.jpg'),
    ).toBe(true);
    expect(texts(r)).toContain(P.labelPhotoRemove);
    expect(input(r, P.receiveLot).props.value).toBe('A12B345');
    expect(input(r, P.receiveExpiration).props.value).toBe('2027-12-31');

    // Staff edit the proposal before save; nothing saves unconfirmed.
    await act(async () => input(r, P.receiveExpiration).props.onChangeText('2028-01-31'));
    await act(async () => input(r, P.receiveQuantity).props.onChangeText('3'));
    await press(r, P.receiveSave);
    expect(mockRpc).toHaveBeenCalledWith(
      'receive_stock',
      expect.objectContaining({
        p_item: 'gaba',
        p_lot: 'A12B345',
        p_expires_on: '2028-01-31',
        p_barcode: '1234567810',
        p_attachment_path: expect.stringMatching(/^c1\/receipts\/[0-9a-f-]+\.jpg$/i),
        p_attachment_content_type: 'image/jpeg',
      }),
    );
  });

  it('unreadable photo: fields stay empty and expiration is still required', async () => {
    mockExtract.mockResolvedValueOnce(['blurry']);
    const r = await mount();
    await liveRead('1234567810');
    await press(r, P.labelPhotoAddPhone);
    await press(r, P.labelPhotoAddPhone);
    expect(input(r, P.receiveExpiration).props.value).toBe('');
    await act(async () => input(r, P.receiveQuantity).props.onChangeText('3'));
    await press(r, P.receiveSave);
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockUpload).not.toHaveBeenCalled();
    expect(texts(r)).toContain(P.enterExpiration);
  });

  it('a second tap during the upload does not receive twice', async () => {
    let release: (() => void) | undefined;
    mockUpload.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ data: { path: 'ok' }, error: null });
        }),
    );
    const r = await mount();
    await liveRead('0611111111116');
    await press(r, P.labelPhotoAddPhone);
    await press(r, P.labelPhotoAddPhone);
    await act(async () => input(r, P.receiveQuantity).props.onChangeText('2'));
    const save = r.root.findAll(
      (n) => n.props.accessibilityLabel === P.receiveSave && n.props.onPress,
    )[0];
    if (!save) throw new Error('no save');
    await act(async () => {
      save.props.onPress();
      save.props.onPress();
    });
    expect(mockUpload).toHaveBeenCalledTimes(1);
    expect(mockRpc).not.toHaveBeenCalled();
    await act(async () => {
      release?.();
    });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith(
      'receive_stock',
      expect.objectContaining({ p_item: 'gloves', p_quantity: 2 }),
    );
  });

  it('GS1 values already on the form stay when a later photo is read', async () => {
    const r = await mount();
    await liveRead('(01)00312345678104(17)271231(10)LOT-DEMO(21)SERIAL-IGNORE');
    await confirmDrug(r);
    await press(r, P.labelPhotoAddPhone);
    await press(r, P.labelPhotoAddPhone);
    expect(input(r, P.receiveLot).props.value).toBe('LOT-DEMO');
    expect(input(r, P.receiveExpiration).props.value).toBe('2027-12-31');
  });

  it('supplies: photo is attached but not read', async () => {
    const r = await mount();
    await liveRead('0611111111116');
    await press(r, P.labelPhotoAddPhone);
    await press(r, P.labelPhotoAddPhone);
    expect(mockExtract).not.toHaveBeenCalled();
    expect(texts(r)).toContain(P.labelPhotoRemove);
  });
});

describe('Check 252: camera denied keeps typed paths', () => {
  it('shows the permission banner and typed barcode entry still identifies', async () => {
    cam.perm = { granted: false, canAskAgain: false };
    const r = await mount();
    expect(cam.last).toBeNull();
    expect(texts(r)).toContain(P.scanCameraPermission);
    await act(async () => input(r, P.scanBarcodePlaceholder).props.onChangeText('0611111111116'));
    await act(async () => input(r, P.scanBarcodePlaceholder).props.onSubmitEditing());
    expect(texts(r)).toContain(P.addToInventory);
  });
});

// Help renders through TextField → Field, so read it from the TextField the screen renders.
const helpOf = (r: ReactTestRenderer, label: string) =>
  r.root.findAllByType(TextField).find((f) => f.props.label === label)!.props.help as
    string | undefined;
const textsIn = (node: ReturnType<ReactTestRenderer['root']['findByType']>) =>
  node.findAllByType(Text).map((t) => [t.props.children].flat().join(''));
async function typeBarcode(r: ReactTestRenderer, code: string) {
  await act(async () => input(r, P.scanBarcodePlaceholder).props.onChangeText(code));
  await act(async () => input(r, P.scanBarcodePlaceholder).props.onSubmitEditing());
}

describe('Check 261: label photo camera-off line', () => {
  it('camera denied, tap Take photo → labelPhotoCameraPermission; scan screen keeps scanCameraPermission', async () => {
    cam.perm = { granted: false, canAskAgain: false };
    mockRequest.mockResolvedValueOnce({ granted: false, canAskAgain: false });
    const r = await mount();
    expect(texts(r)).toContain(P.scanCameraPermission); // scan screen denial unchanged
    await typeBarcode(r, '1234567810');
    await press(r, P.labelPhotoAddPhone);
    const field = r.root.findByType(LabelPhotoField);
    expect(textsIn(field)).toContain(P.labelPhotoCameraPermission);
    expect(textsIn(field)).not.toContain(P.scanCameraPermission);
    expect(textsIn(field)).not.toContain(P.labelPhotoFilledHelp);
    // Typed label path still works.
    await act(async () => input(r, P.receiveLot).props.onChangeText('TYPED-1'));
    expect(input(r, P.receiveLot).props.value).toBe('TYPED-1');
  });

  it('scan camera on, label camera refused → only the label line shows', async () => {
    const r = await mount();
    await typeBarcode(r, '1234567810');
    cam.perm = { granted: false, canAskAgain: false };
    mockRequest.mockResolvedValueOnce({ granted: false, canAskAgain: false });
    await act(async () => input(r, P.receiveQuantity).props.onChangeText('1')); // re-render
    await press(r, P.labelPhotoAddPhone);
    expect(texts(r)).toContain(P.labelPhotoCameraPermission);
    expect(texts(r)).not.toContain(P.scanCameraPermission);
  });
});

describe('Check 262: Filled from the photo help', () => {
  async function photo(r: ReactTestRenderer) {
    await press(r, P.labelPhotoAddPhone);
    await press(r, P.labelPhotoAddPhone);
  }

  it('photo fills empty Lot and Expiration → help under each; editing hides it', async () => {
    const r = await mount();
    await liveRead('1234567810');
    expect(helpOf(r, P.receiveLot)).toBeUndefined();
    await photo(r);
    expect(input(r, P.receiveLot).props.value).toBe('A12B345');
    expect(helpOf(r, P.receiveLot)).toBe(P.labelPhotoFilledHelp);
    expect(helpOf(r, P.receiveExpiration)).toBe(P.labelPhotoFilledHelp);
    expect(texts(r).filter((t) => t === P.labelPhotoFilledHelp)).toHaveLength(2);

    await act(async () => input(r, P.receiveLot).props.onChangeText('A12B346'));
    expect(helpOf(r, P.receiveLot)).toBeUndefined();
    expect(helpOf(r, P.receiveExpiration)).toBe(P.labelPhotoFilledHelp);
    await act(async () => input(r, P.receiveExpiration).props.onChangeText('2028-01-31'));
    expect(helpOf(r, P.receiveExpiration)).toBeUndefined();
    expect(texts(r)).not.toContain(P.labelPhotoFilledHelp);
  });

  it('GS1-prefilled fields never show it (barcode help stays, never both)', async () => {
    const r = await mount();
    await liveRead('(01)00312345678104(17)271231(10)LOT-DEMO(21)SERIAL-IGNORE');
    await confirmDrug(r);
    await photo(r);
    expect(mockExtract).toHaveBeenCalled();
    expect(helpOf(r, P.receiveLot)).toBe(P.receiveLotPrefillHelp);
    expect(helpOf(r, P.receiveExpiration)).toBe(P.receiveExpirationPrefillHelp);
    expect(texts(r)).not.toContain(P.labelPhotoFilledHelp);
  });

  it('typed fields never show it; only the field the photo filled does', async () => {
    const r = await mount();
    await liveRead('1234567810');
    await act(async () => input(r, P.receiveLot).props.onChangeText('A12B345')); // same text, typed
    await photo(r);
    expect(input(r, P.receiveLot).props.value).toBe('A12B345');
    expect(helpOf(r, P.receiveLot)).toBeUndefined();
    expect(helpOf(r, P.receiveExpiration)).toBe(P.labelPhotoFilledHelp);
  });

  it('Cancel clears it; a new scan of the same item starts without it', async () => {
    const r = await mount();
    await liveRead('1234567810');
    await photo(r);
    await press(r, P.cancel);
    await typeBarcode(r, '1234567810');
    await act(async () => input(r, P.receiveLot).props.onChangeText('A12B345'));
    expect(helpOf(r, P.receiveLot)).toBeUndefined();
    expect(texts(r)).not.toContain(P.labelPhotoFilledHelp);
  });
});

describe('Bugbot: create, link, and receive keep the scanned drug identity', () => {
  it('a decoded drug NDC opens a drug draft and does not save Supplies with a null NDC', async () => {
    const r = await mount();
    await typeBarcode(r, '00312345678029');
    expect(texts(r)).toContain(P.unknownBarcodeTitle);
    await press(r, P.createItemAndReceive);
    expect(mockRpc).not.toHaveBeenCalled();
    expect(texts(r)).toContain('Drug');
    expect(texts(r)).not.toContain('Supplies');
    expect(input(r, P.ndc).props.value).toBe('12345-678-02');
    expect(input(r, P.strength).props.value).toBe('75 mg');
    await press(r, P.createItemAndReceive);
    expect(mockRpc).toHaveBeenCalledWith(
      'create_item_on_receive',
      expect.objectContaining({
        p_product_group: 'non_controlled_drug',
        p_ndc: '12345-678-02',
        p_strength: '75 mg',
        p_dosage_form: 'chewable tablet',
        p_barcodes: ['00312345678029'],
      }),
    );
  });

  it('link calls link_item_barcode and receive sends that barcode', async () => {
    const r = await mount();
    await typeBarcode(r, '0987654321098');
    await press(r, P.linkBarcodeToExisting);
    await act(async () => input(r, P.scanOrTypePlaceholder).props.onChangeText('gloves'));
    await press(r, 'Exam gloves M');
    expect(mockRpc).toHaveBeenCalledWith(
      'link_item_barcode',
      expect.objectContaining({ p_item: 'gloves', p_barcode: '0987654321098' }),
    );
    await act(async () => input(r, P.receiveQuantity).props.onChangeText('2'));
    await press(r, P.receiveSave);
    expect(mockRpc).toHaveBeenCalledWith(
      'receive_stock',
      expect.objectContaining({
        p_item: 'gloves',
        p_barcode: '0987654321098',
        p_quantity: 2,
        p_attachment_path: null,
      }),
    );
  });

  it('a taken barcode stays on the link step', async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'pvs:taken:barcode' } });
    const r = await mount();
    await typeBarcode(r, '0987654321098');
    await press(r, P.linkBarcodeToExisting);
    await act(async () => input(r, P.scanOrTypePlaceholder).props.onChangeText('gloves'));
    await press(r, 'Exam gloves M');
    expect(texts(r)).toContain(P.barcodeTaken('another item', null));
    expect(texts(r)).not.toContain(P.addToInventory);
    expect(mockRpc).not.toHaveBeenCalledWith('receive_stock', expect.anything());
  });
});
