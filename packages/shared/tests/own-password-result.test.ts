import { describe, expect, it } from 'vitest';
import { interpretOwnPasswordResult, OWN_PASSWORD_SAVED, P } from '../src';

const err = (code: string) => ({ message: `pvs:${code}` });

describe('change_own_password result: only an explicit success is a save', () => {
  it('explicit success is saved', () => {
    expect(OWN_PASSWORD_SAVED).toBe('password_changed');
    expect(interpretOwnPasswordResult('password_changed', null)).toEqual({ kind: 'saved' });
  });
  it.each([
    ['empty string (an empty 204 body)', ''],
    ['null', null],
    ['undefined', undefined],
    ['unknown string', 'ok'],
    ['unknown string resembling success', 'password_saved'],
    ['non-string', true],
  ])('%s is the general error, never saved', (_n, data) => {
    expect(interpretOwnPasswordResult(data, null)).toEqual({ kind: 'general' });
  });
  it.each([
    ['current_wrong', P.current_wrong],
    ['current_too_many', P.current_too_many],
  ])('%s result goes on Current', (code, message) => {
    expect(interpretOwnPasswordResult(code, null)).toEqual({
      kind: 'field',
      field: 'current',
      message,
    });
  });
  it.each([
    ['current_empty', 'current', P.current_empty],
    ['password_characters_check', 'current', P.password_characters_check],
    ['password_characters', 'password', P.password_characters],
    ['password_same_as_current', 'password', P.password_same_as_current],
    ['password_empty', 'password', P.password_empty],
    ['password_too_short', 'password', P.password_too_short],
    ['password_too_long', 'password', P.password_too_long],
  ])('%s error goes on its field', (code, field, message) => {
    expect(interpretOwnPasswordResult(null, err(code))).toEqual({ kind: 'field', field, message });
  });
  it.each([
    ['not_allowed', err('not_allowed')],
    ['unknown pvs code', err('something_new')],
    ['a field code from another form', err('invalid:name')],
    ['no pvs code', { message: 'JWT expired' }],
    ['empty message', { message: '' }],
  ])('%s error is the general error', (_n, e) => {
    expect(interpretOwnPasswordResult(null, e)).toEqual({ kind: 'general' });
  });
  it('an error wins over a success-looking result', () => {
    expect(interpretOwnPasswordResult('password_changed', err('not_allowed'))).toEqual({
      kind: 'general',
    });
  });
});
