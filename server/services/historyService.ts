import fs from 'node:fs';
import path from 'node:path';
import type {
  BankCode,
  ExchangeRate,
  HistoryPoint,
  HistoryRange,
  HistoryStats,
  RateField,
} from '../types.ts';

type HistoryStore = Record<string, HistoryPoint[]>;

const DATA_DIR = path.resolve(process.cwd(), 'data');
const HISTORY_PATH = path.join(DATA_DIR, 'history.json');
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MIN_INTERVAL_MS = 2 * 60 * 1000;

export const RANGE_HOURS: Record<HistoryRange, number> = {
  '24h': 24,
  '7d': 24 * 7,
  '30d': 24 * 30,
};

function makeKey(bankCode: BankCode, currencyCode: string): string {
  return `${bankCode}:${currencyCode.toUpperCase()}`;
}

export function computeStats(
  points: HistoryPoint[],
  field: 'spotSell' | 'spotBuy' | 'middleRate' = 'spotSell'
): HistoryStats {
  const vals = points
    .map((p) => p[field] ?? p.spotSell ?? p.middleRate ?? p.spotBuy)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  if (vals.length === 0) {
    return { high: null, low: null, avg: null, changePct: null, percentile: null };
  }

  const high = Math.max(...vals);
  const low = Math.min(...vals);
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const first = vals[0];
  const last = vals[vals.length - 1];
  const changePct = first > 0 ? ((last - first) / first) * 100 : 0;
  const percentile =
    high > low ? Math.round(((last - low) / (high - low)) * 100) : 50;

  return {
    high: Number(high.toFixed(high < 10 ? 4 : 2)),
    low: Number(low.toFixed(low < 10 ? 4 : 2)),
    avg: Number(avg.toFixed(avg < 10 ? 4 : 2)),
    changePct: Number(changePct.toFixed(3)),
    percentile,
  };
}

class HistoryService {
  private store: HistoryStore = {};
  private dirty = false;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.load();
  }

  private load() {
    try {
      if (fs.existsSync(HISTORY_PATH)) {
        const raw = fs.readFileSync(HISTORY_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as HistoryStore;
        if (parsed && typeof parsed === 'object') {
          this.store = parsed;
        }
      }
    } catch {
      this.store = {};
    }
  }

  private scheduleFlush() {
    this.dirty = true;
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.flushNow();
    }, 3000);
  }

  private flushNow() {
    if (!this.dirty) return;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(HISTORY_PATH, JSON.stringify(this.store), 'utf-8');
      this.dirty = false;
    } catch (err) {
      console.error('[HistoryService] Failed to save history:', err);
    }
  }

  recordSnapshot(bankCode: BankCode, rates: ExchangeRate[]) {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const cutoffMs = nowMs - MAX_AGE_MS;

    for (const rate of rates) {
      const key = makeKey(bankCode, rate.currencyCode);
      const list = this.store[key] ?? [];
      const last = list[list.length - 1];

      const valueChanged =
        !last ||
        last.spotSell !== rate.spotSell ||
        last.spotBuy !== rate.spotBuy ||
        last.middleRate !== rate.middleRate;

      const timeElapsed =
        !last || nowMs - Date.parse(last.ts) >= MIN_INTERVAL_MS;

      if (valueChanged || timeElapsed) {
        list.push({
          ts: nowIso,
          spotBuy: rate.spotBuy,
          spotSell: rate.spotSell,
          middleRate: rate.middleRate,
        });
      }

      // Prune points older than 30 days
      while (list.length > 0 && Date.parse(list[0].ts) < cutoffMs) {
        list.shift();
      }

      this.store[key] = list;
    }

    this.scheduleFlush();
  }

  getPoints(
    bankCode: BankCode,
    currencyCode: string,
    windowHours: number
  ): HistoryPoint[] {
    const key = makeKey(bankCode, currencyCode);
    const list = this.store[key] ?? [];
    const cutoffMs = Date.now() - windowHours * 60 * 60 * 1000;
    return list.filter((p) => Date.parse(p.ts) >= cutoffMs);
  }

  getSparkline(bankCode: BankCode, currencyCode: string, limit = 24): number[] {
    const key = makeKey(bankCode, currencyCode);
    const list = this.store[key] ?? [];
    return list
      .slice(-limit)
      .map((p) => p.spotSell ?? p.middleRate ?? p.spotBuy)
      .filter((v): v is number => v !== null);
  }

  /**
   * Returns min/max/previous values over a rolling window for smart extreme & volatility alerts.
   */
  getWindowBounds(
    bankCode: BankCode,
    currencyCode: string,
    rateField: RateField,
    windowHours: number
  ): { min: number | null; max: number | null; previous: number | null; count: number } {
    const points = this.getPoints(bankCode, currencyCode, windowHours);
    const fieldKey =
      rateField === 'cashBuy'
        ? 'spotBuy'
        : rateField === 'cashSell'
          ? 'spotSell'
          : rateField;

    const vals = points
      .map((p) => p[fieldKey] ?? p.spotSell ?? p.middleRate)
      .filter((v): v is number => v !== null && Number.isFinite(v));

    if (vals.length === 0) {
      return { min: null, max: null, previous: null, count: 0 };
    }

    // Exclude the very latest point if we want to test whether current value breaks prior extreme
    const prior = vals.length >= 2 ? vals.slice(0, -1) : vals;
    return {
      min: Math.min(...prior),
      max: Math.max(...prior),
      previous: vals.length >= 2 ? vals[vals.length - 2] : vals[0],
      count: vals.length,
    };
  }
}

export const historyService = new HistoryService();
