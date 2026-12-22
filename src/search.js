import { MINUTE, probeDates } from './dates.js';

/**
 * Finds when each test that passes at `from` starts failing.
 *
 * `run(time)` resolves to a Map of test name to { status, message }, where status is
 * "passed", "failed" or "skipped". Every run says something about every test, so all
 * tests share the same runs.
 */
export async function findExpiries({ run, from, until, precision }) {
  const baseline = await run(from);
  const names = [...baseline.keys()].filter((name) => baseline.get(name).status === 'passed');
  const alreadyFailing = [...baseline].filter(([, result]) => result.status === 'failed').map(([name, { message }]) => ({ name, message }));
  const history = new Map(names.map((name) => [name, new Map([[from, { failed: false }]])]));

  async function observe(time) {
    let results = await run(time);
    const firstFailure = (name) =>
      hasFailed(results, name) && ![...history.get(name).values()].some((seen) => seen.failed);
    const unconfirmed = names.filter(firstFailure);
    const rerun = unconfirmed.length ? await run(time) : results;
    for (const name of names) {
      const source = unconfirmed.includes(name) ? rerun : results;
      history.get(name).set(time, {
        failed: hasFailed(source, name),
        message: source.get(name)?.message ?? 'did not run on this date',
      });
    }
  }

  for (const time of probeDates(from, until)) {
    if (names.every((name) => expiryOf(history.get(name)))) break;
    await observe(time);
  }

  for (;;) {
    const open = names
      .map((name) => expiryOf(history.get(name)))
      .filter((expiry) => expiry && expiry.firstFail - expiry.lastPass > precision);
    if (!open.length) break;
    const { lastPass, firstFail } = open.reduce((a, b) => (b.firstFail < a.firstFail ? b : a));
    const middle = Math.round((lastPass + firstFail) / 2 / MINUTE) * MINUTE;
    if (middle <= lastPass || middle >= firstFail) break;
    await observe(middle);
  }

  const expiries = names
    .map((name) => ({ name, ...expiryOf(history.get(name)) }))
    .filter((expiry) => expiry.firstFail !== undefined)
    .sort((a, b) => a.firstFail - b.firstFail || a.name.localeCompare(b.name));
  return { passing: names.length, alreadyFailing, expiries };
}

const hasFailed = (results, name) => (results.get(name)?.status ?? 'failed') === 'failed';

function expiryOf(observations) {
  const ordered = [...observations].sort(([a], [b]) => a - b);
  const index = ordered.findIndex(([, seen]) => seen.failed);
  if (index === -1) return undefined;
  return {
    lastPass: ordered[index - 1][0],
    firstFail: ordered[index][0],
    message: ordered[index][1].message,
    passesAgain: ordered.slice(index).find(([, seen]) => !seen.failed)?.[0],
  };
}
