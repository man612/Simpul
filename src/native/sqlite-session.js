import { createSqliteRecordCore } from './sqlite-record-core.js';

// Rehearsal lifetime boundary, NOT authentication. The trusted composition
// must bind the driver before calling this factory. Never retarget a driver.
export function createSqliteSession(driver) {
  const lifetime = new AbortController();
  const active = new Set();
  let closing;
  const guard = () => lifetime.signal.throwIfAborted();
  const guardedDriver = Object.fromEntries(
    ['snapshot', 'commit', 'readDraft', 'commitDraft', 'readFile', 'writeFile'].map((method) => [
      method,
      async (...args) => {
        guard();
        const result = await driver[method](...args);
        guard();
        return result;
      },
    ]),
  );
  guardedDriver.close = () => driver.close();
  const raw = createSqliteRecordCore(guardedDriver);
  function call(method, ...args) {
    guard();
    const work = Promise.resolve().then(() => {
      guard();
      return raw[method](...args);
    });
    active.add(work);
    return work
      .then((result) => {
        guard();
        return result;
      })
      .finally(() => active.delete(work));
  }
  const session = Object.fromEntries(
    Object.keys(raw)
      .filter((key) => key !== 'close')
      .map((key) => [key, (...args) => call(key, ...args)]),
  );
  session.close = () => {
    lifetime.abort();
    // Already-started native commits may finish in their original partition.
    // Never delete data or expose results from a closed session.
    return (closing ??= Promise.allSettled([...active]).then(() => raw.close()));
  };
  return Object.freeze(session);
}
