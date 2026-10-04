import { P } from '@pvs/shared';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AccessibilityInfo, ActivityIndicator, StyleSheet, Text } from 'react-native';
import { Button, buttonFill } from '../src/components/ui';
import { color } from '../src/theme';

function render(busy: boolean, kind: 'primary' | 'secondary' = 'primary') {
  const onPress = jest.fn();
  let r!: ReactTestRenderer;
  act(() => {
    r = create(<Button label="Save" kind={kind} busy={busy} onPress={onPress} />);
  });
  // The Pressable's own element: the instance that carries the accessibility props and style fn.
  const pressable = r.root.find(
    (n) => n.props.accessibilityRole === 'button' && typeof n.props.style === 'function',
  );
  const style = (pressed: boolean) => StyleSheet.flatten(pressable.props.style({ pressed }));
  return { r, onPress, pressable, style };
}

describe('busy button (BRAND Busy rows, LAYOUT-009 G4.1)', () => {
  it('keeps color-action-primary and the white label, even while pressed', () => {
    const { r, style } = render(true);
    expect(style(false).backgroundColor).toBe(color['action-primary']);
    expect(style(true).backgroundColor).toBe(color['action-primary']);
    const label = r.root.findByType(Text);
    expect(StyleSheet.flatten(label.props.style).color).toBe(color['text-inverse']);
    expect(buttonFill('primary', { pressed: true, busy: true })).toBe(color['action-primary']);
    expect(buttonFill('primary', { pressed: true, busy: false })).toBe(
      color['action-primary-pressed'],
    );
  });
  it('shows the busy label, no spinner, and busy + disabled state; it cannot be pressed again', () => {
    const spy = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const { r, pressable } = render(true);
    expect(r.root.findByType(Text).props.children).toBe(P.saving);
    expect(r.root.findAllByType(ActivityIndicator)).toHaveLength(0);
    expect(pressable.props['aria-busy']).toBe(true);
    expect(pressable.props['aria-disabled']).toBe(true);
    expect(pressable.props.disabled).toBe(true);
    expect(pressable.props.accessibilityLabel).toBe(P.saving);
    expect(pressable.props.onPress).toBeUndefined();
    expect(spy).toHaveBeenCalledWith(P.saving);
  });
  it('a secondary busy button keeps its rest fill too', () => {
    const { style } = render(true, 'secondary');
    expect(style(true).backgroundColor).toBe(color['surface-base']);
  });
  it('at rest: the label, pressable, and the pressed fill when pressed', () => {
    const { r, pressable, style, onPress } = render(false);
    expect(r.root.findByType(Text).props.children).toBe('Save');
    expect(pressable.props['aria-busy']).toBe(false);
    expect(pressable.props['aria-disabled']).toBe(false);
    expect(style(true).backgroundColor).toBe(color['action-primary-pressed']);
    pressable.props.onPress();
    expect(onPress).toHaveBeenCalled();
  });
});
