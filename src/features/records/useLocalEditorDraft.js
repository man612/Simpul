import { useEffect, useRef, useState, useCallback } from 'react';
import { localDrafts } from './local-editor-drafts.js';
import { createDraftJournal } from './draft-journal.js';

export function useLocalEditorDraft({ open, base, draft, existing, recovery }) {
  const [status, setStatus] = useState(recovery ? 'stored' : 'idle');
  const timer = useRef(null),
    alive = useRef(true),
    latest = useRef(draft);
  latest.current = draft;
  const [journal] = useState(() =>
    createDraftJournal({
      repository: localDrafts,
      key: recovery?.key || crypto.randomUUID(),
      base,
      existing,
      recovery,
      onStatus: (value) => {
        if (alive.current) setStatus(value);
      },
    }),
  );
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
    };
  }, []);
  const flush = useCallback(
    (value, checkRevision = false) => {
      clearTimeout(timer.current);
      return journal.flush(value, checkRevision);
    },
    [journal],
  );
  const discard = useCallback(() => {
    clearTimeout(timer.current);
    return journal.discard();
  }, [journal]);
  useEffect(() => {
    if (!open || !journal.observe(draft)) return;
    timer.current = setTimeout(() => {
      void flush(draft).catch(() => {});
    }, 350);
    return () => clearTimeout(timer.current);
  }, [open, draft, journal, flush]);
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
