const test = require('node:test');
const assert = require('node:assert/strict');

let inventoryStockIndex, stockGroupFor, lowStockGroups, buildTaskCenter, selectReportData, reportSummaryRows, materialKey;
test.before(async () => {
  ({ inventoryStockIndex, stockGroupFor, lowStockGroups } = await import('../../src/features/inventory/low-stock.js'));
  ({ buildTaskCenter } = await import('../../src/features/tasks/task-model.js'));
  ({ selectReportData } = await import('../../src/features/reports/report-data.js'));
  ({ reportSummaryRows } = await import('../../src/features/dashboard/dashboard-metrics.js'));
  ({ materialKey } = await import('../../src/shared/lib/dropdown-normalize.js'));
});

const batch = (id, overrides = {}) => ({
  _id: String(id), material_id: 'material-a', material_name: '示例材料', spec: 'Mn-200', unit: 'g',
  current_qty: 1, min_qty: 2, storage_room: '101', purchaser_username: 'student-a',
  created_by_username: 'student-a', inbound_by_username: 'teacher-a', created_at: '2026-10-20T02:00:00Z',
  ...overrides,
});
const ids = rows => rows.map(row => String(row._id)).sort();
const snapshot = rows => Object.freeze(rows.map(row => Object.freeze(row)));
const lowSummary = data => {
  const row = reportSummaryRows(data, '2026-10-28').find(([label]) => label.includes('低库存'));
  assert.ok(row, 'the report includes a low-stock summary');
  return row.slice(1);
};

test('one warning per depleted material and room across lots, specifications and units', () => {
  const a = batch('a', { current_qty: 0, unit: '桶', storage_room: ' Ａ１０１ ' });
  const b = batch('b', { current_qty: 0, unit: '瓶', spec: '500 mL', storage_room: 'A101' });
  const differentRoom = batch('c', { current_qty: 3, storage_room: 'A102', min_qty: 9 });
  const empty = snapshot([a, b, differentRoom]);
  const index = inventoryStockIndex(empty);
  assert.equal(index.groups.length, 2);
  assert.strictEqual(stockGroupFor(index, a), stockGroupFor(index, b));
  assert.deepEqual(ids(lowStockGroups(empty, index)[0].batches), ['a', 'b']);
  assert.equal(lowStockGroups(empty, index).length, 1);
  const receipt = batch('new', { current_qty: 0.000001, storage_room: 'A101', unit: 'mL', min_qty: 100 });
  const replenished = [...empty, receipt];
  assert.deepEqual(lowStockGroups([a], inventoryStockIndex(replenished)), []);
  assert.equal(lowStockGroups([...empty, { ...receipt, current_qty: 0 }]).length, 1);
  assert.equal(lowStockGroups([...empty, { ...receipt, deleted_at: '2026-12-02' }]).length, 1);
  assert.deepEqual(lowStockGroups([]), []);
});

test('canonical material names and legacy room labels identify the same stock', () => {
  const [alias, canonical] = Object.entries(require('../../src/config/dropdown-options.json').purchaseNameAliases || {})[0] || ['Sample', 'Sample'];
  const rows = [batch('old', { material_name: alias, current_qty: 0, storage_room: '', storage_location: '101 · 左柜' }),
    batch('new', { material_name: canonical, current_qty: 2 })];
  const legacy = inventoryStockIndex(rows);
  assert.equal(materialKey(legacy.groups[0].material_name), materialKey(canonical));
  assert.strictEqual(stockGroupFor(legacy, rows[0]), stockGroupFor(legacy, rows[1]));
  assert.equal(legacy.groups[0].low, false);
  const unnamed = batch('unknown-a', { material_name: '', material_id: '', current_qty: 0 });
  const index = inventoryStockIndex([unnamed, { ...unnamed, _id: 'other' }]);
  assert.equal(index.groups.length, 2);
  const noRoom = batch('unplaced', { storage_room: '', storage_location: '', current_qty: 0 });
  assert.equal(lowStockGroups([noRoom, { ...noRoom, _id: 'stocked', current_qty: 5 }]).length, 1);
});

test('selected batches only choose intersecting low groups without changing their complete inventory context', () => {
  const rows = snapshot([
    batch('low-a', { current_qty: 0 }), batch('low-b', { current_qty: 0, unit: '瓶' }),
    batch('enough-a', { material_name: '充足材料', current_qty: 0, min_qty: 5 }),
    batch('enough-b', { material_name: '充足材料', current_qty: 20, min_qty: 5 }),
  ]);
  const index = inventoryStockIndex(rows);
  assert.deepEqual(lowStockGroups([batch('outside-snapshot', { current_qty: 0 })], index), [], 'Only original accessible batch IDs can select a warning group');
  const selected = lowStockGroups([rows[0], rows[0], rows[2]], index);
  assert.equal(selected.length, 1);
  assert.strictEqual(selected[0], stockGroupFor(index, rows[0]));
  assert.equal(selected[0].low, true);
  assert.deepEqual(ids(selected[0].batches), ['low-a', 'low-b']);
  assert.strictEqual(stockGroupFor(index, { ...rows[0], associated_teacher_names: '教师甲' }), selected[0]);
  assert.deepEqual(lowStockGroups([rows[2]], index), []);
  assert.deepEqual(lowStockGroups([], index), []);
});

test('replacing an immutable inventory snapshot recomputes stock without leaving stale warnings or changing the old index', () => {
  const original = snapshot([batch('one', { current_qty: 0, min_qty: 2 }), batch('two', { current_qty: 0, min_qty: 2 })]);
  const before = inventoryStockIndex(original);
  assert.strictEqual(inventoryStockIndex(original), before);
  assert.equal(lowStockGroups(original, before).length, 1);
  const updated = snapshot(original.map(row => row._id === 'two' ? { ...row, current_qty: 5 } : { ...row }));
  const after = inventoryStockIndex(updated);
  assert.notStrictEqual(after, before);
  assert.equal(after.groups[0].low, false);
  assert.deepEqual(lowStockGroups(updated, after), []);
  assert.equal(before.groups[0].low, true);
});

test('task warnings count low groups while retaining every low-group batch and ID for navigation', () => {
  const rows = snapshot([
    batch('low-empty', { current_qty: 0, min_qty: 5 }), batch('low-second', { current_qty: 0, unit: '瓶' }),
    batch('low-other', { material_name: '另一低库存材料', current_qty: 0, min_qty: 1 }),
    batch('safe-empty', { material_name: '充足材料', current_qty: 0, min_qty: 1 }),
    batch('safe-stocked', { material_name: '充足材料', current_qty: 10, min_qty: 1 }),
    batch('deleted', { material_name: '已删除材料', current_qty: 0, min_qty: 1, deleted_at: '2026-10-21' }),
  ]);
  const center = buildTaskCenter({ account: { username: 'student-a', account_type: 'student' }, batches: rows, today: '2026-10-28' });
  const warning = center.groups.find(group => group.id === 'inventory-low');
  assert.equal(warning.count, 2);
  assert.equal(warning.unit, '组');
  assert.equal(warning.kind, 'warning');
  assert.deepEqual(ids(warning.rows), ['low-empty', 'low-other', 'low-second']);
  assert.deepEqual([...warning.ids].sort(), ['low-empty', 'low-other', 'low-second']);
  assert(warning.rows.includes(rows[1]), 'all exhausted batches are available for navigation');
  assert.equal(center.total, 0);
  assert.equal(center.byModule.materials, undefined);
});

test('report scope and low-stock search retain the full stock index instead of recalculating from filtered batches', () => {
  const rows = snapshot([
    batch('safe-visible', { material_name: '储量充足材料', current_qty: 0, min_qty: 5, remark: '仅筛选空批' }),
    batch('safe-hidden', { material_name: '储量充足材料', current_qty: 12, min_qty: 5, unit: '瓶',
      purchaser_username: 'student-b', created_by_username: 'student-b', inbound_by_username: 'teacher-b', created_at: '2026-10-18T02:00:00Z' }),
    batch('low-visible', { material_name: '库存不足材料', current_qty: 0, min_qty: 5 }),
    batch('low-hidden', { material_name: '库存不足材料', current_qty: 0, min_qty: 0, unit: '桶',
      purchaser_username: 'student-b', created_by_username: 'student-b', inbound_by_username: 'teacher-b', created_at: '2026-10-18T02:00:00Z' }),
  ]);
  const data = { batches: rows };
  for (const filters of [
    { student: 'student-a' }, { teacher: 'teacher-a' }, { startDate: '2026-10-20', endDate: '2026-10-20' },
  ]) {
    const selected = selectReportData(data, filters);
    assert.deepEqual(ids(selected.batches), ['low-visible', 'safe-visible']);
    assert.ok(selected.inventoryStock, 'selection carries its full inventory index into summary/export');
    assert.equal(stockGroupFor(selected.inventoryStock, selected.batches.find(row => row._id === 'safe-visible')).low, false);
    assert.deepEqual(lowSummary(selected), [1, '组']);
  }
  const emptyOnly = selectReportData(data, { query: '仅筛选空批' });
  assert.deepEqual(ids(emptyOnly.batches), ['safe-visible']);
  assert.deepEqual(lowSummary(emptyOnly), [0, '组']);
  const lowOnly = selectReportData(data, { query: '低库存' });
  assert.deepEqual(ids(lowOnly.batches), ['low-hidden', 'low-visible']);
  assert.deepEqual(lowSummary(lowOnly), [1, '组']);
  const scopedLow = selectReportData(data, { student: 'student-a', query: '低库存' });
  assert.deepEqual(ids(scopedLow.batches), ['low-visible']);
  assert.equal(stockGroupFor(scopedLow.inventoryStock, scopedLow.batches[0]).low, true);
  assert.deepEqual(lowSummary(scopedLow), [1, '组']);
});
