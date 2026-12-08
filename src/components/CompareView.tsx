import { useEffect, useMemo, useState } from 'react';
import { Award, BellPlus, LineChart, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import type { BankCode, BankCompareEntry, DisplayUnit } from '../types';
import { formatRate, getCurrencyFlag } from '../utils/format';

interface CompareViewProps {
  unit: DisplayUnit;
  onOpenDetail: (bankCode: BankCode, currencyCode: string) => void;
  onQuickAlert: (bankCode: BankCode, currencyCode: string, currencyName: string) => void;
}

const COMPARE_CURRENCIES = [
  { code: 'USD', name: '美元' },
  { code: 'EUR', name: '欧元' },
  { code: 'HKD', name: '港币' },
  { code: 'JPY', name: '日元' },
  { code: 'GBP', name: '英镑' },
  { code: 'AUD', name: '澳元' },
  { code: 'CAD', name: '加元' },
  { code: 'SGD', name: '新元' },
  { code: 'CHF', name: '瑞郎' },
  { code: 'NZD', name: '纽元' },
];

export function CompareView({ unit, onOpenDetail, onQuickAlert }: CompareViewProps) {
  const [currency, setCurrency] = useState('USD');
  const [mode, setMode] = useState<'buyFx' | 'sellFx'>('buyFx');
  const [entries, setEntries] = useState<BankCompareEntry[]>([]);
  const [currencyName, setCurrencyName] = useState('美元');
  const [loading, setLoading] = useState(false);

  const load = async (code: string, force = false) => {
    setLoading(true);
    try {
      const res = await api.compareCurrency(code, force);
      setEntries(res.entries);
      setCurrencyName(res.currencyName);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(currency, false);
  }, [currency]);

  const ranked = useMemo(() => {
    const valid = entries.filter((e) =>
      mode === 'buyFx' ? e.rate.spotSell !== null : e.rate.spotBuy !== null
    );
    return [...valid].sort((a, b) => {
      if (mode === 'buyFx') {
        return (a.rate.spotSell ?? Infinity) - (b.rate.spotSell ?? Infinity);
      }
      return (b.rate.spotBuy ?? -Infinity) - (a.rate.spotBuy ?? -Infinity);
    });
  }, [entries, mode]);

  const bestVal =
    ranked.length > 0
      ? mode === 'buyFx'
        ? ranked[0].rate.spotSell
        : ranked[0].rate.spotBuy
      : null;
  const worstVal =
    ranked.length > 1
      ? mode === 'buyFx'
        ? ranked[ranked.length - 1].rate.spotSell
        : ranked[ranked.length - 1].rate.spotBuy
      : null;
  const maxSavingsPer10k =
    bestVal !== null && worstVal !== null
      ? Math.abs(worstVal - bestVal) * 100
      : null;

  return (
    <section className="card" aria-label="多银行实时比价">
      <div className="card-header">
        <div>
          <h2 className="card-title">
            <Award size={17} color="#a71e32" />
            多银行一键比价 · {getCurrencyFlag(currency)} {currencyName} ({currency})
          </h2>
          <div className="card-subtitle" style={{ marginTop: 3 }}>
            {mode === 'buyFx'
              ? '按「现汇卖出价」由低到高排序 — 购汇越低越省钱'
              : '按「现汇买入价」由高到低排序 — 结汇越高越划算'}
          </div>
        </div>

        <div className="table-toolbar">
          <div className="segmented">
            <button
              type="button"
              className={mode === 'buyFx' ? 'active' : ''}
              onClick={() => setMode('buyFx')}
            >
              购汇最省 (买外币)
            </button>
            <button
              type="button"
              className={mode === 'sellFx' ? 'active' : ''}
              onClick={() => setMode('sellFx')}
            >
              结汇最赚 (换人民币)
            </button>
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void load(currency, true)}
            disabled={loading}
          >
            <RefreshCw size={13} className={loading ? 'spin' : ''} />
            刷新比价
          </button>
        </div>
      </div>

      <div className="currency-pill-strip">
        {COMPARE_CURRENCIES.map((c) => (
          <button
            key={c.code}
            type="button"
            className={`currency-pill ${currency === c.code ? 'active' : ''}`}
            onClick={() => setCurrency(c.code)}
          >
            <span>{getCurrencyFlag(c.code)}</span>
            <span>{c.name}</span>
            <span style={{ opacity: 0.7, fontSize: 11 }}>{c.code}</span>
          </button>
        ))}
      </div>

      {maxSavingsPer10k !== null && maxSavingsPer10k > 0.01 && ranked.length > 1 && (
        <div className="compare-callout">
          <span>
            当前 <strong>{ranked[0].bank.name}</strong> {mode === 'buyFx' ? '购汇最省' : '结汇最划算'}：每兑换{' '}
            <strong className="tabular">10,000 {currency}</strong> 比{' '}
            <strong>{ranked[ranked.length - 1].bank.name}</strong>{' '}
            {mode === 'buyFx' ? '立省' : '多得'}{' '}
            <strong className="tabular" style={{ color: '#059669' }}>
              ¥ {maxSavingsPer10k.toFixed(2)}
            </strong>
          </span>
        </div>
      )}

      <div className="table-wrap">
        <table className="rate-table">
          <thead>
            <tr>
              <th>排名 / 银行</th>
              <th>汇卖(购汇)</th>
              <th>汇买(结汇)</th>
              <th>买卖点差</th>
              <th>钞买 / 钞卖</th>
              <th>每1万差价</th>
              <th>时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {ranked.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: 36, color: '#64748b' }}>
                  {loading ? '正在并发获取各大银行实时牌价…' : '暂无该币种的比价数据'}
                </td>
              </tr>
            ) : (
              ranked.map((entry, idx) => {
                const curVal =
                  mode === 'buyFx' ? entry.rate.spotSell : entry.rate.spotBuy;
                const diffPer10k =
                  curVal !== null && bestVal !== null
                    ? Math.abs(curVal - bestVal) * 100
                    : 0;
                const spreadPct =
                  entry.rate.spotSell !== null &&
                  entry.rate.spotBuy !== null &&
                  entry.rate.spotSell > 0
                    ? ((entry.rate.spotSell - entry.rate.spotBuy) /
                        ((entry.rate.spotSell + entry.rate.spotBuy) / 2)) *
                      100
                    : null;

                return (
                  <tr key={entry.bank.code}>
                    <td>
                      <div className="currency-cell">
                        <span className={`rank-badge ${idx === 0 ? 'best' : ''}`}>
                          #{idx + 1}
                        </span>
                        <span
                          className="bank-dot"
                          style={{ backgroundColor: entry.bank.color }}
                        />
                        <div>
                          <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                            {entry.bank.name}
                            {idx === 0 && (
                              <span className="best-chip">
                                {mode === 'buyFx' ? '购汇最优' : '结汇最优'}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: '#64748b' }}>
                            {entry.source === 'live' ? '官网实时' : '演示数据'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td
                      className="tabular rate-emphasis"
                      style={{ color: mode === 'buyFx' ? '#a71e32' : undefined }}
                    >
                      {formatRate(entry.rate.spotSell, unit)}
                    </td>
                    <td
                      className="tabular rate-emphasis"
                      style={{ color: mode === 'sellFx' ? '#059669' : undefined }}
                    >
                      {formatRate(entry.rate.spotBuy, unit)}
                    </td>
                    <td className="tabular rate-muted" title="买卖点差率 = (汇卖 - 汇买) / 中间价，越低代表银行点差越厚道">
                      {spreadPct !== null ? `${spreadPct.toFixed(2)}%` : '--'}
                    </td>
                    <td className="tabular rate-muted" style={{ fontSize: 12 }}>
                      {formatRate(entry.rate.cashBuy, unit)} / {formatRate(entry.rate.cashSell, unit)}
                    </td>
                    <td className="tabular">
                      {idx === 0 ? (
                        <span style={{ color: '#059669', fontWeight: 600 }}>基准最优</span>
                      ) : (
                        <span style={{ color: '#dc2626' }}>
                          {mode === 'buyFx' ? '+¥' : '-¥'}
                          {diffPer10k.toFixed(2)}
                        </span>
                      )}
                    </td>
                    <td
                      className="tabular rate-muted"
                      style={{ fontSize: 12 }}
                      title={entry.rate.publishedAt || undefined}
                    >
                      {entry.rate.publishedAt
                        ? entry.rate.publishedAt.split(' ')[1] ?? entry.rate.publishedAt
                        : '--'}
                    </td>
                    <td>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onOpenDetail(entry.bank.code, currency)}
                        >
                          <LineChart size={13} />
                          趋势
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-soft"
                          onClick={() =>
                            onQuickAlert(entry.bank.code, currency, entry.rate.currencyName)
                          }
                        >
                          <BellPlus size={13} />
                          报警
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="table-footer">
        <span>
          💡 <strong>钞汇差防坑</strong>：交学费/跨境电汇请直接购<strong>现汇</strong>（看现汇卖出价），切勿存现钞再去电汇；出国随身带纸币才看现钞卖出价。<strong>买卖点差</strong>越低，银行隐藏加价越少。
        </span>
      </div>
    </section>
  );
}
