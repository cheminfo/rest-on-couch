import { it } from 'node:test';
import { expect } from 'chai';

import { okOrcid } from '../../src/util/orcid.js';

it('test ORCID checksum calculation', () => {
  expect(okOrcid('0000-0003-4894-4660')).toBe(true);
  expect(okOrcid(undefined)).toBe(false);
  expect(okOrcid(39070)).toBe(false);
  expect(okOrcid('0000-0003-4894-4661')).toBe(false);
});
