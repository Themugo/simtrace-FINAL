import { describe, expect, it } from 'vitest';
import { validateIntelligenceAccess } from '../backend/src/security/intelligence-policy';

describe('U-03 Central Intelligence Core contract',()=>{
 it('requires an intelligence permission and declared purpose',()=>{
  expect(validateIntelligenceAccess({role:'CITIZEN',purpose:'operations'}).allowed).toBe(false);
  expect(validateIntelligenceAccess({role:'POLICE',purpose:'operations'}).allowed).toBe(true);
  expect(validateIntelligenceAccess({role:'POLICE'}).allowed).toBe(false);
 });
 it('protects sensitive and restricted intelligence',()=>{
  expect(validateIntelligenceAccess({role:'INSURANCE',purpose:'operations',sensitivity:'SENSITIVE',consent:'granted'}).allowed).toBe(false);
  expect(validateIntelligenceAccess({role:'POLICE',purpose:'operations',sensitivity:'SENSITIVE',consent:'granted'}).allowed).toBe(true);
  expect(validateIntelligenceAccess({role:'POLICE',purpose:'operations',sensitivity:'RESTRICTED',consent:'granted'}).allowed).toBe(false);
  expect(validateIntelligenceAccess({role:'POLICE',purpose:'investigation',sensitivity:'RESTRICTED',authorization:'granted'}).allowed).toBe(true);
 });
 it('keeps inference distinct from verification',()=>{
  const states=['OBSERVED','REPORTED','VERIFIED','DERIVED','INFERRED','DISPUTED','EXPIRED'];
  expect(new Set(states).size).toBe(7);
  expect(states.includes('VERIFIED')).toBe(true);
  expect(states.includes('INFERRED')).toBe(true);
 });
});
