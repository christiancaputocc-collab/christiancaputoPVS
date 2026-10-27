import { itemLabel, normalizeKey, P, type ProductGroup } from '@pvs/shared';
import { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { color, layout, radius, space, type } from '../theme';
import { Sheet } from './Sheet';

/** What the picker needs of an item (rows of `item_rows`). */
export interface PickerItem {
  item_id: string;
  item_name: string;
  manufacturer: string | null;
  product_group: ProductGroup;
  strength: string | null;
  dosage_form: string | null;
}

/** The label and maker of one picker row (COPY-028a V1, V3). Exported for the test. */
export function pickerRow(i: PickerItem): { label: string; maker: string; spoken: string } {
  const label = itemLabel({
    name: i.item_name,
    product_group: i.product_group,
    strength: i.strength,
    dosage_form: i.dosage_form,
  });
  const maker = (i.manufacturer ?? '').trim();
  return { label, maker, spoken: P.itemWithMaker(label, maker) };
}

/** Case and spacing ignored; matches the label or the manufacturer. */
export function filterPickerItems(items: PickerItem[], query: string): PickerItem[] {
  const q = normalizeKey(query);
  if (!q) return items;
  return items.filter((i) => {
    const r = pickerRow(i);
    return normalizeKey(r.label).includes(q) || normalizeKey(r.maker).includes(q);
  });
}

/**
 * The item picker (LAYOUT-028a §3.6, COPY-028a V3): a bottom sheet with a search field and a list of
 * two-line rows (label, then the manufacturer muted). No native select for items. Built here, not
 * mounted on any screen yet: the screens that choose an item (Receive stock, Dispense, counts) come in
 * later tickets and use this.
 */
export function ItemPicker({
  visible,
  onClose,
  items,
  selectedId,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  items: PickerItem[];
  selectedId?: string | null;
  onPick: (itemId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const shown = useMemo(() => filterPickerItems(items, query), [items, query]);
  return (
    <Sheet visible={visible} onClose={onClose} title={P.chooseItem} hasInputs scrollBody>
      <TextInput
        accessibilityLabel={P.searchItems}
        placeholder={P.itemSearchPlaceholder}
        placeholderTextColor={color['text-placeholder']}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={[
          type('body'),
          {
            minHeight: layout.target,
            borderWidth: 1,
            borderColor: color['border-control'],
            borderRadius: radius.md,
            paddingHorizontal: space[3],
            backgroundColor: color['surface-base'],
          },
        ]}
      />
      <View accessibilityRole="list">
        {shown.map((i) => {
          const r = pickerRow(i);
          const selected = i.item_id === selectedId;
          return (
            <Pressable
              key={i.item_id}
              accessibilityRole="button"
              accessibilityLabel={r.spoken}
              accessibilityState={{ selected }}
              onPress={() => {
                onPick(i.item_id);
                onClose();
              }}
              style={({ pressed }) => ({
                minHeight: layout.target,
                paddingVertical: space[2],
                paddingHorizontal: space[3],
                gap: space[1],
                borderBottomWidth: 1,
                borderBottomColor: color['border-decorative'],
                borderLeftWidth: selected ? 3 : 0,
                borderLeftColor: color['action-primary'],
                backgroundColor: selected || pressed ? color['brand-teal-50'] : 'transparent',
              })}
            >
              <Text style={type('body')}>{r.label}</Text>
              {r.maker ? (
                <Text style={[type('small'), { color: color['text-muted'] }]}>{r.maker}</Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}
