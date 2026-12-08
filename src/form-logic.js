// Compatibility entry point for existing callers. Rules are independently testable in domain/records.
export { roles } from './domain/records/device-fields.js';
export { fieldGroups, fieldsFor } from './domain/records/field-groups.js';
export { refOptions, changeField } from './domain/records/relationships.js';
export { validate, warnings } from './domain/records/validation.js';
export { prepareRecord } from './domain/records/prepare.js';
export { statusOptions } from './domain/records/schema.js';
