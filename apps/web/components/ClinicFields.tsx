'use client';

import { cleanDea, DEFAULT_TIME_ZONE, P, TIME_ZONES, timeZoneDisplay } from '@pvs/shared';
import { SelectField, TextField, type Errors } from './forms';

/** The five required clinic fields (S6, S7 Add clinic). DEA is tidied on blur (A29). */
export function ClinicFields({
  values,
  errors,
  addMode,
}: {
  values?: {
    name?: string;
    address?: string;
    dea_number?: string;
    warning_window_days?: string | number;
    time_zone?: string;
  };
  errors: Errors;
  addMode?: boolean;
}) {
  const tz = TIME_ZONES.map((z) => ({ value: z.iana, label: timeZoneDisplay(z.iana) }));
  const name = (
    <TextField
      name="name"
      label={P.clinicName}
      defaultValue={values?.name}
      error={errors.name}
      autoComplete="off"
    />
  );
  const dea = (
    <TextField
      name="dea_number"
      label={P.deaNumber}
      help={P.deaHelp}
      defaultValue={values?.dea_number}
      error={errors.dea_number}
      autoComplete="off"
      onBlur={(e) => (e.currentTarget.value = cleanDea(e.currentTarget.value))}
      extra={{ autoCapitalize: 'characters', spellCheck: false }}
    />
  );
  const address = (
    <TextField
      name="address"
      label={P.clinicAddress}
      multiline
      defaultValue={values?.address}
      error={errors.address}
    />
  );
  const windowField = (
    <div className={`field${errors.warning_window_days ? ' has-error' : ''}`}>
      <label htmlFor="field-warning_window_days">{P.warningWindowField}</label>
      <p className="help" id="help-warning_window_days">
        {P.windowHelp}
      </p>
      {errors.warning_window_days ? (
        <p className="field-error-msg" id="err-warning_window_days">
          {errors.warning_window_days}
        </p>
      ) : null}
      <div className="suffix-row">
        <input
          id="field-warning_window_days"
          name="warning_window_days"
          className="input input-number"
          type="text"
          inputMode="numeric"
          defaultValue={values?.warning_window_days}
          aria-describedby={`help-warning_window_days${errors.warning_window_days ? ' err-warning_window_days' : ''}`}
          aria-required="true"
          aria-invalid={errors.warning_window_days ? true : undefined}
        />
        <span>{P.daysSuffix}</span>
      </div>
    </div>
  );
  const zone = (
    <SelectField
      name="time_zone"
      label={P.timeZone}
      help={addMode ? P.timeZoneHelpAdd : P.timeZoneHelp}
      defaultValue={values?.time_zone ?? DEFAULT_TIME_ZONE}
      options={tz}
      error={errors.time_zone}
      className="select-tz"
      icon="globe"
    />
  );
  if (addMode)
    return (
      <>
        {name}
        {address}
        {dea}
        {windowField}
        {zone}
      </>
    );
  return (
    <>
      <div className="two-col">
        {name}
        {dea}
      </div>
      <div className="two-col">
        {address}
        {windowField}
      </div>
      {zone}
    </>
  );
}

export const CLINIC_FIELD_ORDER = [
  'name',
  'dea_number',
  'address',
  'warning_window_days',
  'time_zone',
];
export const ADD_CLINIC_FIELD_ORDER = [
  'name',
  'address',
  'dea_number',
  'warning_window_days',
  'time_zone',
];
