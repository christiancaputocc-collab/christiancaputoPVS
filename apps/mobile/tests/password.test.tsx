import { P } from '@pvs/shared';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { StyleSheet, TextInput } from 'react-native';
import { PasswordField } from '../src/components/ui';
import { color, layout, space } from '../src/theme';

function render(error?: string) {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <PasswordField
        label="L"
        value={'Abcdefghij'.repeat(4)}
        onChangeText={() => {}}
        autoComplete="password"
        error={error}
      />,
    );
  });
  const box = () => r.root.findAll((n) => n.props.testID === 'password-box')[0]!;
  const input = () => r.root.findByType(TextInput);
  const toggle = () =>
    r.root.find(
      (n) =>
        n.props.accessibilityRole === 'button' &&
        typeof n.props.onPress === 'function' &&
        n.props.style !== undefined,
    );
  const flat = (n: { props: { style: unknown } }) =>
    StyleSheet.flatten(
      typeof n.props.style === 'function'
        ? (n.props.style as (s: { pressed: boolean }) => unknown)({ pressed: false })
        : n.props.style,
    ) as Record<string, unknown>;
  return { r, box, input, toggle, flat };
}

describe('LAYOUT-020 item 5: phone password field', () => {
  it('the box carries the border; the text area flexes and the toggle sits beside it', () => {
    const { box, input, toggle, flat } = render();
    const b = flat(box());
    expect(b).toMatchObject({
      flexDirection: 'row',
      borderWidth: 1,
      borderColor: color['border-control'],
      minHeight: layout.controlHeight,
    });
    const i = flat(input());
    expect(i).toMatchObject({ flexGrow: 1, flexShrink: 1, minWidth: 0, paddingRight: space[2] });
    expect(i.borderWidth ?? 0).toBe(0);
    // No fixed room reserved for the toggle any more.
    expect(i.paddingRight).not.toBe(layout.target + space[24]);
    const t = flat(toggle());
    expect(t.position).toBeUndefined();
    expect(t).toMatchObject({ flexShrink: 0, minWidth: layout.target, minHeight: layout.target });
    // Input first, toggle second, both children of the box.
    const kids = box().findAll((n) => n === input() || n === toggle(), { deep: true });
    expect(kids[0]).toBe(input());
  });
  it('focus in the text area puts the ring on the box', () => {
    const { box, input, flat } = render();
    expect(flat(box()).outlineWidth).toBeUndefined();
    act(() => input().props.onFocus());
    expect(flat(box())).toMatchObject({
      outlineWidth: 2,
      outlineColor: color['focus-ring'],
      outlineOffset: 2,
    });
    act(() => input().props.onBlur());
    expect(flat(box()).outlineWidth).toBeUndefined();
  });
  it('error: a 2 px error border on the whole box; the text moves by at most 1 px', () => {
    const rest = render();
    const err = render('E');
    expect(err.flat(err.box())).toMatchObject({ borderWidth: 2, borderColor: color['error-600'] });
    const x = (h: typeof rest) =>
      (h.flat(h.box()).borderWidth as number) + (h.flat(h.input()).paddingLeft as number);
    expect(Math.abs(x(err) - x(rest))).toBeLessThanOrEqual(1);
  });
  it('Show/Hide behaviour and names are unchanged', () => {
    const { r, input, toggle } = render();
    expect(input().props.secureTextEntry).toBe(true);
    expect(toggle().props.accessibilityLabel).toBe(P.showPassword);
    act(() => toggle().props.onPress());
    expect(input().props.secureTextEntry).toBe(false);
    expect(toggle().props.accessibilityLabel).toBe(P.hidePassword);
    expect(r.root.findAll((n) => n.props.children === P.hide).length).toBeGreaterThan(0);
  });
});

// Item 1 parity and item 4 are layout props in screens that need the whole app around them, so
// these read the source; the Expo web preview measures them (ev-020-after.json).
describe('LAYOUT-020 items 1 (parity) and 4: source checks', () => {
  const src = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');
  it('C20-1.7: the Shell header "Clinic" label is one line (numberOfLines 1), like the name', () => {
    const shell = src('src/components/Shell.tsx');
    const at = shell.indexOf("style={[type('label-caps')");
    expect(shell.slice(at - 120, at)).toMatch(/<Text\s+numberOfLines=\{1\}\s+$/);
    expect(shell.slice(at, at + 120)).toContain('{P.clinic}');
  });
  it('C20-4.2: Filters actions are a column, space-3 apart: Apply (full, primary) then Clear (full, secondary)', () => {
    const inv = src('app/inventory/index.tsx');
    const block = inv.slice(inv.indexOf('<View style={{ gap: space[3] }}>'));
    expect(block.indexOf('label={P.apply}')).toBeGreaterThan(0);
    expect(block.indexOf('label={P.apply}')).toBeLessThan(block.indexOf('label={P.clear}'));
    expect(block.slice(0, block.indexOf('label={P.clear}'))).toMatch(
      /<Button\s+full\s+label=\{P\.apply\}[\s\S]*<Button\s+full\s+kind="secondary"\s*$/,
    );
    expect(inv).not.toContain("flexDirection: 'row', gap: space[3] }}>\n          <Button");
  });
});
