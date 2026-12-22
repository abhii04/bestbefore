const assert = require('node:assert/strict');
const vm = require('node:vm');
const { Worker } = require('node:worker_threads');

const year = Number(process.argv[2]);
assert.equal(new Date().getUTCFullYear(), year);
assert.ok(new Date() instanceof Date && new Date().constructor === Date && Date().includes(year));
assert.equal(vm.runInContext('new Date(Date.now()).getUTCFullYear()', vm.createContext({})), year);
if (globalThis.Temporal) assert.equal(Temporal.Now.plainDateISO('UTC').year, year);

new Worker("require('node:worker_threads').parentPort.postMessage(new Date().getUTCFullYear())", { eval: true }).on(
  'message',
  (seen) => assert.equal(seen, year),
);
