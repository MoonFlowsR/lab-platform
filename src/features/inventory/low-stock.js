import { canonicalMaterialName, materialKey } from '../../shared/lib/dropdown-normalize.js';

const clean = value => String(value ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
const indexes = new WeakMap();
const batchId = batch => batch._id ?? batch.id ?? batch.public_id ?? batch.batch_code;

function stockRoom(batch) {
  // Earlier receipts stored the room and shelf together, separated by a middle dot.
  return clean(batch.storage_room) || clean(batch.storage_location).split('·', 1)[0].trim();
}

// Use the full accessible snapshot so hiding a stocked batch with a filter cannot create an alert.
export function inventoryStockIndex(batches = []) {
  if (indexes.has(batches)) return indexes.get(batches);
  const byKey = new Map(), byId = new Map(), byBatch = new WeakMap();
  for (const batch of batches) {
    if (batch.deleted_at) continue;
    const id = batchId(batch);
    const name = materialKey(batch.material_name);
    const room = stockRoom(batch);
    // Without a room or material identity, we cannot infer that two lots share stock.
    const key = room && (name || batch.material_id)
      ? JSON.stringify([room.toLowerCase(), name ? 'name' : 'id', name || String(batch.material_id)])
      : batch;
    let group = byKey.get(key);
    if (!group) {
      group = { material_name: canonicalMaterialName(batch.material_name), room, low: true, batches: [] };
      byKey.set(key, group);
    }
    // Units need not be convertible: any positive balance is enough to clear the alert.
    if (Number(batch.current_qty) > 0) group.low = false;
    group.batches.push(batch);
    byBatch.set(batch, group);
    if (id != null) byId.set(String(id), group);
  }
  const index = { groups: [...byKey.values()], byId, byBatch };
  indexes.set(batches, index);
  return index;
}

export function stockGroupFor(index, batch) {
  if (batch.deleted_at) return undefined;
  const id = batchId(batch);
  return index.byBatch.get(batch) || (id != null ? index.byId.get(String(id)) : undefined);
}

export function lowStockGroups(batches = [], index = inventoryStockIndex(batches)) {
  return [...new Set(batches.map(batch => stockGroupFor(index, batch)).filter(group => group?.low))];
}
