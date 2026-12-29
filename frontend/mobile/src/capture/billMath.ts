import type { ExpenseListItem } from '../expenses/ExpensesProvider';
import { getIstDateKey } from '../expenses/history';
import { amountNumberToPaise } from '../expenses/money';

export interface BillLineItemInput {
  id: string;
  name: string;
  amountPaise: number;
  categoryId: string;
  categoryName: string;
}

export interface BillCategoryGroup {
  categoryId: string;
  categoryName: string;
  amountPaise: number;
  itemsCount: number;
}

export interface BillBreakdown {
  itemsSumPaise: number;
  effectiveTaxPaise: number;
  computedTotalPaise: number;
  billTotalPaise: number;
  diffPaise: number;
  isMatched: boolean;
  groups: BillCategoryGroup[];
}

export function computeBillBreakdown(params: {
  items: BillLineItemInput[];
  taxPaise: number;
  taxIncludedInItems: boolean;
  serviceChargePaise: number;
  discountPaise: number;
  roundOffPaise: number;
  billTotalPaise: number;
}): BillBreakdown {
  const {
    items,
    taxPaise,
    taxIncludedInItems,
    serviceChargePaise,
    discountPaise,
    roundOffPaise,
    billTotalPaise,
  } = params;

  const byCat = new Map<string, { categoryName: string; sumPaise: number; count: number }>();
  let itemsSumPaise = 0;

  for (const item of items) {
    if (item.amountPaise <= 0) continue;
    itemsSumPaise += item.amountPaise;
    const prev = byCat.get(item.categoryId);
    if (prev) {
      prev.sumPaise += item.amountPaise;
      prev.count += 1;
    } else {
      byCat.set(item.categoryId, {
        categoryName: item.categoryName,
        sumPaise: item.amountPaise,
        count: 1,
      });
    }
  }

  const effectiveTaxPaise = taxIncludedInItems ? 0 : Math.max(0, taxPaise);
  const extrasPaise =
    effectiveTaxPaise + Math.max(0, serviceChargePaise) - Math.max(0, discountPaise) + roundOffPaise;
  const computedTotalPaise = Math.max(0, itemsSumPaise + extrasPaise);
  const diffPaise = billTotalPaise - computedTotalPaise;

  // Allocate extras proportionally across categories using integer-paise largest-remainder
  const entries = Array.from(byCat.entries());
  const groups: BillCategoryGroup[] = [];

  if (entries.length > 0 && itemsSumPaise > 0) {
    let allocatedExtras = 0;
    const remainders: { idx: number; rem: number }[] = [];

    entries.forEach(([categoryId, data], idx) => {
      const exactNum = extrasPaise * data.sumPaise;
      const baseExtra = Math.trunc(exactNum / itemsSumPaise);
      const rem = Math.abs(exactNum % itemsSumPaise);
      allocatedExtras += baseExtra;
      remainders.push({ idx, rem });
      groups.push({
        categoryId,
        categoryName: data.categoryName,
        amountPaise: data.sumPaise + baseExtra,
        itemsCount: data.count,
      });
    });

    let leftover = extrasPaise - allocatedExtras;
    const step = leftover >= 0 ? 1 : -1;
    remainders.sort((a, b) => b.rem - a.rem);
    let rIdx = 0;
    while (leftover !== 0 && remainders.length > 0) {
      const target = groups[remainders[rIdx % remainders.length].idx];
      if (target.amountPaise + step > 0) {
        target.amountPaise += step;
        leftover -= step;
      }
      rIdx++;
      if (rIdx > remainders.length * 4) break;
    }
  }

  return {
    itemsSumPaise,
    effectiveTaxPaise,
    computedTotalPaise,
    billTotalPaise,
    diffPaise,
    isMatched: Math.abs(diffPaise) <= 1, // exact within 1 paisa
    groups: groups.filter((g) => g.amountPaise > 0),
  };
}

export function formatBillGroupNote(
  vendorName: string | null | undefined,
  categoryName: string,
  items: { name: string; amountPaise: number }[]
): string {
  const prefix = vendorName?.trim() ? `${vendorName.trim()} (${categoryName})` : `Bill (${categoryName})`;
  const itemParts = items
    .filter((it) => it.amountPaise > 0)
    .map((it) => {
      const amt = it.amountPaise / 100;
      const amtStr = amt % 1 === 0 ? String(amt) : amt.toFixed(2);
      return `${it.name.trim() || 'Item'} ₹${amtStr}`;
    });
  if (itemParts.length === 0) return prefix;
  const full = `${prefix}: ${itemParts.join(', ')}`;
  return full.length > 220 ? `${full.slice(0, 217)}...` : full;
}

export function buildBillFingerprint(
  occurredAtIso: string,
  billTotalPaise: number,
  vendorName: string | null
): string {
  const day = getIstDateKey(occurredAtIso);
  const v = (vendorName ?? 'bill').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${day}|${billTotalPaise}|${v}`;
}

export function findMatchingBillPayment(
  expenses: ExpenseListItem[],
  currentUserId: string | null,
  occurredAtIso: string,
  billTotalPaise: number
): ExpenseListItem | null {
  if (!currentUserId || billTotalPaise <= 0) return null;
  const targetDay = getIstDateKey(occurredAtIso);

  return (
    expenses.find(
      (e) =>
        e.user_id === currentUserId &&
        !e.deleted_at &&
        e.type === 'expense' &&
        getIstDateKey(e.occurred_at) === targetDay &&
        amountNumberToPaise(e.amount) === billTotalPaise
    ) ?? null
  );
}
