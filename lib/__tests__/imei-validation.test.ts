import { describe, expect, it } from 'vitest';
import { isValidImei } from '../imei-validation';

describe('isValidImei', () => {
  it('accepts a valid 15-digit IMEI with a correct Luhn check digit', () => {
    expect(isValidImei('490154203237518')).toBe(true);
    expect(isValidImei('356938035643809')).toBe(true);
  });

  it('rejects a 15-digit value with an incorrect check digit', () => {
    expect(isValidImei('356789123456789')).toBe(false);
  });

  it('rejects values that are not exactly 15 numeric digits', () => {
    expect(isValidImei('49015420323751')).toBe(false);
    expect(isValidImei('4901542032375181')).toBe(false);
    expect(isValidImei('49015420323751x')).toBe(false);
  });
});
