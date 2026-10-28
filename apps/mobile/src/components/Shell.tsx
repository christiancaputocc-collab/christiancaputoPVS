import { P, ROLE_LABELS } from '@pvs/shared';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../lib/auth';
import { color, gradient, gradientFallback, layout, radius, shadow, space, type } from '../theme';
import { Sheet } from './Sheet';
import { Banner, Body, Button, ErrorSummary, H1, Icon, TextField } from './ui';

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

// The bottom sheet lives in ./Sheet (B1/B2, PVS-019); re-exported for existing imports.
export { Sheet };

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

/** G1 phone app bar: mark, clinic context, Switch (Owner, always: PVS-027), account. */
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
  const [reportOpen, setReportOpen] = useState(false);
  const [reportDetails, setReportDetails] = useState('');
  const [reportError, setReportError] = useState('');
  const [reportFailed, setReportFailed] = useState(false);
  const closeReport = () => {
    setReportOpen(false);
    setReportError('');
    setReportFailed(false);
  };
  const submitReport = () => {
    if (!reportDetails.trim()) {
      setReportError(P.enterAppReportDetails);
      setReportFailed(false);
      return;
    }
    setReportError('');
    setReportFailed(true);
  };
  // PVS-027 (owner 16:20 CT): the Owner always gets the switcher, even with one clinic.
  const canSwitch = me?.role === 'owner' && !noClinic;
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
                  <Text
                    numberOfLines={1}
                    style={[type('label-caps'), { color: color['neutral-200'] }]}
                  >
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
      <Sheet
        visible={account}
        onClose={() => setAccount(false)}
        title={P.account}
        hasInputs={false}
      >
        <View style={{ gap: space[1] }}>
          <Body strong>{me?.name}</Body>
          {me ? (
            <Body small muted>
              {ROLE_LABELS[me.role]}
            </Body>
          ) : null}
        </View>
        {/* PVS-027: above Sign out, same style. Not reachable on a temporary password (S1b). */}
        {me && !me.must_change_password ? (
          <Button
            kind="secondary"
            icon="user"
            label={P.accountSettings}
            full
            onPress={() => {
              setAccount(false);
              router.push('/account');
            }}
          />
        ) : null}
        {me && !me.must_change_password ? (
          <Button
            kind="secondary"
            icon="info"
            label={P.reportIssue}
            full
            onPress={() => {
              setAccount(false);
              setReportDetails('');
              setReportError('');
              setReportFailed(false);
              setReportOpen(true);
            }}
          />
        ) : null}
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
      <Sheet visible={reportOpen} onClose={closeReport} title={P.reportIssueTitle} hasInputs={true}>
        <View style={{ gap: space[3] }}>
          {reportError ? (
            <ErrorSummary errors={{ details: reportError }} order={['details']} />
          ) : null}
          {reportFailed ? <Banner kind="error" title={P.reportSendFailed} /> : null}
          <Body>{P.appReportHelp}</Body>
          <Body muted>
            {P.appReportIncludes(
              back?.label ?? P.nav.inventory,
              clinic?.name ?? '',
              me ? ROLE_LABELS[me.role] : '',
            )}
          </Body>
          <TextField
            label={P.reportDetailsLabel}
            value={reportDetails}
            onChangeText={(t) => {
              setReportDetails(t);
              if (reportError) setReportError('');
            }}
            error={reportError || undefined}
          />
          <Button kind="primary" label={P.sendReport} full onPress={submitReport} />
          <Button kind="secondary" label={P.cancel} full onPress={closeReport} />
        </View>
      </Sheet>
      <Sheet
        visible={switching}
        onClose={() => setSwitching(false)}
        title={P.switchClinicTitle}
        full
        hasInputs={false}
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
        {/* PVS-027: Add clinic is on the web only; the phone says so. */}
        <Body small muted>
          {P.addClinicOnComputer}
        </Body>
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
