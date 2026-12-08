import * as cheerio from 'cheerio';
import type { ExchangeRate } from '../types.ts';
import { getBocFallbackRates } from './mockData.ts';

export const BOC_SOURCE_URL = 'https://www.boc.cn/sourcedb/whpj/index.html';
const BOC_PAGE_URLS = [
  'https://www.boc.cn/sourcedb/whpj/index.html',
  'https://www.boc.cn/sourcedb/whpj/index_1.html',
];

const CURRENCY_NAME_TO_CODE: Record<string, string> = {
  美元: 'USD',
  欧元: 'EUR',
  英镑: 'GBP',
  日元: 'JPY',
  港币: 'HKD',
  澳大利亚元: 'AUD',
  加拿大元: 'CAD',
  新加坡元: 'SGD',
  瑞士法郎: 'CHF',
  韩国元: 'KRW',
  新西兰元: 'NZD',
  泰国铢: 'THB',
  澳门元: 'MOP',
  新台币: 'TWD',
  瑞典克朗: 'SEK',
  丹麦克朗: 'DKK',
  挪威克朗: 'NOK',
  菲律宾比索: 'PHP',
  卢布: 'RUB',
  林吉特: 'MYR',
  印尼卢比: 'IDR',
  印度卢比: 'INR',
  巴西里亚尔: 'BRL',
  阿联酋迪拉姆: 'AED',
  沙特里亚尔: 'SAR',
  南非兰特: 'ZAR',
  土耳其里拉: 'TRY',
  匈牙利福林: 'HUF',
  捷克克朗: 'CZK',
  波兰兹罗提: 'PLN',
  墨西哥比索: 'MXN',
  蒙古图格里克: 'MNT',
  越南盾: 'VND',
  柬埔寨瑞尔: 'KHR',
  巴基斯坦卢比: 'PKR',
  以色列谢克尔: 'ILS',
  卡塔尔里亚尔: 'QAR',
  科威特第纳尔: 'KWD',
  塞尔维亚第纳尔: 'RSD',
};

function parseNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned || cleaned === '--' || cleaned === '-') {
    return null;
  }
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export function mapCurrencyCode(currencyName: string): string {
  const normalized = currencyName.trim();
  return CURRENCY_NAME_TO_CODE[normalized] ?? normalized;
}

/**
 * Parses Bank of China official foreign exchange HTML page into structured ExchangeRate items.
 * Handles both 7-column (combined publish time) and 8-column (date + time split) table layouts.
 */
export function parseBocHtml(html: string): ExchangeRate[] {
  const $ = cheerio.load(html);
  const results: ExchangeRate[] = [];
  const seen = new Set<string>();

  $('table').each((_tableIdx, table) => {
    const headerText = $(table).find('tr').first().text();
    if (!headerText.includes('货币名称') || !headerText.includes('现汇买入价')) {
      return;
    }

    $(table)
      .find('tr')
      .slice(1)
      .each((_rowIdx, row) => {
        const cells = $(row)
          .find('td')
          .map((_i, td) => $(td).text().trim())
          .get();

        if (cells.length < 7) {
          return;
        }

        const currencyName = cells[0];
        if (!currencyName || seen.has(currencyName)) {
          return;
        }

        const spotBuy = parseNumber(cells[1]);
        const cashBuy = parseNumber(cells[2]);
        const spotSell = parseNumber(cells[3]);
        const cashSell = parseNumber(cells[4]);
        const middleRate = parseNumber(cells[5]);

        // Skip empty / malformed rows that have no numeric rates at all
        if (
          spotBuy === null &&
          cashBuy === null &&
          spotSell === null &&
          cashSell === null &&
          middleRate === null
        ) {
          return;
        }

        const dateCell = cells[6] || '';
        const timeCell = cells.length >= 8 ? cells[7] || '' : '';
        const publishedAt =
          timeCell && !dateCell.includes(timeCell)
            ? `${dateCell} ${timeCell}`.trim()
            : dateCell;

        seen.add(currencyName);
        results.push({
          currencyName,
          currencyCode: mapCurrencyCode(currencyName),
          unit: 100,
          spotBuy,
          cashBuy,
          spotSell,
          cashSell,
          middleRate,
          publishedAt,
        });
      });
  });

  return results;
}

async function fetchHtml(url: string, timeoutMs = 8000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${url}`);
    }

    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchBocRates(): Promise<{
  rates: ExchangeRate[];
  source: 'live' | 'fallback';
  warning?: string;
}> {
  try {
    const pages = await Promise.allSettled(
      BOC_PAGE_URLS.map((url) => fetchHtml(url))
    );

    const combined: ExchangeRate[] = [];
    const seen = new Set<string>();

    for (const page of pages) {
      if (page.status === 'fulfilled') {
        const parsed = parseBocHtml(page.value);
        for (const item of parsed) {
          if (!seen.has(item.currencyName)) {
            seen.add(item.currencyName);
            combined.push(item);
          }
        }
      }
    }

    if (combined.length === 0) {
      throw new Error('Parsed 0 rows from BOC official pages');
    }

    // Prioritize major currencies at the top while keeping BOC order for the rest
    const priorityOrder = ['USD', 'EUR', 'HKD', 'JPY', 'GBP', 'AUD', 'CAD', 'SGD', 'CHF', 'KRW', 'NZD', 'THB'];
    combined.sort((a, b) => {
      const ia = priorityOrder.indexOf(a.currencyCode);
      const ib = priorityOrder.indexOf(b.currencyCode);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return 0;
    });

    return {
      rates: combined,
      source: 'live',
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return {
      rates: getBocFallbackRates(),
      source: 'fallback',
      warning: `暂时无法直连中国银行官网（${reason}），当前已自动切换为本地演示牌价。网络恢复后点击“立即刷新”即可获取实时数据。`,
    };
  }
}
