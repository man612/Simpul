// Export is explicitly initiated by the user. Preserve original base and
// unsaved values, including opaque fields and embedded attachments. This is
// not a workspace backup and is never automatically imported or synchronized.
export function draftRecoveryDocument(value) {
  return JSON.stringify(
    {
      format: 'simpul-editor-recovery',
      version: 1,
      base: value.base,
      draft: value.draft,
      existing: value.existing,
      updatedAt: value.updatedAt ?? null,
    },
    null,
    2,
  );
}
