import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../bin/bestbefore.js', import.meta.url));
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const PYTHON = process.platform === 'win32' ? 'python' : 'python3';

function bestbefore(...args) {
  // The test runner marks its children, which would change how a nested node --test reports.
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd: FIXTURES, env });
    const text = { stdout: '', stderr: '' };
    for (const name of ['stdout', 'stderr']) child[name].on('data', (chunk) => (text[name] += chunk));
    child.on('error', reject).on('close', (status) => resolve({ status, ...text }));
  });
}

describe('command line', { concurrency: 4 }, () => {
  test('dates every Node test on its own', async () => {
    const { status, stdout, stderr } = await bestbefore(
      '--from', '2030-01-10', '--until', '2032-01-01', '--exact', '--',
      'node', '--test', '--test-reporter=junit', '--test-reporter-destination=@report', 'node.fixture.mjs',
    );
    assert.equal(status, 1, stderr);
    assert.match(stdout, /^3 tests pass on 2030-01-10\. 2 of them fail before 2032-01-01\./);
    assert.match(stdout, /2030-03-01 {2}billing > accepts a coupon[^\n]*\n +passes 2030-03-01 11:59, fails 2030-03-01 12:00 \(UTC\)\n +coupon expired/);
    assert.match(stdout, /2031-01-01 {2}billing > labels the current year/);
  });

  test('dates the whole suite when there is no report', async () => {
    const { status, stdout } = await bestbefore('--from', '2030-01-10', '--', 'node', '--test', 'node.fixture.mjs');
    assert.equal(status, 1);
    assert.match(stdout, /^The suite passes on 2030-01-10\. It fails before/);
    assert.match(stdout, /\n2030-03-0[12] /);
  });

  test('shifts the clock in vm contexts, workers and Temporal', async () => {
    const { status, stdout, stderr } = await bestbefore('--from', '2034-06-01', '--until', '90d', '--', 'node', 'clocks.cjs', '2034');
    assert.equal(status, 0, stdout + stderr);
  });

  test('dates Python tests', { skip: spawnSync(PYTHON, ['-m', 'pytest', '--version']).status !== 0 && 'pytest is not installed' }, async () => {
    const { status, stdout, stderr } = await bestbefore(
      '--from', '2030-02-25', '--until', '2030-03-10', '--',
      PYTHON, '-m', 'pytest', '-q', '-p', 'no:cacheprovider', '--junitxml=@report', 'test_fixture.py',
    );
    assert.equal(status, 1, stdout + stderr);
    assert.match(stdout, /^3 tests pass on 2030-02-25\. 1 of them fails/);
    assert.match(stdout, /\n2030-03-0[12]  test_fixture > test_token_is_still_valid/);
  });

  test('refuses to vouch for a command it cannot shift', async () => {
    const { status, stderr } = await bestbefore('--', 'git', '--version');
    assert.equal(status, 2);
    assert.match(stderr, /no Node or Python process saw the shifted clock/);
  });

  test('says so when the suite already fails', async () => {
    const { status, stderr } = await bestbefore('--from', '2031-02-01', '--', 'node', '--test', '--test-reporter=spec', 'node.fixture.mjs');
    assert.equal(status, 2);
    assert.match(stderr, /already fail on[^]*2031 !== 2030/);
  });

  test('explains bad usage', async () => {
    assert.match((await bestbefore('--until', 'soon', '--', 'x')).stderr, /cannot read "soon" as a date/);
    assert.match((await bestbefore('--nope')).stderr, /unknown option --nope/);
    assert.match((await bestbefore()).stderr, /no test command given/);
    assert.equal((await bestbefore('--help')).status, 0);
  });
});
