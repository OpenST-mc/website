import index from './function-index.json' with { type: 'json' };

export const archiveRevision = index.revision;

export function stableId(key) {
  if (Object.hasOwn(index.items, key)) return key;
  return Object.hasOwn(index.aliases, key) ? index.aliases[key] : null;
}

export function lookupItem(key) {
  const id = stableId(key);
  return id ? index.items[id] : null;
}
