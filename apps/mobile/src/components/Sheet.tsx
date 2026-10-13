import {
  backdropDismissible,
  P,
  sheetDragCloses,
  sheetDragOffset,
  sheetDragStarts,
} from '@pvs/shared';
import { duration, easing, scrimNative } from '@pvs/tokens';
import { useEffect, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, layout, radius, shadow, space, type } from '../theme';
import { Icon } from './ui';

// Scrim motion (BRAND "Scrim", PVS-012, and "Bottom sheet motion", PVS-014): the scrim fades on
// its own timing, in 150 ms ease-out and out 100 ms ease-in. BRAND names no tokens for these two
// values, so they stay constants here.
const SCRIM_IN_MS = 150;
const SCRIM_OUT_MS = 100;
// Sheet slide (BRAND PVS-014 tokens duration-sheet-enter / easing-sheet-enter and
// duration-sheet-exit / easing-sheet-exit): in 250 ms ease-out, out 200 ms ease-in.
const SHEET_ENTER_MS = duration.sheetEnter;
const SHEET_EXIT_MS = duration.sheetExit;
const EASE_OUT = Easing.bezier(...easing.sheetEnter);
const EASE_IN = Easing.bezier(...easing.sheetExit);
const nativeDriver = Platform.OS !== 'web';

/** The OS reduce-motion setting (AccessibilityInfo), kept current while the app runs. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (alive) setReduce(on);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/**
 * Bottom sheet (G4: radius-xl top corners). A separate full-screen scrim View (BRAND PVS-012
 * color-scrim, #002E3785) sits behind the sheet and fades; only the sheet slides. Under the OS
 * reduce-motion setting nothing animates.
 *
 * B1 (check 64): `hasInputs` is required, so every sheet states whether it holds an input field
 * (React Native has no DOM to inspect). With none, a tap above the sheet or a drag down closes it
 * through `onClose`, the same handler as the close button and Android back (Cancel). With any, the
 * tap does nothing and the sheet doesn't take the drag. The rule is `@pvs/shared` popup.ts, the
 * same one the web uses.
 *
 * B2 (check 65): the sheet sits in a Modal (its own window, so the screen behind gets no touches
 * and no screen-reader focus); a full-screen layer over that screen takes every tap above the
 * sheet; the scrim and that layer are hidden from screen readers; and the Modal's content is
 * `accessibilityViewIsModal` (VoiceOver stays inside).
 *
 * LAYOUT-020 item 6: an upward flick springs back (popup.ts), and with `scrollBody` the drag
 * starts only when the body is at the top when the gesture starts; otherwise the gesture scrolls
 * the body for its whole length (no hand-off mid-gesture). A sheet without `scrollBody` has a body
 * that doesn't scroll, so it is always at the top.
 */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  full,
  hasInputs,
  scrollBody,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  full?: boolean;
  /** B1: whether the sheet holds any input field (text, radio, checkbox, switch, select). */
  hasInputs: boolean;
  /** LAYOUT-020 (b): the body scrolls (a ScrollView with no top overscroll bounce). */
  scrollBody?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const [scrim] = useState(() => new Animated.Value(0));
  const [slide] = useState(() => new Animated.Value(1)); // 1 = off screen, 0 = in place
  const [sheetHeight, setSheetHeight] = useState(0);
  // LAYOUT-020 (b): whether the body is scrolled to offset 0 now, and as read when the current
  // gesture started (the drag decision uses only the latter).
  const [bodyAtTop, setBodyAtTop] = useState(true);
  const [gestureAtTop, setGestureAtTop] = useState(true);
  // Opening mounts at once; closing keeps the Modal mounted until the sheet is off screen.
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    // Under the OS reduce-motion setting every duration is 0: the scrim and sheet appear at once.
    const ms = (value: number) => (reduceMotion ? 0 : value);
    const timing = (
      v: Animated.Value,
      toValue: number,
      duration: number,
      easing: (t: number) => number,
    ) =>
      Animated.timing(v, {
        toValue,
        duration: ms(duration),
        easing,
        useNativeDriver: nativeDriver,
      });
    const anim = visible
      ? Animated.parallel([
          timing(scrim, 1, SCRIM_IN_MS, EASE_OUT),
          timing(slide, 0, SHEET_ENTER_MS, EASE_OUT),
        ])
      : Animated.parallel([
          timing(scrim, 0, SCRIM_OUT_MS, EASE_IN),
          timing(slide, 1, SHEET_EXIT_MS, EASE_IN),
        ]);
    anim.start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
    return () => anim.stop();
  }, [visible, mounted, reduceMotion, scrim, slide]);

  // B1 drag: only a bottom sheet with no input field takes a downward drag; it follows the finger
  // and closes as Cancel past the shared threshold, or springs back. Taps inside still work,
  // because the gesture is claimed only after a vertical move (SHEET_DRAG.startPx).
  const dragEnabled = !full && backdropDismissible(hasInputs);
  const takesDrag = (g: { dy: number; dx: number }) =>
    !full && sheetDragStarts(g, hasInputs, gestureAtTop);
  const pan = PanResponder.create({
    // Read the body's scroll position once, when the touch starts (never claims the touch).
    onStartShouldSetPanResponderCapture: () => {
      setGestureAtTop(bodyAtTop);
      return false;
    },
    onMoveShouldSetPanResponder: (_, g) => takesDrag(g),
    // A scrolling body would take the move first, so the sheet asks in the capture phase.
    onMoveShouldSetPanResponderCapture: (_, g) => !!scrollBody && takesDrag(g),
    // slide is a fraction of the window height (see translateY), so the sheet tracks the finger.
    onPanResponderMove: (_, g) => slide.setValue(sheetDragOffset(g.dy, hasInputs) / height),
    onPanResponderRelease: (_, g) => {
      const closes = sheetDragCloses({ ...g, height: sheetHeight || height }, hasInputs);
      if (closes) onClose();
      else
        Animated.timing(slide, {
          toValue: 0,
          duration: reduceMotion ? 0 : SHEET_ENTER_MS,
          easing: EASE_OUT,
          useNativeDriver: nativeDriver,
        }).start();
    },
    onPanResponderTerminate: () => slide.setValue(0),
  });

  const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [0, height] });
  return (
    <Modal visible={mounted} transparent={!full} animationType="none" onRequestClose={onClose}>
      <View
        testID="sheet-root"
        accessibilityViewIsModal
        aria-modal
        style={{ flex: 1, justifyContent: full ? 'flex-start' : 'flex-end' }}
      >
        {!full ? (
          <Animated.View
            testID="sheet-scrim"
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: scrimNative, opacity: scrim, pointerEvents: 'none' },
            ]}
          />
        ) : null}
        {!full ? (
          // Takes every tap above the sheet, so nothing reaches the screen behind (B2). It closes
          // the sheet only when B1 allows; screen readers use the close button instead.
          <Pressable
            testID="sheet-backdrop"
            accessible={false}
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{ flex: 1 }}
            onPress={() => {
              if (backdropDismissible(hasInputs)) onClose();
            }}
          />
        ) : null}
        <Animated.View
          testID="sheet"
          accessibilityViewIsModal
          aria-modal
          onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)}
          {...(dragEnabled ? pan.panHandlers : {})}
          style={[
            {
              backgroundColor: color['surface-base'],
              padding: space[6],
              gap: space[4],
              paddingBottom: space[6] + insets.bottom,
              boxShadow: shadow[3],
            } as object,
            full
              ? { flex: 1, paddingTop: space[6] + insets.top }
              : { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
            // PVS-024: with scrollBody the sheet shrinks to the screen so its body scrolls and the
            // title and Close stay on screen (without this the ScrollView never had a limit).
            scrollBody && !full ? { flexShrink: 1 } : null,
            { transform: [{ translateY }] },
          ]}
        >
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Text accessibilityRole="header" style={[type('h3'), { flex: 1 }]}>
              {title}
            </Text>
            <Pressable
              testID="sheet-close"
              accessibilityRole="button"
              accessibilityLabel={P.close}
              onPress={onClose}
              style={{
                width: layout.target,
                height: layout.target,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="x" />
            </Pressable>
          </View>
          {scrollBody ? (
            <ScrollView
              testID="sheet-body"
              style={{ flexShrink: 1 }}
              contentContainerStyle={{ gap: space[4] }}
              scrollEventThrottle={16}
              // No top overscroll bounce, so a downward pull at the top moves the sheet instead.
              bounces={!bodyAtTop}
              overScrollMode={bodyAtTop ? 'never' : 'auto'}
              onScroll={(e) => setBodyAtTop(e.nativeEvent.contentOffset.y <= 0)}
            >
              {children}
            </ScrollView>
          ) : (
            children
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}
