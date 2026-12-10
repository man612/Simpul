import { useEffect, useRef, useState, useCallback } from 'react';
import { equal } from '../../sync-merge.js';
import { localDrafts } from './local-editor-drafts.js';

// One journal per editor opening, not per record ID. Independent tabs never
// overwrite each other's fresh drafts; reopening the same draft uses CAS.
export function useLocalEditorDraft({ open, base, draft, existing, recovery }) {
  const [key] = useState(() => recovery?.key || crypto.randomUUID());
  const [status, setStatus] = useState(recovery ? 'stored' : 'idle');
  const current = useRef({
    revision: recovery?.revision ?? null,
    last: recovery?.value.draft ?? base,
    closed: false,
  });
  const queue = useRef(Promise.resolve()),
    timer = useRef(null),
    alive = useRef(true);
  const latest = useRef(draft);
  latest.current = draft;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
    };
  }, []);
  const publish = useCallback((value) => {
    if (alive.current) setStatus(value);
  }, []);
  const enqueue = useCallback((fn) => {
    const job = queue.current.catch(() => {}).then(fn);
    queue.current = job;
    return job;
  }, []);
  const flush = useCallback(
    (value, checkRevision = false) => {
      clearTimeout(timer.current);
      return enqueue(async () => {
        const state = current.current;
        if (state.closed) return;
        if (equal(value, state.last)) {
          if (checkRevision && state.revision !== null) {
            const saved = await localDrafts.read(key);
            if (saved?.revision !== state.revision) {
              publish('conflict');
              throw Object.assign(Error('Draft changed in another tab'), {
                code: 'draft-conflict',
              });
            }
          }
          publish(state.revision ? 'stored' : 'idle');
          return;
        }
        publish('saving');
        try {
          state.revision = await localDrafts.write(key, state.revision, {
            base,
            draft: value,
            existing,
            updatedAt: new Date().toISOString(),
          });
          state.last = value;
          publish(equal(value, latest.current) ? 'stored' : 'pending');
        } catch (error) {
          publish(error.code === 'draft-conflict' ? 'conflict' : 'error');
          throw error;
        }
      });
    },
    [base, existing, key, enqueue, publish],
  );
  const discard = useCallback(() => {
    clearTimeout(timer.current);
    return enqueue(async () => {
      const state = current.current;
      if (state.revision !== null) await localDrafts.discard(key, state.revision);
      state.closed = true;
      publish('idle');
    });
  }, [key, enqueue, publish]);
  useEffect(() => {
    if (!open || current.current.closed || equal(draft, current.current.last)) return;
    publish('pending');
    timer.current = setTimeout(() => {
      void flush(draft).catch(() => {});
    }, 350);
    return () => clearTimeout(timer.current);
  }, [open, draft, flush, publish]);
  useEffect(() => {
    if (!open) return;
    const hide = () => {
      if (document.visibilityState === 'hidden') void flush(latest.current).catch(() => {});
    };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, [open, flush]);
  return { status, flush, discard };
}
