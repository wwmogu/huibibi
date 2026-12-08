import * as cheerio from 'cheerio';
import type { ExchangeRate } from '../types.ts';
import { getBocFallbackRates } from './mockData.ts';

export const CCB_SOURCE_URL = 'https://www2.ccb.com/cn/home/indexv3.html';
const CCB_XML_URL = 'https://forex1.ccb.com/cn/home/news/jshckpj_new.xml';

/** ISO 4217 numeric code -> { code, name } */
const ISO_NUMERIC_MAP: Record<string, { code: string; name: string }> = {
  '840': { code: 'USD', name: '美元' },
  '978': { code: 'EUR', name: '欧元' },
  '344': { code: 'HKD', name: '港币' },
  '392': { code: 'JPY', name: '日元' },
  '826': { code: 'GBP', name: '英镑' },
  '036': { code: 'AUD', name: '澳大利亚元' },
  '124': { code: 'CAD', name: '加拿大元' },
  '702': { code: 'SGD', name: '新加坡元' },
  '756': { code: 'CHF', name: '瑞士法郎' },
  '410': { code: 'KRW', name: '韩国元' },
  '554': { code: 'NZD', name: '新西兰元' },
  '764': { code: 'THB', name: '泰国铢' },
  '446': { code: 'MOP', name: '澳门元' },
  '901': { code: 'TWD', name: '新台币' },
  '752': { code: 'SEK', name: '瑞典克朗' },
  '208': { code: 'DKK', name: '丹麦克朗' },
  '578': { code: 'NOK', name: '挪威克朗' },
  '608': { code: 'PHP', name: '菲律宾比索' },
  '643': { code: 'RUB', name: '卢布' },
  '458': { code: 'MYR', name: '林吉特' },
  '784': { code: 'AED', name: '阿联酋迪拉姆' },
  '682': { code: 'SAR', name: '沙特里亚尔' },
  '710': { code: 'ZAR', name: '南非兰特' },
  '949': { code: 'TRY', name: '土耳其里拉' },
  '360': { code: 'IDR', name: '印尼卢比' },
  '356': { code: 'INR', name: '印度卢比' },
  '986': { code: 'BRL', name: '巴西里亚尔' },
  '484': { code: 'MXN', name: '墨西哥比索' },
  '985': { code: 'PLN', name: '波兰兹罗提' },
  '348': { code: 'HUF', name: '匈牙利福林' },
  '203': { code: 'CZK', name: '捷克克朗' },
};

function parseScaled100(raw: string): number | null {
  const num = Number.parseFloat(raw.trim());
  if (!Number.isFinite(num) || num <= 0) return null;
  const scaled = num * 100;
  return Number(scaled.toFixed(scaled < 10 ? 4 : 2));
}

function formatCcbDateTime(dt: string, tm: string): string {
  const d = dt.trim();
  const t = tm.trim().padStart(6, '0');
  if (d.length === 8) {
    const datePart = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    const timePart =
      t.length >= 6 ? `${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4, 6)}` : '';
    return timePart ? `${datePart} ${timePart}` : datePart;
  }
  return `${d} ${t}`.trim();
}

export function parseCcbXml(xml: string): ExchangeRate[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  const results: ExchangeRate[] = [];
  const seen = new Set<string>();

  $('ReferencePriceSettlement').each((_i, el) => {
    const numCode = $(el).find('Ofrd_Ccy_CcyCd').text().trim();
    const mapped = ISO_NUMERIC_MAP[numCode];
    if (!mapped || seen.has(mapped.code)) return;

    const spotBuy = parseScaled100($(el).find('BidRateOfCcy').text());
    const cashBuy = parseScaled100($(el).find('BidRateOfCash').text());
    const spotSell = parseScaled100($(el).find('OfrRateOfCcy').text());
    const cashSell = parseScaled100($(el).find('OfrRateOfCash').text());
    const middleRate = parseScaled100($(el).find('Mdl_ExRt_Prc').text());

    if (
      spotBuy === null &&
      cashBuy === null &&
      spotSell === null &&
      cashSell === null &&
      middleRate === null
    ) {
      return;
    }

    const publishedAt = formatCcbDateTime(
      $(el).find('LstPr_Dt').text(),
      $(el).find('LstPr_Tm').text()
    );

    seen.add(mapped.code);
    results.push({
      currencyName: mapped.name,
      currencyCode: mapped.code,
      unit: 100,
      spotBuy,
      cashBuy,
      spotSell,
      cashSell,
      middleRate,
      publishedAt,
    });
  });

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

export async function fetchCcbRates(): Promise<{
  rates: ExchangeRate[];
  source: 'live' | 'fallback';
  warning?: string;
}> {
  try {
    const res = await fetch(CCB_XML_URL, {
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const xml = await res.text();
    const rates = parseCcbXml(xml);
    if (rates.length === 0) {
      throw new Error('Parsed 0 currencies from CCB XML');
    }
    return { rates, source: 'live' };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return {
      rates: getBocFallbackRates(),
      source: 'fallback',
      warning: `暂时无法直连建设银行牌价源（${reason}），已切换为本地演示数据。`,
    };
  }
}
