'use strict';

// Loaded into every Node process of the test command through NODE_OPTIONS.
const fs = require('node:fs');
const vm = require('node:vm');

const offset = Number(process.env.BESTBEFORE_OFFSET_MS);

// Must stay self-contained: its source is also evaluated inside vm contexts.
function shiftClock(scope, offset) {
  const RealDate = scope.Date;
  const realNow = RealDate.now;
  const now = () => realNow() + offset;

  const ShiftedDate = new Proxy(RealDate, {
    construct: (target, args, newTarget) =>
      Reflect.construct(target, args.length ? args : [now()], newTarget),
    apply: () => new RealDate(now()).toString(),
  });
  RealDate.now = now;
  RealDate.prototype.constructor = ShiftedDate;
  scope.Date = ShiftedDate;

  if (scope.Temporal) {
    const { Now } = scope.Temporal;
    const realInstant = Now.instant;
    const zoned = (zone = Now.timeZoneId()) => Now.instant().toZonedDateTimeISO(zone);
    Now.instant = () => realInstant().add({ milliseconds: offset });
    Now.zonedDateTimeISO = zoned;
    Now.plainDateTimeISO = (zone) => zoned(zone).toPlainDateTime();
    Now.plainDateISO = (zone) => zoned(zone).toPlainDate();
    Now.plainTimeISO = (zone) => zoned(zone).toPlainTime();
  }
}

if (Number.isFinite(offset)) {
  shiftClock(globalThis, offset);

  // Jest and jsdom run tests in a vm context, which has its own untouched Date.
  const { createContext } = vm;
  vm.createContext = (...args) => {
    const context = createContext(...args);
    vm.runInContext(`(${shiftClock})(globalThis, ${offset})`, context);
    return context;
  };
  require('node:module').syncBuiltinESMExports();

  fs.appendFileSync(process.env.BESTBEFORE_SEEN, `node ${process.argv[1] ?? ''}\n`);
}
