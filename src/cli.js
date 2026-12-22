import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DAY, MINUTE, formatDay, formatMinute, parseWhen } from './dates.js';
import { UnusableCommand, createRunner } from './runner.js';
import { findExpiries } from './search.js';

const HELP = `bestbefore: find the date each of your tests will start failing

Usage
  bestbefore [options] -- <test command>

Options
  --until <when>  how far ahead to look: a date, or 90d, 6m, 5y (default 2y)
  --from <date>   start from this date instead of now
  --exact         narrow each date down to the minute instead of the day
  -h, --help      show this help
  -v, --version   show the version

Put @report in the command to get a date for every test instead of one for the
whole suite. It becomes the path of a temporary JUnit XML or Jest JSON report:
  bestbefore -- pytest --junitxml=@report
  bestbefore -- npx vitest run --reporter=junit --outputFile=@report
  bestbefore -- npx jest --json --outputFile=@report
  bestbefore -- node --test --test-reporter=junit --test-reporter-destination=@report

Exit codes
  0  nothing fails before the --until date
  1  something does
  2  the search could not run, for example because the tests already fail
`;

class UsageError extends Error {}

export function parseArguments(argv, now) {
  const rest = [...argv];
  const options = { from: now, precision: DAY };
  let until = '2y';
  while (rest[0]?.startsWith('-')) {
    const flag = rest.shift();
    if (flag === '--') break;
    const value = () => rest.shift() ?? fail(`${flag} needs a value`);
    if (flag === '--until') until = value();
    else if (flag === '--from') options.from = parseWhen(value());
    else if (flag === '--exact') options.precision = MINUTE;
    else if (flag === '-h' || flag === '--help') return { show: 'help' };
    else if (flag === '-v' || flag === '--version') return { show: 'version' };
    else fail(`unknown option ${flag}`);
  }
  options.until = parseWhen(until, options.from);
  if (options.until <= options.from) fail('--until must be later than the start date');
  if (!rest.length) fail('no test command given');
  return { ...options, command: rest };
}

function fail(message) {
  throw new UsageError(message);
}

export async function main(argv) {
  let options;
  try {
    options = parseArguments(argv, Date.now());
  } catch (error) {
    if (!(error instanceof UsageError || error instanceof RangeError)) throw error;
    console.error(`bestbefore: ${error.message}. See bestbefore --help.`);
    return 2;
  }
  if (options.show === 'help') return print(HELP.trimEnd());
  if (options.show === 'version') return print(packageVersion());

  const workDir = mkdtempSync(join(tmpdir(), 'bestbefore-'));
  try {
    const runCommand = createRunner(options.command, workDir);
    let runs = 0;
    const run = (time) => {
      runs += 1;
      showProgress(`run ${runs}: ${formatMinute(time)} UTC`);
      return runCommand(time);
    };
    const started = Date.now();
    const found = await findExpiries({ ...options, run });
    showProgress('');
    return report(found, options, `${runs} runs, ${Math.round((Date.now() - started) / 1000)}s`);
  } catch (error) {
    showProgress('');
    if (!(error instanceof UnusableCommand)) throw error;
    console.error(`bestbefore: ${error.message}`);
    return 2;
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

function report({ passing, alreadyFailing, expiries }, { from, until, command }, cost) {
  if (!passing) {
    console.error(
      alreadyFailing.length
        ? `bestbefore: the tests already fail on ${formatDay(from)}, so there is no date to find. Fix them first, or start earlier with --from.\n\n${alreadyFailing[0].name}\n${alreadyFailing[0].message ?? ''}`
        : 'bestbefore: the report contains no tests that passed',
    );
    return 2;
  }

  const wholeSuite = !command.some((part) => part.includes('@report'));
  const start = wholeSuite ? `The suite passes on ${formatDay(from)}` : `${count(passing)} on ${formatDay(from)}`;
  const verdict = expiries.length
    ? `${wholeSuite ? 'It fails' : `${expiries.length} of them ${expiries.length === 1 ? 'fails' : 'fail'}`} before ${formatDay(until)}.`
    : `Nothing fails on the dates tried up to ${formatDay(until)}.`;
  console.log(`${start}. ${verdict} (${cost})`);
  if (alreadyFailing.length) console.log(`Ignored ${alreadyFailing.length} already failing on that date.`);

  for (const { name, lastPass, firstFail, passesAgain, message } of expiries) {
    console.log(`\n${formatDay(firstFail)}  ${name}`);
    const again = passesAgain ? `, passes again ${formatMinute(passesAgain)}` : '';
    console.log(`            passes ${formatMinute(lastPass)}, fails ${formatMinute(firstFail)}${again} (UTC)`);
    if (message) console.log(message.replace(/^/gm, '            '));
  }
  return expiries.length ? 1 : 0;
}

const count = (tests) => `${tests} ${tests === 1 ? 'test passes' : 'tests pass'}`;

function showProgress(text) {
  if (process.stderr.isTTY) process.stderr.write(`\r\u001b[K${text}`);
}

function print(text) {
  console.log(text);
  return 0;
}

const packageVersion = () => JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
