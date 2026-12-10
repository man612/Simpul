// A single serialized writer per editor. Immutable draft snapshots are
// compared by identity; no attachment serialization on the keystroke path.
export function createDraftJournal({
  repository,
  key,
  base,
  existing,
  recovery,
  onStatus,
  now = () => new Date().toISOString(),
}) {
  let revision = recovery?.revision ?? null;
  let last = recovery?.value.draft ?? base;
  let latest = last;
  let closed = false;
  let queue = Promise.resolve();
  let pending = 0;
  const publish = (status) => onStatus(status);
  function enqueue(fn) {
    pending++;
    const job = queue
      .catch(() => {})
      .then(fn)
      .finally(() => {
        pending--;
      });
    queue = job;
    return job;
  }
  function observe(value) {
    latest = value;
    if (closed) return false;
    // Even a return to the last committed value needs a queued write if
    // an earlier snapshot is still committing.
    const changed = pending > 0 || value !== last;
    if (changed) publish('pending');
    return changed;
  }
  function flush(value, checkRevision = false) {
    latest = value;
    return enqueue(async () => {
      if (closed) return;
      try {
        if (value === last) {
          if (checkRevision && revision !== null) {
            const saved = await repository.read(key);
            if (saved?.revision !== revision)
              throw Object.assign(Error('Draft changed in another tab'), {
                code: 'draft-conflict',
              });
          }
        } else {
          publish('saving');
          revision = await repository.write(key, revision, {
            base,
            draft: value,
            existing,
            updatedAt: now(),
          });
          last = value;
        }
        publish(latest === last ? (revision ? 'stored' : 'idle') : 'pending');
      } catch (error) {
        publish(error.code === 'draft-conflict' ? 'conflict' : 'error');
        throw error;
      }
    });
  }
  function discard() {
    return enqueue(async () => {
      if (closed) return;
      try {
        if (revision !== null) await repository.discard(key, revision);
        closed = true;
        publish('idle');
      } catch (error) {
        publish(error.code === 'draft-conflict' ? 'conflict' : 'error');
        throw error;
      }
    });
  }
  return { observe, flush, discard };
}
