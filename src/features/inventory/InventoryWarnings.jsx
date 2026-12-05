import RecentRecords from '../../shared/components/RecentRecords.jsx';
import { expiryWarnings } from '../reports/report-data.js';
import { inventoryMetrics } from '../dashboard/dashboard-metrics.js';
import { InventoryMetrics } from '../dashboard/DashboardMetrics.jsx';
import { inventoryStockIndex, lowStockGroups } from './low-stock.js';

export default function InventoryWarnings({ batches, inventoryStock = inventoryStockIndex(batches), Table, cardStyle, renderPhoto }) {
  const low = lowStockGroups(batches, inventoryStock);
  const expiry = expiryWarnings(batches);
  const metrics = inventoryMetrics(batches, undefined, inventoryStock);
  const expiryRow = row => {
    const days = row.daysRemaining;
    return [<div className="platform-warning-tags" key={row._id}><strong className={days < 0 ? 'is-danger' : 'is-warning'}>{days < 0 ? '已过期' : days === 0 ? '今日到期' : '临期'}</strong></div>,
      row.material_name, row.spec || '无', row.batch_code, `${row.current_qty} ${row.unit || ''}`, row.expiry_date,
      row.storage_room || row.storage_location || '未登记', row.storage_detail || '未登记',
      row.purchaser_name || row.purchaser_username || '未登记', row.inbound_by_name || row.created_by_name || row.inbound_by_username || row.created_by_username || '未登记', renderPhoto(row)];
  };
  return <>
    <InventoryMetrics inventory={metrics} label="当前筛选库存" />
    <section aria-label="库存预警明细" style={cardStyle}>
      <div className="platform-warning-heading"><h2>库存预警</h2><small>同一房间的同种材料全部用完时提醒，补货入库后自动解除。</small></div>
      {low.length > 0 && <section aria-label="低库存材料">
        <h3>低库存（{low.length} 组）</h3>
        <RecentRecords rows={low} unit="组" preserveOrder>{shown => <Table mobileColumns={['材料', '存放房间', '当前库存']} columns={['材料', '存放房间', '当前库存']} rows={shown.map(group => [group.material_name || '未登记材料名', group.room || '未登记', '已用完'])} />}</RecentRecords>
      </section>}
      {expiry.length > 0 && <section aria-label="批次有效期预警">
        <h3>临期及已过期（{expiry.length} 批）</h3>
        <RecentRecords rows={expiry} unit="批" preserveOrder>{shown => <Table mobileColumns={['预警', '材料', '规格', '批次库存', '有效期', '存放房间', '具体位置简述']} columns={['预警', '材料', '规格', '批次', '批次库存', '有效期', '存放房间', '具体位置简述', '采购人', '入库人', '入库证明']} rows={shown.map(expiryRow)} />}</RecentRecords>
      </section>}
      {!low.length && !expiry.length && <p className="platform-metric-scope">当前筛选范围内暂无低库存、临期或过期提醒。</p>}
    </section>
  </>;
}
