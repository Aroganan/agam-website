import assert from 'node:assert/strict';
import test from 'node:test';
import { formatEstimatedCost } from '../assets/js/pricing-config.js';

test('LKR estimates switch to a range only when they exceed 1,200', () => {
  assert.equal(formatEstimatedCost(1200), 'LKR 1200.00');
  assert.equal(formatEstimatedCost(1200.01), 'LKR 950 – LKR 1,450');
});

test('LKR estimates above 1,200 display a 500-wide range', () => {
  assert.equal(formatEstimatedCost(1500), 'LKR 1,250 – LKR 1,750');
});
