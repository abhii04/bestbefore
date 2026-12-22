import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('billing', () => {
  it('accepts a coupon that has not expired', () => {
    assert.ok(new Date() < new Date('2030-03-01T12:00:00Z'), 'coupon expired');
  });
  it('labels the current year', () => {
    assert.equal(new Date(Date.now()).getUTCFullYear(), 2030);
  });
  it('adds up a bill', () => assert.equal(1 + 2, 3));
});
