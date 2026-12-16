/**
 * Makes a collection append-only at the application layer: documents can be inserted
 * but any update, replace or delete issued through Mongoose is rejected.
 */
const BLOCKED_QUERY_OPS = [
  'updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace',
  'deleteOne', 'deleteMany', 'findOneAndDelete',
];

export function makeAppendOnly(schema, label = 'Records', { allowFields = [] } = {}) {
  const deny = () => {
    const err = new Error(`${label} are append-only and cannot be modified or deleted`);
    err.statusCode = 403;
    throw err;
  };

  for (const op of BLOCKED_QUERY_OPS) {
    schema.pre(op, { document: false, query: true }, function guard() {
      // Optionally allow narrow updates to whitelisted, non-historical fields (e.g. read receipts).
      if (allowFields.length && op.startsWith('update')) {
        const update = this.getUpdate() || {};
        const keys = Object.entries(update).flatMap(([k, v]) =>
          k.startsWith('$') ? Object.keys(v || {}) : [k]);
        if (keys.length && keys.every((k) => allowFields.includes(k.split('.')[0]))) return;
      }
      deny();
    });
  }
  schema.pre('deleteOne', { document: true, query: false }, deny);
  schema.pre('save', function guardSave() {
    if (!this.isNew) deny();
  });
  schema.pre('insertMany', function allowInsert() { /* inserts are permitted */ });
}
