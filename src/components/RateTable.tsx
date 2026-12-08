import { useMemo, useState } from 'react';
import { ArrowUpDown, Bell, BellPlus, ExternalLink, Search, Star } from 'lucide-react';
import type { AlertRule, BankInfo, DisplayUnit, ExchangeRate } from '../types';
import { formatRate, getCurrencyFlag } from '../utils/format';

interface RateTableProps {
  bank: BankInfo;
  rates: ExchangeRate[];
  unit: DisplayUnit;
  rules: AlertRule[];
  favorites: string[];
  onToggleFavorite: (code: string) => void;
  onQuickAlert: (rate: ExchangeRate) => void;
  onSelectCurrency: (rate: ExchangeRate) => void;
}

type SortKey = 'default' | 'spotBuy' | 'cashBuy' | 'spotSell' | 'cashSell' | 'middleRate';

export function RateTable({
  bank,
  rates,
  unit,
  rules,
  favorites,
  onToggleFavorite,
  onQuickAlert,
  onSelectCurrency,
}: RateTableProps) {
  const [query, setQuery] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('default');
  const [sortDesc, setSortDesc] = useState(true);

  const activeAlertsByCurrency = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rules) {
      if (r.enabled && r.bankCode === bank.code) {
        map.set(r.currencyCode, (map.get(r.currencyCode) ?? 0) + 1);
      }
    }
    return map;
  }, [rules, bank.code]);

  const filteredRates = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rates.filter((r) => {
      if (onlyFavorites && !favorites.includes(r.currencyCode)) {
        return false;
      }
      if (!q) return true;
      return (
        r.currencyName.toLowerCase().includes(q) ||
        r.currencyCode.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortKey !== 'default') {
      sorted.sort((a, b) => {
        const va = a[sortKey] ?? -1;
        const vb = b[sortKey] ?? -1;
        return sortDesc ? vb - va : va - vb;
      });
    } else {
      // Pin favorites to top while preserving bank ordering
      sorted.sort((a, b) => {
        const fa = favorites.includes(a.currencyCode) ? 1 : 0;
        const fb = favorites.includes(b.currencyCode) ? 1 : 0;
        return fb - fa;
      });
    }
    return sorted;
  }, [rates, query, onlyFavorites, favorites, sortKey, sortDesc]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      if (sortDesc) {
        setSortDesc(false);
      } else {
        setSortKey('default');
        setSortDesc(true);
      }
    } else {
      setSortKey(key);
      setSortDesc(true);
    }
  };

  return (
    <section className="card" aria-label="银行外汇牌价列表">
      <div className="card-header">
        <div>
          <h2 className="card-title">
            {bank.name}外汇牌价
            <span className="card-subtitle">
              （每 {unit} 外币兑换人民币 · 共 {filteredRates.length} 种）
            </span>
          </h2>
        </div>

        <div className="table-toolbar">
          <div className="search-box">
            <Search size={14} />
            <input
              type="text"
              className="search-input"
              placeholder="搜索币种 (美元 / USD)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <button
            type="button"
            className={`btn btn-sm ${onlyFavorites ? 'btn-soft' : ''}`}
            onClick={() => setOnlyFavorites((v) => !v)}
          >
            <Star size={14} fill={onlyFavorites ? 'currentColor' : 'none'} />
            仅看收藏 ({favorites.length})
          </button>
        </div>
      </div>

      <div className="table-wrap">
        <table className="rate-table">
          <thead>
            <tr>
              <th>币种</th>
              <th className="sortable" onClick={() => handleSort('spotBuy')}>
                现汇买入价 <ArrowUpDown size={11} style={{ verticalAlign: 'middle' }} />
              </th>
              <th className="sortable" onClick={() => handleSort('cashBuy')}>
                现钞买入价 <ArrowUpDown size={11} style={{ verticalAlign: 'middle' }} />
              </th>
              <th className="sortable" onClick={() => handleSort('spotSell')}>
                现汇卖出价 <ArrowUpDown size={11} style={{ verticalAlign: 'middle' }} />
              </th>
              <th className="sortable" onClick={() => handleSort('cashSell')}>
                现钞卖出价 <ArrowUpDown size={11} style={{ verticalAlign: 'middle' }} />
              </th>
              <th className="sortable" onClick={() => handleSort('middleRate')}>
                折算价 <ArrowUpDown size={11} style={{ verticalAlign: 'middle' }} />
              </th>
              <th>发布时间</th>
              <th>报警</th>
            </tr>
          </thead>
          <tbody>
            {filteredRates.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '32px', color: '#64748b' }}>
                  未找到匹配的币种
                </td>
              </tr>
            ) : (
              filteredRates.map((rate) => {
                const isStarred = favorites.includes(rate.currencyCode);
                const alertCount = activeAlertsByCurrency.get(rate.currencyCode) ?? 0;

                return (
                  <tr key={rate.currencyName}>
                    <td>
                      <div className="currency-cell">
                        <button
                          type="button"
                          className={`star-btn ${isStarred ? 'starred' : ''}`}
                          onClick={() => onToggleFavorite(rate.currencyCode)}
                          title={isStarred ? '取消收藏' : '置顶收藏'}
                        >
                          <Star size={14} fill={isStarred ? 'currentColor' : 'none'} />
                        </button>
                        <span className="currency-flag">
                          {getCurrencyFlag(rate.currencyCode)}
                        </span>
                        <div
                          style={{ cursor: 'pointer' }}
                          onClick={() => onSelectCurrency(rate)}
                          title={`点击查看 ${rate.currencyName} 历史趋势与多行横评`}
                        >
                          <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span className="currency-link">{rate.currencyName}</span>
                            {alertCount > 0 && (
                              <span className="alert-count-chip" title={`已开启 ${alertCount} 条监控规则`}>
                                <Bell size={10} />
                                {alertCount}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: '#64748b' }}>
                            {rate.currencyCode}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="tabular rate-emphasis">
                      {formatRate(rate.spotBuy, unit)}
                    </td>
                    <td className="tabular rate-muted">
                      {formatRate(rate.cashBuy, unit)}
                    </td>
                    <td className="tabular rate-emphasis" style={{ color: '#a71e32' }}>
                      {formatRate(rate.spotSell, unit)}
                    </td>
                    <td className="tabular rate-muted">
                      {formatRate(rate.cashSell, unit)}
                    </td>
                    <td className="tabular rate-muted">
                      {formatRate(rate.middleRate, unit)}
                    </td>
                    <td
                      className="tabular rate-muted"
                      style={{ fontSize: 12 }}
                      title={rate.publishedAt || undefined}
                    >
                      {rate.publishedAt
                        ? rate.publishedAt.replace(/^\d{4}[-/]/, '')
                        : '--'}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-soft"
                        onClick={() => onQuickAlert(rate)}
                      >
                        <BellPlus size={13} />
                        设报警
                      </button>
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
          购汇（人民币买外币）主要看 <strong>现汇卖出价</strong>；结汇（外币换人民币）主要看{' '}
          <strong>现汇买入价</strong>。
        </span>
        <a
          href={bank.sourceUrl}
          target="_blank"
          rel="noreferrer"
          style={{
            color: '#475569',
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
          }}
        >
          数据源：{bank.name}官网
          <ExternalLink size={12} />
        </a>
      </div>
    </section>
  );
}
