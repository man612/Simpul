export class RecordSyncError extends Error {
  constructor(statusCode, code, detail = {}) {
    super(code);
    this.name = 'RecordSyncError';
    this.statusCode = statusCode;
    this.detail = { error: code, ...detail };
  }
}
