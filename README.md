# bestbefore

Find the date each of your tests will start failing.

Tests with a hardcoded date in them pass for months and then break on a day nobody touched the code: a coupon fixture expires, a cookie goes stale, the year changes. bestbefore runs your suite as if it were later, sees what breaks, and searches for the date it breaks on.

This is its output for [tough-cookie](https://github.com/salesforce/tough-cookie) at commit `a74b218`, run on 22 December 2026:

```
$ bestbefore --until 180d --exact -- npx vitest run --reporter=junit --outputFile=@report
1056 tests pass on 2026-12-22. 2 of them fail before 2027-06-20. (24 runs, 107s)

2027-04-18  lib/__tests__/ietf.spec.ts > IETF http state tests > Set/get cookie tests > CHROMIUM0016
            passes 2027-04-18 21:06, fails 2027-04-18 21:07 (UTC)
            expected +0 to be 1 // Object.is equality

2027-04-18  lib/__tests__/ietf.spec.ts > IETF http state tests > Set/get cookie tests > CHROMIUM0017
            passes 2027-04-18 21:06, fails 2027-04-18 21:07 (UTC)
            expected +0 to be 1 // Object.is equality
```

The fixtures behind those two tests contain `expires=Sun, 18-Apr-2027 21:06:29 GMT`.

## Install

Needs Node 22 or later. It has no dependencies. It is not on npm yet, so install it from a clone and keep the folder: npm links to it.

```sh
git clone https://github.com/abhii04/bestbefore.git
npm install --global ./bestbefore
```

## Use

Put your test command after `--`:

```sh
bestbefore -- npm test
```

That gives one date for the whole suite: the first day it fails. To get a date for every test, have the test runner write a JUnit XML or Jest JSON report and put `@report` where the file name goes:

```sh
bestbefore -- pytest --junitxml=@report
bestbefore -- npx vitest run --reporter=junit --outputFile=@report
bestbefore -- npx jest --json --outputFile=@report
bestbefore -- node --test --test-reporter=junit --test-reporter-destination=@report
```

| Option | |
|---|---|
| `--until <when>` | How far ahead to look: a date, or `90d`, `6m`, `5y`. Default `2y`. |
| `--from <date>` | Start from this date instead of now. Useful for finding out when an already broken suite broke. |
| `--exact` | Narrow each date down to the minute instead of the day. |

The exit code is 0 if nothing fails, 1 if something does, and 2 if the search could not run. A weekly CI job with `--until 90d` gives you three months' notice.

## How it works

1. It runs the suite today. Tests that already fail are left out.
2. It runs the suite 1, 7, 30, 90, 180 and 365 days ahead, then doubles the distance until it reaches `--until`.
3. A test that fails for the first time is run again on the same date, so a flaky failure is not mistaken for an expiry date.
4. For each test that failed, it bisects between the last pass and the first failure. All tests share the same runs.

The system clock is never touched. Node processes get a shifted `Date` and `Temporal` through `NODE_OPTIONS`, including in worker threads and the separate contexts Jest and jsdom use. Python processes get shifted `time` and `datetime` modules through `PYTHONPATH`. Tests that set their own fake time keep it.

## Limits

- Only Node and Python see the shifted clock. If no such process starts, bestbefore stops with an error instead of reporting that all is well.
- Databases, containers, file timestamps and TLS certificate checks still use the real time. A test that compares one of those with the current time can be reported wrongly.
- It tries a handful of dates, not every date. A test that only fails on Sundays or on 29 February can slip through.
- Every date costs a full run of the suite: usually 10 to 25 runs. For a slow suite, point it at part of the tests or leave out `--exact`.
- Python support patches `datetime` inside CPython. It was tried on 3.9, 3.12 and 3.14, and does not work under `python -I` or `-E`.

[jetlag](https://github.com/OmShiv/jetlag) is a related tool that runs a suite on a fixed list of awkward dates, time zones and languages. Use it to find time zone bugs; use bestbefore to find out when a test expires.

## Licence

MIT
