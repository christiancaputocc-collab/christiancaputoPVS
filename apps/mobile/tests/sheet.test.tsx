import { P, SHEET_DRAG } from '@pvs/shared';
import { scrimNative } from '@pvs/tokens';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  AccessibilityInfo,
  Animated,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Sheet } from '../src/components/Sheet';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

type Config = Parameters<typeof PanResponder.create>[0];
let pan: Config;
const realCreate = PanResponder.create;
const mounted: ReactTestRenderer[] = [];
beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(PanResponder, 'create').mockImplementation((c) => {
    pan = c;
    return realCreate(c);
  });
});
afterEach(() => {
  act(() => mounted.splice(0).forEach((r) => r.unmount()));
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const gesture = (dy: number, vy = 0) =>
  ({ dx: 0, dy, vx: 0, vy, moveX: 0, moveY: 0, x0: 0, y0: 0, numberActiveTouches: 1 }) as never;
const event = {} as never;

async function open(
  hasInputs: boolean,
  onClose = jest.fn(),
  behind = jest.fn(),
  scrollBody = false,
) {
  let r!: ReactTestRenderer;
  await act(async () => {
    r = create(
      <View>
        <Pressable testID="behind" accessibilityRole="button" onPress={behind}>
          <Text>Behind</Text>
        </Pressable>
        <Sheet visible onClose={onClose} title="T" hasInputs={hasInputs} scrollBody={scrollBody}>
          <Text>Body</Text>
        </Sheet>
      </View>,
    );
  });
  mounted.push(r);
  await act(async () => {
    jest.runAllTimers();
  });
  // The sheet's measured height, as the real layout pass would report it.
  act(() => {
    r.root
      .findByProps({ testID: 'sheet' })
      .props.onLayout({ nativeEvent: { layout: { height: 400 } } });
  });
  const byId = (id: string) => r.root.findAll((n) => n.props.testID === id)[0]!;
  return { r, onClose, behind, byId };
}

describe('B1 / check 64: a tap above the phone sheet', () => {
  it('closes a sheet with no input field, through onClose (Cancel)', async () => {
    const { byId, onClose } = await open(false);
    act(() => byId('sheet-backdrop').props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('does nothing on a sheet with an input field', async () => {
    const { byId, onClose } = await open(true);
    act(() => byId('sheet-backdrop').props.onPress());
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('B1: dragging the phone sheet down follows the same rule', () => {
  it('no input field: the sheet takes the drag, follows it, and closes past the threshold', async () => {
    const { byId, onClose } = await open(false);
    expect(byId('sheet').props.onMoveShouldSetResponder).toEqual(expect.any(Function));
    expect(pan.onMoveShouldSetPanResponder!(event, gesture(SHEET_DRAG.startPx + 2))).toBe(true);
    act(() => pan.onPanResponderMove!(event, gesture(150)));
    act(() => pan.onPanResponderRelease!(event, gesture(150)));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('no input field: a short, slow drag springs back without closing', async () => {
    const { onClose } = await open(false);
    act(() => pan.onPanResponderRelease!(event, gesture(40, 0.1)));
    expect(onClose).not.toHaveBeenCalled();
  });
  it('any input field: the sheet never takes the drag and never closes from it', async () => {
    const { byId, onClose } = await open(true);
    expect(byId('sheet').props.onMoveShouldSetResponder).toBeUndefined();
    expect(pan.onMoveShouldSetPanResponder!(event, gesture(300))).toBe(false);
    act(() => pan.onPanResponderRelease!(event, gesture(390, 3)));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('B1: Android back (Esc) and the close button work everywhere', () => {
  it.each([true, false])('hasInputs=%s', async (hasInputs) => {
    const { r, byId, onClose } = await open(hasInputs);
    act(() => r.root.findByType(Modal).props.onRequestClose());
    act(() => byId('sheet-close').props.onPress());
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(byId('sheet-close').props.accessibilityLabel).toBe(P.close);
  });
});

describe('B2 / check 65: the scrim and the blocked screen behind', () => {
  it('the scrim is color-scrim over the whole screen, on its own fading layer, and decorative', async () => {
    const { byId } = await open(true);
    const scrim = byId('sheet-scrim');
    const style = StyleSheet.flatten(scrim.props.style);
    expect(scrimNative).toBe('#002E3785');
    expect(style.backgroundColor).toBe(scrimNative);
    expect(style).toMatchObject({ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 });
    expect(style.pointerEvents).toBe('none');
    // Its opacity is an Animated value: the PVS-012 fade, which the native driver runs on device.
    expect(typeof (style.opacity as unknown as { __getValue: unknown }).__getValue).toBe(
      'function',
    );
    expect(scrim.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(scrim.props.accessibilityElementsHidden).toBe(true);
    expect(scrim.props['aria-hidden']).toBe(true);
  });
  it.each([true, false])(
    'hasInputs=%s: the sheet is modal; taps above it land on the sheet layer, never behind',
    async (hasInputs) => {
      const { r, byId, behind } = await open(hasInputs);
      const modal = r.root.findByType(Modal);
      expect(modal.props.visible).toBe(true);
      expect(modal.props.transparent).toBe(true);
      // Everything above the sheet is one full-height tap layer inside the Modal window.
      const backdrop = byId('sheet-backdrop');
      expect(StyleSheet.flatten(backdrop.props.style)).toMatchObject({ flex: 1 });
      act(() => backdrop.props.onPress());
      expect(behind).not.toHaveBeenCalled();
      // Screen readers: VoiceOver stays in the Modal; the tap layer and scrim are hidden.
      expect(byId('sheet-root').props.accessibilityViewIsModal).toBe(true);
      expect(byId('sheet').props.accessibilityViewIsModal).toBe(true);
      expect(byId('sheet-root').props['aria-modal']).toBe(true);
      expect(backdrop.props['aria-hidden']).toBe(true);
      expect(backdrop.props.importantForAccessibility).toBe('no-hide-descendants');
      expect(backdrop.props.accessible).toBe(false);
      // The screen behind isn't inside the Modal at all.
      expect(modal.findAll((n) => n.props.testID === 'behind')).toHaveLength(0);
    },
  );
});

// LAYOUT-020 item 6 in the component (C20-6.1 / 6.3 / 6.9 / 6.10 behaviour; the numbers are
// unit-tested in packages/shared/tests/popup.test.ts).
describe('LAYOUT-020: drag to close refinements in the phone sheet', () => {
  const touchStart = () =>
    act(() => void pan.onStartShouldSetPanResponderCapture!(event, gesture(0)));
  it('pulled 40% then flicked up fast: springs back in 250 ms ease-out, no close', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    const { onClose } = await open(false);
    timing.mockClear();
    act(() => pan.onPanResponderMove!(event, gesture(160)));
    act(() => pan.onPanResponderRelease!(event, gesture(160, -0.6)));
    expect(onClose).not.toHaveBeenCalled();
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing.mock.calls[0]![1]).toMatchObject({ toValue: 0, duration: 250 });
  });
  it('under reduced motion the spring-back is instant', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const timing = jest.spyOn(Animated, 'timing');
    const { onClose } = await open(false);
    timing.mockClear();
    act(() => pan.onPanResponderRelease!(event, gesture(160, -0.6)));
    expect(onClose).not.toHaveBeenCalled();
    expect(timing.mock.calls[0]![1]).toMatchObject({ toValue: 0, duration: 0 });
  });
  it('a release at exactly 0.5 px/ms and 10% springs back; just over 0.5 closes', async () => {
    const { onClose } = await open(false);
    act(() => pan.onPanResponderRelease!(event, gesture(40, 0.5)));
    expect(onClose).not.toHaveBeenCalled();
    act(() => pan.onPanResponderRelease!(event, gesture(40, 0.51)));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('a body that does not scroll is always at the top (the Account sheet case)', async () => {
    const { byId } = await open(false);
    expect(byId('sheet-body')).toBeUndefined();
    touchStart();
    expect(pan.onMoveShouldSetPanResponder!(event, gesture(9))).toBe(true);
    // No scrolling body, so the capture phase never takes the move (unchanged behaviour).
    expect(pan.onMoveShouldSetPanResponderCapture!(event, gesture(9))).toBe(false);
  });
  it('C20-6.10 harness: scrolled body scrolls for the whole gesture; lift and drag again moves the sheet', async () => {
    const { byId, onClose } = await open(false, jest.fn(), jest.fn(), true);
    const scroll = (y: number) =>
      act(() => byId('sheet-body').props.onScroll({ nativeEvent: { contentOffset: { x: 0, y } } }));
    // At rest at the top: no top bounce, so a pull moves the sheet.
    expect(byId('sheet-body').props.bounces).toBe(false);
    expect(byId('sheet-body').props.overScrollMode).toBe('never');
    scroll(120);
    expect(byId('sheet-body').props.bounces).toBe(true);
    touchStart();
    expect(pan.onMoveShouldSetPanResponderCapture!(event, gesture(60))).toBe(false);
    expect(pan.onMoveShouldSetPanResponder!(event, gesture(60))).toBe(false);
    // The list reaches the top during the same gesture: still no hand-off to the sheet.
    scroll(0);
    expect(pan.onMoveShouldSetPanResponderCapture!(event, gesture(200))).toBe(false);
    expect(pan.onMoveShouldSetPanResponder!(event, gesture(200))).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    // Lift, then drag down again with the list at the top: the sheet takes it and can close.
    touchStart();
    expect(pan.onMoveShouldSetPanResponderCapture!(event, gesture(9))).toBe(true);
    act(() => pan.onPanResponderRelease!(event, gesture(160)));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('an input sheet with a scrolling body still never takes the drag', async () => {
    const { onClose } = await open(true, jest.fn(), jest.fn(), true);
    touchStart();
    expect(pan.onMoveShouldSetPanResponderCapture!(event, gesture(200))).toBe(false);
    expect(pan.onMoveShouldSetPanResponder!(event, gesture(200))).toBe(false);
    act(() => pan.onPanResponderRelease!(event, gesture(390, 3)));
    expect(onClose).not.toHaveBeenCalled();
  });
});
