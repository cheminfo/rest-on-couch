export class CouchError extends Error {
  constructor(message, reason) {
    super(message);
    this.reason = reason || '';
  }
}
