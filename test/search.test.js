import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAY, MINUTE, parseWhen, probeDates } from '../src/dates.js';
import { findExpiries } from '../src/search.js';

const from = Date.UTC(2030, 0, 1);
const until = from + 730 * DAY;

/** Fakes a suite: each test is a function of the time that says whether it passes. */
function suite(tests) {
  const calls = [];
  const run = async (time) => {
    calls.push(time);
    return new Map(Object.entries(tests).map(([name, passes]) => [name, { status: passes(time) ? 'passed' : 'failed' }]));
  };
  return { run, calls };
}

test('finds a separate date for every test', async () => {
  const march = Date.UTC(2030, 2, 14, 15, 9);
  const nextYear = Date.UTC(2031, 0, 1);
  const { run } = suite({ march: (t) => t < march, year: (t) => t < nextYear, fine: () => true });
  const { passing, expiries } = await findExpiries({ run, from, until, precision: MINUTE });
  assert.equal(passing, 3);
  assert.deepEqual(expiries.map((e) => [e.name, e.firstFail]), [['march', march], ['year', nextYear]]);
  assert.ok(expiries.every((e) => e.firstFail - e.lastPass <= MINUTE));
});

test('stops probing once every test has failed', async () => {
  const { run, calls } = suite({ soon: (t) => t < from + 3 * DAY });
  await findExpiries({ run, from, until, precision: DAY });
  assert.equal(Math.max(...calls), from + 7 * DAY);
});

test('ignores a failure that does not repeat', async () => {
  let calls = 0;
  const { run } = suite({ flaky: () => ++calls !== 3 });
  assert.deepEqual((await findExpiries({ run, from, until, precision: DAY })).expiries, []);
});

test('leaves out tests that already fail', async () => {
  const { run } = suite({ broken: () => false, fine: () => true });
  const found = await findExpiries({ run, from, until, precision: DAY });
  assert.deepEqual([found.passing, found.alreadyFailing[0].name, found.expiries], [1, 'broken', []]);
});

test('reports a test that recovers', async () => {
  const { run } = suite({ window: (t) => t < from + 20 * DAY || t > from + 40 * DAY, fine: () => true });
  const [expiry] = (await findExpiries({ run, from, until, precision: DAY })).expiries;
  assert.equal(expiry.passesAgain, from + 90 * DAY);
});

test('counts a test that vanishes from the report as failing', async () => {
  const run = async (t) => new Map(t < from + 5 * DAY ? [['gone', { status: 'passed' }]] : []);
  const [expiry] = (await findExpiries({ run, from, until, precision: DAY })).expiries;
  assert.equal(expiry.message, 'did not run on this date');
});

test('reads dates and distances', () => {
  assert.equal(parseWhen('90d', from), from + 90 * DAY);
  assert.equal(parseWhen('2030-06-01'), Date.UTC(2030, 5, 1));
  assert.throws(() => parseWhen('soon', from), RangeError);
  assert.throws(() => parseWhen('90d'), RangeError);
});

test('probes always end on the last date', () => {
  for (const days of [1, 5, 365, 4000]) {
    const probes = probeDates(from, from + days * DAY);
    assert.equal(probes.at(-1), from + days * DAY);
    assert.deepEqual(probes, [...new Set(probes)].sort((a, b) => a - b));
  }
});
