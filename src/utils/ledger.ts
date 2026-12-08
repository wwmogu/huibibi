export type LedgerAction = 'buy' | 'sell';

export interface LedgerEntry {
  id: string;
  action: LedgerAction;
  bankName: string;
  currencyCode: string;
  currencyName: string;
  /** Amount in foreign currency */
  fxAmount: number;
  /** Executed rate normalized per 100 units of foreign currency */
  ratePer100: number;
  /** CNY total = fxAmount * ratePer100 / 100 */
  cnyAmount: number;
  date: string;
  note?: string;
  createdAt: string;
}

export interface CurrencyHolding {
  currencyCode: string;
  currencyName: string;
  fxBalance: number;
  avgCostPer100: number;
  costBasisCny: number;
  realizedPnlCny: number;
  currentBidPer100: number | null;
  marketValueCny: number | null;
  unrealizedPnlCny: number | null;
  unrealizedPnlPct: number | null;
}

export const LEDGER_STORAGE_KEY = 'huibibi:ledger:v1';

export function loadLedgerEntries(): LedgerEntry[] {
  try {
    const raw = localStorage.getItem(LEDGER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LedgerEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveLedgerEntries(entries: LedgerEntry[]): void {
  try {
    localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // ignore quota errors
  }
}

/**
 * Computes weighted-average cost basis, floating P&L, and realized P&L per currency.
 * Entries are processed chronologically (oldest -> newest).
 */
export function computeHoldings(
  entries: LedgerEntry[],
  liveSpotBuyByCode: Map<string, number | null>
): CurrencyHolding[] {
  const sorted = [...entries].sort((a, b) =>
    `${a.date}T${a.createdAt}`.localeCompare(`${b.date}T${b.createdAt}`)
  );

  const map = new Map<
    string,
    {
      currencyCode: string;
      currencyName: string;
      fxBalance: number;
      costBasisCny: number;
      realizedPnlCny: number;
    }
  >();

  for (const e of sorted) {
    const code = e.currencyCode.toUpperCase();
    const cur = map.get(code) ?? {
      currencyCode: code,
      currencyName: e.currencyName,
      fxBalance: 0,
      costBasisCny: 0,
      realizedPnlCny: 0,
    };

    if (e.action === 'buy') {
      cur.fxBalance += e.fxAmount;
      cur.costBasisCny += e.cnyAmount;
    } else {
      const avgPerFx = cur.fxBalance > 0 ? cur.costBasisCny / cur.fxBalance : 0;
      const soldFx = Math.min(e.fxAmount, Math.max(0, cur.fxBalance));
      const soldCost = soldFx * avgPerFx;
      cur.realizedPnlCny += e.cnyAmount - soldCost;
      cur.fxBalance = Math.max(0, cur.fxBalance - e.fxAmount);
      cur.costBasisCny = Math.max(0, cur.costBasisCny - soldCost);
    }

    map.set(code, cur);
  }

  return Array.from(map.values()).map((h) => {
    const avgCostPer100 =
      h.fxBalance > 0 ? (h.costBasisCny / h.fxBalance) * 100 : 0;
    const currentBidPer100 = liveSpotBuyByCode.get(h.currencyCode) ?? null;
    const marketValueCny =
      currentBidPer100 !== null ? (h.fxBalance * currentBidPer100) / 100 : null;
    const unrealizedPnlCny =
      marketValueCny !== null ? marketValueCny - h.costBasisCny : null;
    const unrealizedPnlPct =
      unrealizedPnlCny !== null && h.costBasisCny > 0
        ? (unrealizedPnlCny / h.costBasisCny) * 100
        : null;

    return {
      currencyCode: h.currencyCode,
      currencyName: h.currencyName,
      fxBalance: Number(h.fxBalance.toFixed(2)),
      avgCostPer100: Number(avgCostPer100.toFixed(avgCostPer100 < 10 ? 4 : 2)),
      costBasisCny: Number(h.costBasisCny.toFixed(2)),
      realizedPnlCny: Number(h.realizedPnlCny.toFixed(2)),
      currentBidPer100,
      marketValueCny:
        marketValueCny !== null ? Number(marketValueCny.toFixed(2)) : null,
      unrealizedPnlCny:
        unrealizedPnlCny !== null ? Number(unrealizedPnlCny.toFixed(2)) : null,
      unrealizedPnlPct:
        unrealizedPnlPct !== null ? Number(unrealizedPnlPct.toFixed(2)) : null,
    };
  });
}

export const ANNUAL_PERSONAL_QUOTA_USD = 50_000;

export interface AnnualQuotaSummary {
  year: number;
  buyUsedUsd: number;
  buyRemainingUsd: number;
  buyPct: number;
  sellUsedUsd: number;
  sellRemainingUsd: number;
  sellPct: number;
}

/**
 * Estimates personal annual $50,000 convenience quota usage for a given calendar year
 * based purely on local ledger entries.
 */
export function computeAnnualQuotaUsd(
  entries: LedgerEntry[],
  usdRatePer100: number | null,
  year: number = new Date().getFullYear()
): AnnualQuotaSummary {
  const yearPrefix = `${year}-`;
  const effectiveUsdRate = usdRatePer100 && usdRatePer100 > 0 ? usdRatePer100 : 720;

  let buyUsedUsd = 0;
  let sellUsedUsd = 0;

  for (const e of entries) {
    if (!e.date.startsWith(yearPrefix)) continue;
    const usdEq =
      e.currencyCode.toUpperCase() === 'USD'
        ? e.fxAmount
        : (e.cnyAmount / effectiveUsdRate) * 100;
    if (e.action === 'buy') {
      buyUsedUsd += usdEq;
    } else {
      sellUsedUsd += usdEq;
    }
  }

  buyUsedUsd = Number(buyUsedUsd.toFixed(2));
  sellUsedUsd = Number(sellUsedUsd.toFixed(2));

  return {
    year,
    buyUsedUsd,
    buyRemainingUsd: Number(Math.max(0, ANNUAL_PERSONAL_QUOTA_USD - buyUsedUsd).toFixed(2)),
    buyPct: Math.min(100, Number(((buyUsedUsd / ANNUAL_PERSONAL_QUOTA_USD) * 100).toFixed(1))),
    sellUsedUsd,
    sellRemainingUsd: Number(Math.max(0, ANNUAL_PERSONAL_QUOTA_USD - sellUsedUsd).toFixed(2)),
    sellPct: Math.min(100, Number(((sellUsedUsd / ANNUAL_PERSONAL_QUOTA_USD) * 100).toFixed(1))),
  };
}
