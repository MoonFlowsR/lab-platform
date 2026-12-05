// Older catalogs allowed unnamed categories in the two original procurement groups.
export const legacyPurchaseCategories = ['试剂原料', '耗材'];
export const purchaseCategories = [...legacyPurchaseCategories, '设备与家具'];

export function normalizePurchaseCategory(value) {
  const category = String(value ?? '').normalize('NFKC').trim();
  return category === '原材料' ? '试剂原料' : category;
}
