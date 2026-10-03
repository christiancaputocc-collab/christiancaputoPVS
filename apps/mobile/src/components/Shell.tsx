import { P, ROLE_LABELS } from '@pvs/shared';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../lib/auth';
import { duration, easing, scrimNative } from '@pvs/tokens';
import { color, gradient, gradientFallback, layout, radius, shadow, space, type } from '../theme';
import { Body, Button, H1, Icon } from './ui';

const appBarBg = {
  backgroundColor: gradientFallback['app-bar'],
  // RN 0.86 renders CSS gradients through experimental_backgroundImage (expo-linear-gradient isn't
  // pre-approved). Where unsupported, the solid teal-900 fallback shows (BRAND "Solid fallback").
  experimental_backgroundImage: gradient['app-bar'],
} as object;
const logoRule = {
  height: layout.logoRule,
  backgroundColor: gradientFallback.logo,
  experimental_backgroundImage: gradient.logo,
} as object;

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
function useReduceMotion(): boolean {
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
 * reduce-motion setting nothing animates. Tapping above the sheet closes it, as before (rulings
 * B1/B2 are open with Product).
 */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  full,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  full?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const [scrim] = useState(() => new Animated.Value(0));
  const [slide] = useState(() => new Animated.Value(1)); // 1 = off screen, 0 = in place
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

  const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [0, height] });
  return (
    <Modal visible={mounted} transparent={!full} animationType="none" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: full ? 'flex-start' : 'flex-end' }}>
        {!full ? (
          <Animated.View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: scrimNative, opacity: scrim, pointerEvents: 'none' },
            ]}
          />
        ) : null}
        {!full ? (
          <Pressable accessibilityLabel={P.close} style={{ flex: 1 }} onPress={onClose} />
        ) : null}
        <Animated.View
          accessibilityViewIsModal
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
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

export function ClinicRows({ onPick, busy }: { onPick: (id: string) => void; busy?: boolean }) {
  const { me, clinic } = useAuth();
  const list = [...(me?.clinics ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }),
  );
  return (
    <View style={{ gap: space[3] }}>
      {list.map((c) => {
        const current = c.id === clinic?.id;
        return (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            accessibilityLabel={`${c.name}${current ? `, ${P.current}` : ''}`}
            disabled={busy}
            onPress={() => onPick(c.id)}
            style={({ pressed }) => [
              {
                minHeight: layout.switcherRowPhone,
                borderRadius: radius.lg,
                borderWidth: 1,
                borderColor: current ? color['brand-teal-700'] : color['border-control'],
                padding: space[4],
                flexDirection: 'row',
                alignItems: 'center',
                gap: space[3],
                boxShadow: shadow[1],
              } as object,
              {
                backgroundColor: pressed
                  ? color['brand-teal-100']
                  : current
                    ? color['brand-teal-50']
                    : color['surface-base'],
              },
            ]}
          >
            <View style={{ flex: 1, gap: space[1] }}>
              <Body strong>{c.name}</Body>
              {c.address ? (
                <Body small muted>
                  {c.address}
                </Body>
              ) : null}
            </View>
            {current ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space[1],
                  borderWidth: 1,
                  borderColor: color['brand-teal-700'],
                  backgroundColor: color['brand-teal-50'],
                  borderRadius: radius.sm,
                  paddingHorizontal: space[2],
                  minHeight: layout.badgeMinHeight,
                }}
              >
                <Icon name="check" size={layout.iconBadge} />
                <Text style={type('small', 600)}>{P.current}</Text>
              </View>
            ) : (
              <Icon name="chevron-right" />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/** G1 phone app bar: mark, clinic context, Switch (Owner with 2+ clinics), account. */
export function AppBar({
  back,
  noClinic,
}: {
  back?: { label: string; onPress: () => void };
  noClinic?: boolean;
}) {
  const { me, clinic, choose, signOut, setToast } = useAuth();
  const insets = useSafeAreaInsets();
  const [account, setAccount] = useState(false);
  const [switching, setSwitching] = useState(false);
  const canSwitch = me?.role === 'owner' && (me?.clinics.length ?? 0) > 1 && !noClinic;
  return (
    <View>
      <StatusBar style="light" />
      <View style={[appBarBg, { paddingTop: insets.top }]}>
        <View
          style={{
            height: layout.appBarPhone,
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: space[4],
            gap: space[3],
          }}
        >
          {back ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={back.label}
              onPress={back.onPress}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: layout.target,
                gap: space[1],
                flex: 1,
              }}
            >
              <Icon name="chevron-left" tint={color['link-inverse']} />
              <Text
                style={[
                  type('small', 600),
                  { color: color['link-inverse'], textDecorationLine: 'underline' },
                ]}
              >
                {back.label}
              </Text>
            </Pressable>
          ) : (
            <>
              <Image
                source={require('../../assets/brand/pvs-mark-reversed.png')}
                style={{
                  width: layout.logoMarkReversedPhone,
                  height: layout.logoMarkReversedPhone,
                }}
                resizeMode="contain"
                accessibilityLabel={P.logoAlt}
              />
              {clinic && !noClinic ? (
                <View
                  style={{ flex: 1 }}
                  accessible
                  accessibilityLabel={`${P.clinic}: ${clinic.name}`}
                >
                  <Text style={[type('label-caps'), { color: color['neutral-200'] }]}>
                    {P.clinic}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[type('small', 600), { color: color['text-inverse'] }]}
                  >
                    {clinic.name}
                  </Text>
                </View>
              ) : (
                <View style={{ flex: 1 }} />
              )}
              {canSwitch ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={P.switchClinic}
                  onPress={() => setSwitching(true)}
                  style={{
                    minHeight: layout.target,
                    minWidth: layout.target,
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={[
                      type('small', 600),
                      { color: color['link-inverse'], textDecorationLine: 'underline' },
                    ]}
                  >
                    {P.switchShort}
                  </Text>
                </Pressable>
              ) : null}
            </>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={P.account}
            onPress={() => setAccount(true)}
            style={{
              width: layout.target,
              height: layout.target,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="user" tint={color['text-inverse']} />
          </Pressable>
        </View>
      </View>
      <View style={logoRule} />
      <Sheet visible={account} onClose={() => setAccount(false)} title={P.account}>
        <View style={{ gap: space[1] }}>
          <Body strong>{me?.name}</Body>
          {me ? (
            <Body small muted>
              {ROLE_LABELS[me.role]}
            </Body>
          ) : null}
        </View>
        <Button
          kind="secondary"
          icon="log-out"
          label={P.signOut}
          full
          onPress={async () => {
            setAccount(false);
            await signOut();
            router.replace('/sign-in');
          }}
        />
      </Sheet>
      <Sheet
        visible={switching}
        onClose={() => setSwitching(false)}
        title={P.switchClinicTitle}
        full
      >
        <Body muted>{P.switchClinicHelp}</Body>
        <ScrollView contentContainerStyle={{ gap: space[3] }}>
          <ClinicRows
            onPick={(id) => {
              setSwitching(false);
              if (id === clinic?.id) return;
              choose(id);
              const name = me?.clinics.find((c) => c.id === id)?.name ?? '';
              setToast(P.nowViewing(name));
              // A14: same screen type for the new clinic, except Item detail goes to Inventory.
              router.replace('/inventory');
            }}
          />
        </ScrollView>
        <Button kind="secondary" label={P.cancel} onPress={() => setSwitching(false)} full />
      </Sheet>
    </View>
  );
}

export function Toast() {
  const { toast, setToast } = useAuth();
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), layout.toastMinMs);
    return () => clearTimeout(t);
  }, [toast, setToast]);
  if (!toast) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={
        {
          position: 'absolute',
          left: space[4],
          right: space[4],
          bottom: space[8],
          backgroundColor: color['surface-inverse'],
          borderRadius: radius.md,
          padding: space[4],
          boxShadow: shadow[2],
        } as object
      }
    >
      <Text style={[type('small', 600), { color: color['text-inverse'] }]}>{toast}</Text>
    </View>
  );
}

/** Signed-in screen frame: app bar + scrolling content on color-surface-page with space-4 margins. */
export function Screen({
  children,
  back,
  noClinic,
}: {
  children: ReactNode;
  back?: { label: string; onPress: () => void };
  noClinic?: boolean;
}) {
  return (
    <View style={{ flex: 1, backgroundColor: color['surface-page'] }}>
      <AppBar back={back} noClinic={noClinic} />
      <ScrollView contentContainerStyle={{ padding: space[4], gap: space[4] }}>
        {children}
      </ScrollView>
      <Toast />
    </View>
  );
}

/** Screens without the shell (S1, S1b): light page, single column, space-4 margins. */
export function Plain({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: color['surface-page'] }}>
      <StatusBar style="dark" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: space[4],
          paddingTop: space[4] + insets.top,
          gap: space[6],
        }}
      >
        {children}
      </ScrollView>
    </View>
  );
}

/** G5.3 Not available, and G5.4 Desktop-only notice. */
export function NotAvailable() {
  return (
    <Screen>
      {/* G5.3: a plain page in the shell (not a card), identical for "missing" and "not allowed". */}
      <View style={{ gap: space[4] }}>
        <Icon name="info" />
        <H1>{P.notAvailableTitle}</H1>
        <Body>{P.notAvailableLine}</Body>
        <Button
          kind="secondary"
          label={P.goToInventory}
          onPress={() => router.replace('/inventory')}
          full
        />
      </View>
    </Screen>
  );
}
export function DesktopOnly({ title }: { title: string }) {
  return (
    <Screen>
      <View
        style={
          {
            backgroundColor: color['surface-base'],
            borderRadius: radius.lg,
            padding: space[4],
            gap: space[4],
            borderWidth: 1,
            borderColor: color['border-decorative'],
            boxShadow: shadow[1],
          } as object
        }
      >
        <Icon name="monitor" />
        <H1>{title}</H1>
        <Body>{P.desktopOnly}</Body>
        <Button
          kind="secondary"
          label={P.goToInventory}
          onPress={() => router.replace('/inventory')}
          full
        />
      </View>
    </Screen>
  );
}
