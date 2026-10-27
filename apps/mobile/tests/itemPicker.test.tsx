import { P } from '@pvs/shared';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AccessibilityInfo, Text, TextInput } from 'react-native';
import {
  filterPickerItems,
  ItemPicker,
  pickerRow,
  type PickerItem,
} from '../src/components/ItemPicker';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const items: PickerItem[] = [
  {
    item_id: 'i1',
    item_name: 'Test Butorphanol',
    manufacturer: 'Northfield Labs',
    product_group: 'controlled_drug',
    strength: '10 mg/mL',
    dosage_form: 'injectable solution',
  },
  {
    item_id: 'i2',
    item_name: 'Test Exam Gloves M',
    manufacturer: 'Brightwell Medical',
    product_group: 'not_medication',
    strength: '75 mg', // kept value; a supply still shows its name only
    dosage_form: null,
  },
  {
    item_id: 'i3',
    item_name: 'Test Gauze Sponges',
    manufacturer: null,
    product_group: 'not_medication',
    strength: null,
    dosage_form: null,
  },
];

describe('COPY-028a V1 and V3: the item picker rows', () => {
  it('shows the combined drug label, name only for supplies, and "Label · Maker" when spoken', () => {
    expect(pickerRow(items[0]!)).toEqual({
      label: 'Test Butorphanol 10 mg/mL injectable solution',
      maker: 'Northfield Labs',
      spoken: 'Test Butorphanol 10 mg/mL injectable solution · Northfield Labs',
    });
    expect(pickerRow(items[1]!).label).toBe('Test Exam Gloves M');
    expect(pickerRow(items[2]!)).toEqual({
      label: 'Test Gauze Sponges',
      maker: '',
      spoken: 'Test Gauze Sponges',
    });
  });
  it('filters by label or manufacturer, ignoring case and extra spaces', () => {
    expect(filterPickerItems(items, '')).toHaveLength(3);
    expect(filterPickerItems(items, ' butorphanol  10 ').map((i) => i.item_id)).toEqual(['i1']);
    expect(filterPickerItems(items, 'BRIGHTWELL').map((i) => i.item_id)).toEqual(['i2']);
    expect(filterPickerItems(items, 'zzz')).toEqual([]);
  });
});

describe('ItemPicker sheet', () => {
  const mounted: ReactTestRenderer[] = [];
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });
  afterEach(() => {
    act(() => mounted.splice(0).forEach((r) => r.unmount()));
    jest.useRealTimers();
    jest.restoreAllMocks();
  });
  async function open(onPick = jest.fn(), onClose = jest.fn(), selectedId: string | null = null) {
    let r!: ReactTestRenderer;
    await act(async () => {
      r = create(
        <ItemPicker
          visible
          onClose={onClose}
          items={items}
          selectedId={selectedId}
          onPick={onPick}
        />,
      );
    });
    mounted.push(r);
    await act(async () => {
      jest.runAllTimers();
    });
    return { r, onPick, onClose };
  }
  const texts = (r: ReactTestRenderer) =>
    r.root.findAllByType(Text).map((t) => t.props.children as unknown);

  const rowFor = (r: ReactTestRenderer, label: string) =>
    r.root.findAll(
      (n) => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function',
    )[0]!;

  it('is titled "Choose an item", with a labelled "Search" field and two-line rows', async () => {
    const { r } = await open();
    expect(texts(r)).toContain(P.chooseItem);
    const input = r.root.findByType(TextInput);
    expect(input.props.accessibilityLabel).toBe(P.searchItems);
    expect(input.props.placeholder).toBe(P.itemSearchPlaceholder);
    expect(texts(r)).toContain('Test Butorphanol 10 mg/mL injectable solution');
    expect(texts(r)).toContain('Northfield Labs');
    // A supply with no maker has one line only.
    expect(texts(r)).toContain('Test Gauze Sponges');
  });
  it('narrows the list as the person types', async () => {
    const { r } = await open();
    act(() => r.root.findByType(TextInput).props.onChangeText('gloves'));
    expect(texts(r)).toContain('Test Exam Gloves M');
    expect(texts(r)).not.toContain('Test Gauze Sponges');
  });
  it('picks a row and closes', async () => {
    const { r, onPick, onClose } = await open();
    const row = rowFor(r, 'Test Exam Gloves M · Brightwell Medical');
    act(() => row.props.onPress());
    expect(onPick).toHaveBeenCalledWith('i2');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('marks the current choice selected', async () => {
    const { r } = await open(jest.fn(), jest.fn(), 'i3');
    const row = rowFor(r, 'Test Gauze Sponges');
    expect(row.props.accessibilityState).toEqual({ selected: true });
  });
});
