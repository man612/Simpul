// One pending frame per named job; cancellation invalidates stale callbacks
// even if a callback was already dequeued. No browser globals in the helper.
export function createFrameScheduler(request, cancel) {
  const pending = new Map();
  let closed = false;
  function stop(slot) {
    const entry = pending.get(slot);
    if (!entry) return;
    pending.delete(slot);
    cancel(entry.id);
  }
  return {
    schedule(slot, callback) {
      if (closed || pending.has(slot)) return false;
      const entry = {};
      pending.set(slot, entry);
      entry.id = request(time => {
        if (closed || pending.get(slot) !== entry) return;
        pending.delete(slot);
        callback(time);
      });
      return true;
    },
    cancel: stop,
    close() {
      if (closed) return;
      closed = true;
      for (const slot of pending.keys()) stop(slot);
    },
    get closed() { return closed; },
    get size() { return pending.size; },
  };
}
