import { formatPublicNumber, publicNumberSearchText } from '../../shared/lib/public-number.js';
import { materialModelTerms } from '../inventory/material-model-search.js';

const numberKey = raw => formatPublicNumber(String(raw ?? '').normalize('NFKC').trim().toUpperCase());

export function stockBatchLocation(batch) {
  const room = String(batch.storage_room ?? '').trim();
  const detail = String(batch.storage_detail ?? '').trim();
  if (room && detail) return `${room} · ${detail}`;

  // Older batches may store all or part of the location in one field.
  const saved = String(batch.storage_location ?? '').trim();
  const part = room || detail;
  if (!saved || part.includes(saved)) return part;
  if (saved.includes(part)) return saved;
  return [room, saved, detail].filter(Boolean).join(' · ');
}

export function stockBatchChoices(batches) {
  const options = [], searchTerms = new Map(), byNumber = new Map();
  for (const batch of batches) {
    if (batch.deleted_at) continue;
    const id = String(batch._id);
    const code = String(batch.batch_code || batch.public_id || '').trim();
    const number = formatPublicNumber(code);
    const detail = [
      batch.material_name, batch.spec && `规格 ${batch.spec}`,
      batch.purchase_purpose, `库存 ${batch.current_qty} ${batch.unit || ''}`.trim(),
    ].filter(Boolean).join(' · ');
    options.push({
      value: id, label: number || '未登记批次号',
      detail: `${detail}\n批次位置 ${stockBatchLocation(batch) || '未登记'}`,
    });
    searchTerms.set(id, [...publicNumberSearchText(code).split(' '), ...materialModelTerms(batch.material_name, [batch.spec])].filter(Boolean));
    if (code) {
      const key = numberKey(code);
      // Ambiguous legacy codes can only be selected from their individual rows.
      byNumber.set(key, byNumber.has(key) ? null : id);
    }
  }
  return { options, searchTerms, resolveInput: input => byNumber.get(numberKey(input)) };
}
