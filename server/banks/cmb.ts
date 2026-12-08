import type { ExchangeRate } from '../types.ts';
import { mapCurrencyCode } from './boc.ts';
import { getBocFallbackRates } from './mockData.ts';

export const CMB_SOURCE_URL = 'https://fx.cmbchina.com/hq/';
const CMB_API_URL = 'https://fx.cmbchina.com/api/v1/fx/rate';

interface CmbRateItem {
  ccyNbr?: string;
  ccyNbrEng?: string;
  rtbBid?: string;
  rthOfr?: string;
  rtcOfr?: string;
  rthBid?: string;
  rtcBid?: string;
  ratTim?: string;
  ratDat?: string;
}

interface CmbApiResponse {
  returnCode?: string;
  body?: CmbRateItem[];
}

function parseNumber(raw?: string): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned || cleaned === '--' || cleaned === '-') return null;
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function extractCmbCode(item: CmbRateItem): string {
  const eng = item.ccyNbrEng?.trim() ?? '';
  const match = eng.match(/\b([A-Z]{3})\b/);
  if (match) return match[1];
  return mapCurrencyCode(item.ccyNbr ?? '');
}

function formatCmbDateTime(dat?: string, tim?: string): string {
  const d = (dat ?? '')
    .replace('年', '-')
    .replace('月', '-')
    .replace('日', '')
    .trim();
  const t = (tim ?? '').trim();
  return `${d} ${t}`.trim();
}

export function parseCmbJson(payload: CmbApiResponse): ExchangeRate[] {
  const rows = Array.isArray(payload.body) ? payload.body : [];
  const results: ExchangeRate[] = [];
  const seen = new Set<string>();

  for (const item of rows) {
    const currencyName = (item.ccyNbr ?? '').trim();
    if (!currencyName) continue;
    const currencyCode = extractCmbCode(item);
    if (seen.has(currencyCode)) continue;

    const spotBuy = parseNumber(item.rthBid);
    const cashBuy = parseNumber(item.rtcBid);
    const spotSell = parseNumber(item.rthOfr);
    const cashSell = parseNumber(item.rtcOfr);
    const middleRate = parseNumber(item.rtbBid);

    if (
      spotBuy === null &&
      cashBuy === null &&
      spotSell === null &&
      cashSell === null &&
      middleRate === null
    ) {
      continue;
    }

    seen.add(currencyCode);
    results.push({
      currencyName,
      currencyCode,
      unit: 100,
      spotBuy,
      cashBuy,
      spotSell,
      cashSell,
      middleRate,
      publishedAt: formatCmbDateTime(item.ratDat, item.ratTim),
    });
  }

  const priorityOrder = ['USD', 'EUR', 'HKD', 'JPY', 'GBP', 'AUD', 'CAD', 'SGD', 'CHF', 'KRW', 'NZD', 'THB'];
  results.sort((a, b) => {
    const ia = priorityOrder.indexOf(a.currencyCode);
    const ib = priorityOrder.indexOf(b.currencyCode);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return 0;
  });

  return results;
}

export async function fetchCmbRates(): Promise<{
  rates: ExchangeRate[];
  source: 'live' | 'fallback';
  warning?: string;
}> {
  try {
    const res = await fetch(CMB_API_URL, {
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Referer: CMB_SOURCE_URL,
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = (await res.json()) as CmbApiResponse;
    const rates = parseCmbJson(json);
    if (rates.length === 0) {
      throw new Error('Parsed 0 currencies from CMB API');
    }
    return { rates, source: 'live' };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return {
      rates: getBocFallbackRates(),
      source: 'fallback',
      warning: `暂时无法直连招商银行牌价源（${reason}），已切换为本地演示数据。`,
    };
  }
}
