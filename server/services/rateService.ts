import type {
  AlertEvent,
  BankCode,
  BankCompareEntry,
  BankRatesSnapshot,
  ExchangeRate,
} from '../types.ts';
import { ACTIVE_BANK_CODES, getBankAdapter } from '../banks/registry.ts';
import { alertService } from './alertService.ts';
import { historyService } from './historyService.ts';

interface CachedBankState {
  snapshot: BankRatesSnapshot;
  fetchedAtMs: number;
  previousSpotSell: Map<string, number>;
}

const CACHE_TTL_MS = 45_000;

class RateService {
  private cache = new Map<BankCode, CachedBankState>();
  private inFlight = new Map<
    BankCode,
    Promise<{ snapshot: BankRatesSnapshot; triggeredEvents: AlertEvent[] }>
  >();
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  async getRates(
    bankCode: BankCode,
    forceRefresh = false
  ): Promise<{ snapshot: BankRatesSnapshot; triggeredEvents: AlertEvent[] }> {
    const adapter = getBankAdapter(bankCode);
    if (!adapter) {
      throw new Error(`Unsupported or planned bank: ${bankCode}`);
    }

    const existing = this.cache.get(bankCode);
    if (
      !forceRefresh &&
      existing &&
      Date.now() - existing.fetchedAtMs < CACHE_TTL_MS
    ) {
      return { snapshot: existing.snapshot, triggeredEvents: [] };
    }

    const pending = this.inFlight.get(bankCode);
    if (pending) {
      return pending;
    }

    const promise = (async () => {
      try {
        const result = await adapter.fetchRates();
        const prevState = this.cache.get(bankCode);
        const prevSpotSellMap =
          prevState?.previousSpotSell ?? new Map<string, number>();

        historyService.recordSnapshot(bankCode, result.rates);

        const enrichedRates: ExchangeRate[] = result.rates.map((rate) => {
          const key = rate.currencyCode;
          const primaryVal = rate.spotSell ?? rate.middleRate ?? rate.spotBuy;
          const prevVal = prevSpotSellMap.get(key);
          const deltaSpotSell =
            primaryVal !== null && prevVal !== undefined
              ? Number((primaryVal - prevVal).toFixed(4))
              : 0;

          if (primaryVal !== null) {
            prevSpotSellMap.set(key, primaryVal);
          }

          return {
            ...rate,
            deltaSpotSell,
            history: historyService.getSparkline(bankCode, key, 24),
          };
        });

        const snapshot: BankRatesSnapshot = {
          bank: adapter.info,
          rates: enrichedRates,
          fetchedAt: new Date().toISOString(),
          source: result.source,
          warning: result.warning,
        };

        this.cache.set(bankCode, {
          snapshot,
          fetchedAtMs: Date.now(),
          previousSpotSell: prevSpotSellMap,
        });

        const triggeredEvents = alertService.evaluateRates(bankCode, enrichedRates);
        return { snapshot, triggeredEvents };
      } finally {
        this.inFlight.delete(bankCode);
      }
    })();

    this.inFlight.set(bankCode, promise);
    return promise;
  }

  async compareCurrency(currencyCode: string, forceRefresh = false): Promise<{
    currencyCode: string;
    currencyName: string;
    entries: BankCompareEntry[];
  }> {
    const code = currencyCode.trim().toUpperCase();
    const results = await Promise.allSettled(
      ACTIVE_BANK_CODES.map((bank) => this.getRates(bank, forceRefresh))
    );

    const entries: BankCompareEntry[] = [];
    let currencyName = code;

    for (const r of results) {
      if (r.status !== 'fulfilled') continue;
      const snap = r.value.snapshot;
      const found = snap.rates.find((item) => item.currencyCode === code);
      if (found) {
        currencyName = found.currencyName;
        entries.push({
          bank: snap.bank,
          rate: found,
          source: snap.source,
          fetchedAt: snap.fetchedAt,
        });
      }
    }

    return { currencyCode: code, currencyName, entries };
  }

  startBackgroundPolling(intervalMs = 60_000) {
    if (this.pollTimer) return;
    const pollAll = () => {
      for (const bank of ACTIVE_BANK_CODES) {
        void this.getRates(bank, true).catch(() => {});
      }
    };
    pollAll();
    this.pollTimer = setInterval(pollAll, intervalMs);
  }

  stopBackgroundPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}

export const rateService = new RateService();
