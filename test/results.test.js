import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseReport } from '../src/results.js';

test('reads JUnit XML', () => {
  const results = parseReport(`<?xml version="1.0"?>
    <testsuites><testsuite name="cart">
      <testcase name="a &gt; b" classname="test"/>
      <testcase name="old" classname="test"><failure message="&#10;expected 1&#10;got 2"><![CDATA[<testcase name="no">]]></failure></testcase>
      <testcase name="later" classname="shop.Cart"><skipped/></testcase>
    </testsuite></testsuites>`);
  assert.deepEqual([...results], [
    ['cart > a > b', { status: 'passed', message: undefined }],
    ['cart > old', { status: 'failed', message: 'expected 1' }],
    ['shop.Cart > later', { status: 'skipped', message: undefined }],
  ]);
});

test('reads Jest JSON and merges tests that share a name', () => {
  const assertion = (status, failureMessages = []) => ({ ancestorTitles: ['cart'], title: 'total', status, failureMessages });
  const results = parseReport(
    JSON.stringify({ testResults: [{ assertionResults: [assertion('failed', ['\u001b[31mboom\u001b[0m\nat x']), assertion('passed')] }] }),
  );
  assert.deepEqual([...results], [['cart > total', { status: 'failed', message: 'boom' }]]);
});
