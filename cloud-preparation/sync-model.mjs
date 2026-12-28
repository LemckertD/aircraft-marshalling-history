// Offline-only design prototype. Not loaded by the current application.
// Inputs must be validated and belong to the same signed-in account and record.
const actions = new Set(['put','delete','restore']);
export function decideMutation(pending, remote) {
  if (!pending || !actions.has(pending.action) || !Number.isSafeInteger(pending.baseRevision) ||
      pending.baseRevision < 0 || !pending.mutationId) throw new TypeError('Invalid mutation');
  if (remote && (!Number.isSafeInteger(remote.revision) || remote.revision < 1)) throw new TypeError('Invalid remote revision');
  if (!remote) return pending.baseRevision === 0 && pending.action === 'put' ? 'send' : 'conflict';
  if (remote.mutation_id === pending.mutationId) return 'acknowledge';
  if (remote.revision !== pending.baseRevision) return 'conflict';
  if ((pending.action === 'restore') !== Boolean(remote.deleted_at)) return 'conflict';
  return 'send';
}
export function firstSyncPlan(localRows, remoteRows) {
  const index = rows => {
    const result = new Map();
    for (const row of rows) {
      if (!row || typeof row.id !== 'string' || !row.id.trim() || result.has(row.id)) throw new Error('Invalid or duplicate ID');
      result.set(row.id,row);
    }
    return result;
  };
  const local=index(localRows), remote=index(remoteRows);
  const plan={localOnly:[],remoteOnly:[],review:[]};
  for (const [id,row] of local) {
    if (!remote.has(id)) plan.localOnly.push(row);
    else plan.review.push({local:row,remote:remote.get(id)});
  }
  for (const [id,row] of remote) if (!local.has(id)) plan.remoteOnly.push(row);
  return plan;
}
// Missing local rows are NEVER deletes. Only an explicit queued delete can remove a record.
