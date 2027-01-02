'use client';

import { P } from '@pvs/shared';
import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Icon } from './ui';

export type Errors = Record<string, string>;

/** Error summary (G4.2): heading, one link per failing field, takes focus. */
export function ErrorSummary({
  errors,
  order,
  labels,
  focusKey,
}: {
  errors: Errors;
  order: string[];
  labels?: Record<string, string>;
  /** When given, focus moves to the summary only when this changes (a controlled form re-renders
   * on every keystroke, and focus must not jump while typing). */
  focusKey?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const keys = order.filter((k) => errors[k]);
  const hasKeys = keys.length > 0;
  useEffect(() => {
    if (focusKey === undefined && hasKeys) ref.current?.focus();
  });
  useEffect(() => {
    if (focusKey !== undefined && hasKeys) ref.current?.focus();
    // Only a new failed submit moves focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);
  if (!keys.length) return null;
  return (
    <div
      className="error-summary"
      role="alert"
      tabIndex={-1}
      ref={ref}
      aria-labelledby="error-summary-title"
    >
      <h2 id="error-summary-title">
        <Icon name="octagon-alert" />
        {P.errorSummaryTitle}
      </h2>
      <ul>
        {keys.map((k) => (
          <li key={k}>
            <a href={`#field-${k}`}>{labels?.[k] ?? errors[k]}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="field-error-msg">
      <Icon name="octagon-alert" size={18} />
      {message}
    </p>
  );
}

interface FieldProps {
  name: string;
  label: ReactNode;
  help?: string;
  error?: string;
  children: (ids: { id: string; describedBy?: string }) => ReactNode;
}

export function Field({ name, label, help, error, children }: FieldProps) {
  const helpId = `help-${name}`;
  const errId = `err-${name}`;
  const describedBy =
    [help ? helpId : null, error ? errId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={`field-${name}`}>{label}</label>
      {help ? (
        <p className="help" id={helpId}>
          {help}
        </p>
      ) : null}
      <div id={errId}>
        <FieldError message={error} />
      </div>
      {children({ id: `field-${name}`, describedBy })}
    </div>
  );
}

export function TextField(props: {
  name: string;
  label: string;
  help?: string;
  error?: string;
  defaultValue?: string;
  type?: string;
  autoComplete?: string;
  multiline?: boolean;
  disabled?: boolean;
  onBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
  extra?: Record<string, string | boolean>;
}) {
  return (
    <Field name={props.name} label={props.label} help={props.help} error={props.error}>
      {({ id, describedBy }) =>
        props.multiline ? (
          <textarea
            id={id}
            name={props.name}
            className="textarea"
            defaultValue={props.defaultValue}
            aria-describedby={describedBy}
            aria-required="true"
            aria-invalid={props.error ? true : undefined}
            disabled={props.disabled}
          />
        ) : (
          <input
            id={id}
            name={props.name}
            className="input"
            type={props.type ?? 'text'}
            defaultValue={props.defaultValue}
            autoComplete={props.autoComplete}
            aria-describedby={describedBy}
            aria-required="true"
            aria-invalid={props.error ? true : undefined}
            disabled={props.disabled}
            onBlur={props.onBlur}
            {...props.extra}
          />
        )
      }
    </Field>
  );
}

/** G4.2b: Show/Hide inside the field, no maxlength, paste allowed. */
export function PasswordField({
  name,
  label,
  help,
  error,
  autoComplete,
  defaultValue,
}: {
  name: string;
  label: string;
  help?: string;
  error?: string;
  autoComplete: 'new-password' | 'current-password';
  defaultValue?: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <Field name={name} label={label} help={help} error={error}>
      {({ id, describedBy }) => (
        <div className="password-wrap">
          <input
            id={id}
            name={name}
            className="input"
            type={shown ? 'text' : 'password'}
            autoComplete={autoComplete}
            aria-describedby={describedBy}
            aria-required="true"
            aria-invalid={error ? true : undefined}
            defaultValue={defaultValue}
            spellCheck={false}
            autoCapitalize="off"
          />
          <button
            type="button"
            className="password-toggle"
            aria-label={shown ? P.hidePassword : P.showPassword}
            aria-pressed={shown}
            onClick={() => setShown((s) => !s)}
          >
            <Icon name={shown ? 'eye-off' : 'eye'} />
            {shown ? P.hide : P.show}
          </button>
        </div>
      )}
    </Field>
  );
}

export function SelectField({
  name,
  label,
  help,
  error,
  options,
  defaultValue,
  placeholder,
  onChange,
  className,
  icon,
  disabled,
  extraDescribedBy,
}: {
  name: string;
  label: string;
  help?: string;
  error?: string;
  options: { value: string; label: string }[];
  defaultValue?: string;
  placeholder?: string;
  onChange?: (v: string) => void;
  className?: string;
  icon?: 'globe';
  disabled?: boolean;
  extraDescribedBy?: string;
}) {
  return (
    <Field name={name} label={label} help={help} error={error}>
      {({ id, describedBy }) => {
        const select = (
          <select
            id={id}
            name={name}
            className={`select ${className ?? ''}`}
            defaultValue={defaultValue ?? (placeholder !== undefined ? '' : undefined)}
            aria-describedby={
              [describedBy, extraDescribedBy].filter(Boolean).join(' ') || undefined
            }
            aria-required="true"
            aria-invalid={error ? true : undefined}
            onChange={onChange ? (e) => onChange(e.target.value) : undefined}
            disabled={disabled}
          >
            {placeholder !== undefined ? (
              <option value="" disabled>
                {placeholder}
              </option>
            ) : null}
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        );
        return icon ? (
          <div className={`with-icon ${className ?? ''}`}>
            <Icon name={icon} />
            {select}
          </div>
        ) : (
          select
        );
      }}
    </Field>
  );
}

/** G4.2c: no default, nothing pre-selected. */
export function YesNoField({
  name,
  legend,
  help,
  error,
}: {
  name: string;
  legend: string;
  help?: string;
  error?: string;
}) {
  const helpId = useId();
  return (
    <fieldset
      className={`field${error ? ' has-error' : ''}`}
      aria-describedby={help ? helpId : undefined}
      aria-required="true"
    >
      <legend>{legend}</legend>
      {help ? (
        <p className="help" id={helpId}>
          {help}
        </p>
      ) : null}
      <FieldError message={error} />
      <div className="radio-row">
        <label className="radio">
          <input type="radio" name={name} value="yes" id={`field-${name}`} required />
          {P.yes}
        </label>
        <label className="radio">
          <input type="radio" name={name} value="no" required />
          {P.no}
        </label>
      </div>
    </fieldset>
  );
}

/** G4.6 toggle: role="switch", On/Off text beside it. Inside a dialog it only changes local state. */
export function Toggle({
  label,
  checked,
  onChange,
  busy,
  name,
  describedBy,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  busy?: boolean;
  name?: string;
  /** Id of a help line under the switch (COPY-021 N1). */
  describedBy?: string;
}) {
  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        aria-describedby={describedBy}
        aria-busy={busy || undefined}
        disabled={busy}
        className="toggle"
        onClick={() => onChange(!checked)}
      >
        <span className="toggle-track">
          <span className="toggle-knob">{checked ? <Icon name="check" size={12} /> : null}</span>
        </span>
        <span>{checked ? P.on : P.off}</span>
      </button>
      {name ? <input type="hidden" name={name} value={checked ? 'on' : 'off'} /> : null}
    </>
  );
}

/**
 * G4.1 submit button. Busy (BRAND Busy rows, LAYOUT-009 G4.1): the rest fill and white label stay
 * (no disabled grey, no spinner), the label becomes the busy label, `aria-busy` and
 * `aria-disabled` are set so it can't be pressed again while keeping focus, its width doesn't
 * shrink, and the busy label is announced through a status region.
 */
export function SubmitButton({
  children,
  pending,
  kind = 'primary',
  full,
  busyLabel = P.saving,
  form,
  forceDisabled,
  describedBy,
}: {
  children: ReactNode;
  pending: boolean;
  kind?: 'primary' | 'destructive' | 'secondary';
  full?: boolean;
  /** The label while busy (default "Saving…"). */
  busyLabel?: string;
  /** The form it submits, when it sits outside it (a dialog's fixed footer). */
  form?: string;
  forceDisabled?: boolean;
  describedBy?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const restWidth = useRef(0);
  useLayoutEffect(() => {
    // G4.1 "fixed width": measured at rest, and held as a minimum while busy, so the busy label
    // can't make the button narrower. Written to the DOM after layout, never read during render.
    const el = ref.current;
    if (!el) return;
    if (pending) el.style.minWidth = restWidth.current ? `${restWidth.current}px` : '';
    else {
      el.style.minWidth = '';
      restWidth.current = el.offsetWidth;
    }
  });
  return (
    <>
      <button
        ref={ref}
        type="submit"
        form={form}
        className={`btn btn-${kind}${full ? ' btn-full' : ''}`}
        aria-busy={pending || undefined}
        aria-disabled={pending || forceDisabled || undefined}
        aria-describedby={describedBy}
        onClick={(e) => {
          if (pending || forceDisabled) e.preventDefault();
        }}
      >
        {pending ? busyLabel : children}
      </button>
      <span role="status" className="visually-hidden">
        {pending ? busyLabel : ''}
      </span>
    </>
  );
}

/** Runs a server action without React's automatic form reset, so entered values are kept after a
 * refused submit (G4.2, SC 3.3.7). */
export function useFormAction<S>(
  serverAction: (prev: S, form: FormData) => Promise<S>,
  initial: S,
) {
  const [state, dispatch, pending] = useActionState<S, FormData>(
    serverAction as (prev: Awaited<S>, form: FormData) => Promise<S>,
    initial as Awaited<S>,
  );
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => dispatch(data));
  };
  return [state, onSubmit, pending] as const;
}
