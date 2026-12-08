import type { BankCode, BankInfo, ExchangeRate } from '../types.ts';
import { BOC_SOURCE_URL, fetchBocRates } from './boc.ts';
import { CCB_SOURCE_URL, fetchCcbRates } from './ccb.ts';
import { CMB_SOURCE_URL, fetchCmbRates } from './cmb.ts';

export interface BankAdapter {
  info: BankInfo;
  fetchRates: () => Promise<{
    rates: ExchangeRate[];
    source: 'live' | 'fallback';
    warning?: string;
  }>;
}

export const BANK_LIST: BankInfo[] = [
  {
    code: 'boc',
    name: '中国银行',
    shortName: '中行',
    englishName: 'Bank of China',
    status: 'active',
    sourceUrl: BOC_SOURCE_URL,
    color: '#A71E32',
    description: '外汇币种最全的国有大行，实时同步官网外汇牌价（每100外币兑人民币）。',
  },
  {
    code: 'ccb',
    name: '中国建设银行',
    shortName: '建行',
    englishName: 'CCB',
    status: 'active',
    sourceUrl: CCB_SOURCE_URL,
    color: '#0066B3',
    description: '实时同步建行对私即期结售汇牌价 XML 数据源。',
  },
  {
    code: 'cmb',
    name: '招商银行',
    shortName: '招行',
    englishName: 'CMB',
    status: 'active',
    sourceUrl: CMB_SOURCE_URL,
    color: '#D81E06',
    description: '实时同步招行一网通外汇实时牌价 JSON 接口。',
  },
  {
    code: 'icbc',
    name: '中国工商银行',
    shortName: '工行',
    englishName: 'ICBC',
    status: 'planned',
    sourceUrl: 'https://www.icbc.com.cn/column/1438058341489590354.html',
    color: '#C7000B',
    description: '工行接口需开放平台签名或动态令牌，适配器接口已预留，欢迎社区 PR。',
  },
  {
    code: 'abc',
    name: '中国农业银行',
    shortName: '农行',
    englishName: 'ABC',
    status: 'planned',
    sourceUrl: 'https://ewealth.abchina.com/ForeignExchange/ListPrice/',
    color: '#008A6C',
    description: '农行接口存在访问限制，适配器接口已预留，欢迎社区 PR。',
  },
];

const ADAPTERS: Partial<Record<BankCode, BankAdapter>> = {
  boc: {
    info: BANK_LIST[0],
    fetchRates: fetchBocRates,
  },
  ccb: {
    info: BANK_LIST[1],
    fetchRates: fetchCcbRates,
  },
  cmb: {
    info: BANK_LIST[2],
    fetchRates: fetchCmbRates,
  },
};

export const ACTIVE_BANK_CODES: BankCode[] = ['boc', 'ccb', 'cmb'];

export function getBankAdapter(code: BankCode): BankAdapter | undefined {
  return ADAPTERS[code];
}

export function getBankInfo(code: BankCode): BankInfo | undefined {
  return BANK_LIST.find((b) => b.code === code);
}
