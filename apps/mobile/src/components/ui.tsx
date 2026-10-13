import { P, type InventoryRow, type ProductGroup, type Schedule } from '@pvs/shared';
import { useEffect, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ImageSourcePropType,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { color, layout, radius, shadow, space, type } from '../theme';

/** Lucide icons (ISC), rasterized from lucide-static 1.50.0 and tinted. No SVG renderer is pre-approved. */
const ICONS = {
  'chevron-right': require('../../assets/icons/chevron-right.png'),
  'chevron-left': require('../../assets/icons/chevron-left.png'),
  user: require('../../assets/icons/user.png'),
  funnel: require('../../assets/icons/funnel.png'),
  x: require('../../assets/icons/x.png'),
  search: require('../../assets/icons/search.png'),
  info: require('../../assets/icons/info.png'),
  'circle-check': require('../../assets/icons/circle-check.png'),
  'octagon-alert': require('../../assets/icons/octagon-alert.png'),
  'triangle-alert': require('../../assets/icons/triangle-alert.png'),
  monitor: require('../../assets/icons/monitor.png'),
  'log-out': require('../../assets/icons/log-out.png'),
  eye: require('../../assets/icons/eye.png'),
  'eye-off': require('../../assets/icons/eye-off.png'),
  'arrow-right-left': require('../../assets/icons/arrow-right-left.png'),
  check: require('../../assets/icons/check.png'),
  lock: require('../../assets/icons/lock.png'),
  // LAYOUT-023b §1: the Change password item (lucide key-round, exported like the others).
  'key-round': require('../../assets/icons/key-round.png'),
} satisfies Record<string, ImageSourcePropType>;
export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = layout.iconButton,
  tint = color['text-default'],
}: {
  name: IconName;
  size?: number;
  tint?: string;
}) {
  return (
    <Image
      source={ICONS[name]}
      style={{ width: size, height: size, tintColor: tint }}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

export function H1({ children, style }: { children: ReactNode; style?: object }) {
  return (
    <Text accessibilityRole="header" style={[type('h1'), style]}>
      {children}
    </Text>
  );
}
export function H2({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" style={type('h3')}>
      {children}
    </Text>
  );
}
export function Body({
  children,
  muted,
  strong,
  small,
  style,
}: {
  children: ReactNode;
  muted?: boolean;
  strong?: boolean;
  small?: boolean;
  style?: object;
}) {
  return (
    <Text
      style={[
        type(small ? 'small' : 'body', strong ? 600 : undefined),
        muted ? { color: color['text-muted'] } : null,
        style,
      ]}
    >
      {children}
    </Text>
  );
}

type Kind = 'primary' | 'secondary' | 'tertiary';

/** The fill for a button state. Busy keeps the rest fill (BRAND "Busy" row: `color-action-primary`),
 * so pressing a busy button doesn't change it either. */
export function buttonFill(kind: Kind, state: { pressed: boolean; busy: boolean }) {
  const pressed = state.pressed && !state.busy;
  if (kind === 'primary')
    return pressed ? color['action-primary-pressed'] : color['action-primary'];
  if (kind === 'secondary') return pressed ? color['brand-teal-50'] : color['surface-base'];
  return undefined;
}

/**
 * G4.1 button. Busy (BRAND Busy rows, LAYOUT-009 G4.1): the rest fill and white label stay, the
 * label becomes the busy label (no spinner: BRAND names none), it can't be pressed again
 * (busy + disabled state, like the web's aria-busy + aria-disabled), its width doesn't shrink,
 * and the busy label is announced (BRAND: "announced through a status region").
 */
export function Button({
  kind = 'primary',
  label,
  busyLabel = P.saving,
  onPress,
  busy,
  icon,
  full,
  accessibilityLabel,
}: {
  kind?: Kind;
  label: string;
  busyLabel?: string;
  onPress: () => void;
  busy?: boolean;
  icon?: IconName;
  full?: boolean;
  accessibilityLabel?: string;
}) {
  const fg = kind === 'primary' ? color['text-inverse'] : color.link;
  const isBusy = !!busy;
  const [restWidth, setRestWidth] = useState<number | null>(null);
  useEffect(() => {
    if (isBusy) AccessibilityInfo.announceForAccessibility(busyLabel);
  }, [isBusy, busyLabel]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isBusy ? busyLabel : (accessibilityLabel ?? label)}
      // aria-busy / aria-disabled are React Native's cross-platform busy and disabled state
      // (accessibilityState on iOS and Android, the same attributes on the web).
      aria-busy={isBusy}
      aria-disabled={isBusy}
      // LAYOUT-017: native disabled only while the request runs, so it can't be pressed again.
      disabled={isBusy}
      onPress={isBusy ? undefined : onPress}
      onLayout={(e) => {
        if (!isBusy) setRestWidth(e.nativeEvent.layout.width);
      }}
      style={({ pressed }) => [
        s.btn,
        kind === 'primary' && {
          backgroundColor: buttonFill(kind, { pressed, busy: isBusy }),
          minHeight: layout.targetPhonePrimary,
        },
        kind === 'secondary' && {
          borderColor: color.primary,
          borderWidth: 1,
          backgroundColor: buttonFill(kind, { pressed, busy: isBusy }),
        },
        kind === 'tertiary' && { paddingHorizontal: 0 },
        full && { alignSelf: 'stretch' },
        isBusy && restWidth !== null && { minWidth: restWidth },
      ]}
    >
      {!isBusy && icon ? <Icon name={icon} tint={fg} /> : null}
      <Text
        style={[
          type('body', 600),
          { color: fg },
          kind === 'tertiary' && { textDecorationLine: 'underline' },
        ]}
      >
        {isBusy ? busyLabel : label}
      </Text>
    </Pressable>
  );
}

export function Field({
  label,
  help,
  error,
  children,
}: {
  label: string;
  help?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: space[1] }}>
      <Text style={type('small', 600)}>{label}</Text>
      {help ? (
        <Body small muted>
          {help}
        </Body>
      ) : null}
      {error ? (
        <View style={s.errRow}>
          <Icon name="octagon-alert" size={layout.iconError} tint={color['error-700']} />
          <Text style={[type('small', 600), { color: color['error-700'], flex: 1 }]}>{error}</Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function TextField({
  label,
  help,
  error,
  ...input
}: { label: string; help?: string; error?: string } & TextInputProps) {
  return (
    <Field label={label} help={help} error={error}>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={color['text-placeholder']}
        style={[s.input, error ? s.inputError : null]}
        {...input}
      />
    </Field>
  );
}

export function PasswordField({
  label,
  help,
  error,
  value,
  onChangeText,
  autoComplete,
}: {
  label: string;
  help?: string;
  error?: string;
  value: string;
  onChangeText: (v: string) => void;
  autoComplete: 'password' | 'new-password';
}) {
  const [shown, setShown] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <Field label={label} help={help} error={error}>
      {/* LAYOUT-020 item 5: the box carries the border and the focus ring; the text area flexes
          and the toggle sits beside it, so the value never runs under the toggle. */}
      <View
        testID="password-box"
        style={[s.passwordBox, focused ? s.passwordBoxFocus : null, error ? s.inputError : null]}
      >
        {/* No maxLength: the 12–64 rule is checked, never enforced by cutting the value (G4.2b). */}
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={!shown}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={autoComplete}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[s.passwordInput, error ? s.passwordInputError : null]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={shown ? P.hidePassword : P.showPassword}
          onPress={() => setShown(!shown)}
          style={[s.showBtn, error ? s.showBtnError : null]}
        >
          <Text style={[type('small'), { color: color.link, textDecorationLine: 'underline' }]}>
            {shown ? P.hide : P.show}
          </Text>
        </Pressable>
      </View>
    </Field>
  );
}

const BANNER = {
  error: {
    bg: color['error-50'],
    fg: color['error-700'],
    bar: color['error-600'],
    icon: 'octagon-alert',
  },
  info: { bg: color['info-50'], fg: color['info-700'], bar: color['info-700'], icon: 'info' },
  success: {
    bg: color['success-50'],
    fg: color['success-700'],
    bar: color['success-700'],
    icon: 'circle-check',
  },
} as const;
export function Banner({
  kind,
  title,
  children,
}: {
  kind: keyof typeof BANNER;
  title: string;
  children?: ReactNode;
}) {
  const b = BANNER[kind];
  return (
    <View
      accessibilityRole={kind === 'error' ? 'alert' : 'summary'}
      accessibilityLiveRegion="polite"
      style={[s.banner, { backgroundColor: b.bg, borderLeftColor: b.bar }]}
    >
      <Icon name={b.icon} tint={b.fg} />
      <View style={{ flex: 1, gap: space[1] }}>
        <Text style={[type('small', 600), { color: b.fg }]}>{title}</Text>
        {children}
      </View>
    </View>
  );
}

export function ErrorSummary({
  errors,
  order,
}: {
  errors: Record<string, string>;
  order: string[];
}) {
  const keys = order.filter((k) => errors[k]);
  if (!keys.length) return null;
  return (
    <View
      accessibilityRole="alert"
      style={[
        s.banner,
        { backgroundColor: color['error-50'], borderLeftColor: color['error-600'] },
      ]}
    >
      <Icon name="octagon-alert" tint={color['error-700']} />
      <View style={{ flex: 1, gap: space[1] }}>
        <Text style={[type('body', 600), { color: color['error-700'] }]}>
          {P.errorSummaryTitle}
        </Text>
        {keys.map((k) => (
          <Text
            key={k}
            style={[type('small'), { color: color['error-700'], textDecorationLine: 'underline' }]}
          >
            {errors[k]}
          </Text>
        ))}
      </View>
    </View>
  );
}

function Badge({
  bg,
  fg,
  border,
  icon,
  label,
}: {
  bg: string;
  fg: string;
  border?: string;
  icon?: IconName;
  label: string;
}) {
  return (
    <View style={[s.badge, { backgroundColor: bg, borderColor: border ?? 'transparent' }]}>
      {icon ? <Icon name={icon} size={layout.iconBadge} tint={fg} /> : null}
      <Text style={[type('small', 600), { color: fg }]}>{label}</Text>
    </View>
  );
}
export function ProductGroupBadge({ group }: { group: ProductGroup }) {
  if (group === 'controlled_drug')
    return (
      <Badge
        bg={color['brand-teal-50']}
        fg={color['text-default']}
        border={color['brand-teal-700']}
        icon="lock"
        label={P.productGroups[group]}
      />
    );
  return (
    <Badge bg={color['neutral-100']} fg={color['neutral-700']} label={P.productGroups[group]} />
  );
}
export function ScheduleBadge({ schedule }: { schedule: Schedule }) {
  return (
    <Badge
      bg={color['brand-teal-50']}
      fg={color['text-default']}
      border={color['brand-teal-700']}
      label={P.schedule(schedule)}
    />
  );
}
export function ExpiryTag({ tag }: { tag: InventoryRow['expiry_tag'] }) {
  if (tag === 'expired')
    return (
      <Badge
        bg={color['error-50']}
        fg={color['error-700']}
        border={color['error-600']}
        icon="octagon-alert"
        label={P.tags.expired}
      />
    );
  if (tag === 'expiring')
    return (
      <Badge
        bg={color['warning-50']}
        fg={color['warning-800']}
        border={color['warning-700']}
        icon="triangle-alert"
        label={P.tags.expiring}
      />
    );
  return null;
}
export function BelowReorderTag() {
  return (
    <Badge
      bg={color['warning-50']}
      fg={color['warning-800']}
      border={color['warning-700']}
      icon="triangle-alert"
      label={P.tags.below}
    />
  );
}
export function BadgeRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>{children}</View>;
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function ZeroState({
  icon,
  text,
  children,
}: {
  icon: IconName;
  text: string;
  children?: ReactNode;
}) {
  return (
    <View style={{ alignItems: 'center', gap: space[2], paddingVertical: space[8] }}>
      <Icon name={icon} tint={color['text-muted']} />
      <Body strong>{text}</Body>
      {children}
    </View>
  );
}

export const s = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
    minHeight: layout.target,
    paddingHorizontal: space[5],
    borderRadius: radius.full,
  },
  input: {
    ...type('body'),
    minHeight: layout.controlHeight,
    borderWidth: 1,
    borderColor: color['border-control'],
    borderRadius: radius.md,
    paddingHorizontal: space[3],
    backgroundColor: color['surface-base'],
  },
  inputError: { borderColor: color['error-600'], borderWidth: 2 },
  // LAYOUT-020 item 5 (G4.2b): the bordered box holds the text area and the toggle side by side.
  passwordBox: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: layout.controlHeight,
    borderWidth: 1,
    borderColor: color['border-control'],
    borderRadius: radius.md,
    backgroundColor: color['surface-base'],
  },
  passwordBoxFocus: {
    outlineWidth: 2,
    outlineStyle: 'solid',
    outlineColor: color['focus-ring'],
    outlineOffset: 2,
  },
  passwordInput: {
    ...type('body'),
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    alignSelf: 'stretch',
    paddingLeft: space[3],
    paddingRight: space[2],
    color: color['text-default'],
    // The box draws the ring; the text area draws none of its own (a 0 px solid outline also
    // replaces the browser's default focus outline in the web build).
    outlineWidth: 0,
    outlineStyle: 'solid',
  },
  // The 2 px error border is 1 px thicker, so the text moves in by 1 px less padding.
  passwordInputError: { paddingLeft: space[3] - 1 },
  showBtn: {
    flexGrow: 0,
    flexShrink: 0,
    minWidth: layout.target,
    minHeight: layout.target,
    alignSelf: 'stretch',
    marginVertical: -1,
    marginRight: space[1],
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: space[2],
  },
  // The toggle keeps its 44 px target inside the box's border without making the field taller.
  showBtnError: { marginVertical: -2 },
  errRow: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
  banner: {
    flexDirection: 'row',
    gap: space[3],
    padding: space[4],
    borderRadius: radius.md,
    borderLeftWidth: layout.bannerBar,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[1],
    minHeight: layout.badgeMinHeight,
    paddingHorizontal: space[2],
    borderRadius: radius.sm,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  card: {
    backgroundColor: color['surface-base'],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: color['border-decorative'],
    padding: space[4],
    gap: space[2],
    boxShadow: shadow[1],
  },
});
