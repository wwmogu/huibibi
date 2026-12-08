import { useEffect, useState } from 'react';
import { BellPlus, TrendingDown, TrendingUp, X } from 'lucide-react';
import { api } from '../api/client';
import type {
  BankCode,
  CurrencyHistoryResponse,
  DisplayUnit,
  HistoryPoint,
  HistoryRange,
} from '../types';
import { formatDateTime, formatRate, getCurrencyFlag } from '../utils/format';

interface CurrencyDetailDrawerProps {
  open: boolean;
  bankCode: BankCode;
  currencyCode: string;
  unit: DisplayUnit;
  onClose: () => void;
  onCreateAlert: (bankCode: BankCode, currencyCode: string, currencyName: string) => void;
}

function InteractiveTrendChart({
  points,
  unit,
}: {
  points: HistoryPoint[];
  unit: DisplayUnit;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const validPoints = points
    .map((p) => ({
      ts: p.ts,
      val: p.spotSell ?? p.middleRate ?? p.spotBuy,
    }))
    .filter((p): p is { ts: string; val: number } => p.val !== null);

  if (validPoints.length < 2) {
    return (
      <div className="chart-empty">
        已开始本地记录该币种实时走势（当前已采集 {validPoints.length} 个点，后端每分钟持续沉淀，稍后将自动绘制连续曲线）。
      </div>
    );
  }

  const width = 460;
  const height = 180;
  const padX = 12;
  const padY = 18;
  const vals = validPoints.map((p) => p.val);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;

  const coords = validPoints.map((p, i) => {
    const x = padX + (i / (validPoints.length - 1)) * (width - padX * 2);
    const y = padY + (1 - (p.val - min) / span) * (height - padY * 2);
    return { x, y, ...p };
  });

  const linePath = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPath = `${padX},${height - padY} ${linePath} ${width - padX},${height - padY}`;
  const isDown = vals[vals.length - 1] < vals[0];
  const strokeColor = isDown ? '#059669' : '#a71e32';

  const activePoint =
    hoverIdx !== null ? coords[hoverIdx] : coords[coords.length - 1];

  return (
    <div className="chart-box">
      <div className="chart-tooltip-bar">
        <span className="tabular" style={{ fontWeight: 700, fontSize: 15 }}>
          {formatRate(activePoint.val, unit)}
        </span>
        <span style={{ fontSize: 11, color: '#64748b' }}>
          {formatDateTime(activePoint.ts)}（每 {unit} 外币）
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 180, display: 'block' }}
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const idx = Math.round(
            ((relX - padX) / (width - padX * 2)) * (coords.length - 1)
          );
          setHoverIdx(Math.max(0, Math.min(coords.length - 1, idx)));
        }}
      >
        <defs>
          <linearGradient id="trendAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.22" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        <polygon points={areaPath} fill="url(#trendAreaGrad)" />
        <polyline
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={linePath}
        />

        {activePoint && (
          <>
            <line
              x1={activePoint.x}
              y1={padY}
              x2={activePoint.x}
              y2={height - padY}
              stroke="#94a3b8"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="4.5"
              fill="#fff"
              stroke={strokeColor}
              strokeWidth="2.5"
            />
          </>
        )}
      </svg>
    </div>
  );
}

export function CurrencyDetailDrawer({
  open,
  bankCode,
  currencyCode,
  unit,
  onClose,
  onCreateAlert,
}: CurrencyDetailDrawerProps) {
  const [range, setRange] = useState<HistoryRange>('7d');
  const [data, setData] = useState<CurrencyHistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    void api
      .getHistory(bankCode, currencyCode, range)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, bankCode, currencyCode, range]);

  if (!open) return null;

  const latestPoint = data?.points[data.points.length - 1];
  const latestRate = latestPoint?.spotSell ?? latestPoint?.middleRate ?? null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label="币种详情与历史走势"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 22 }}>{getCurrencyFlag(currencyCode)}</span>
              <h3 style={{ margin: 0, fontSize: 17 }}>
                {data?.currencyName ?? currencyCode} ({currencyCode})
              </h3>
              {data && (
                <span className="bank-badge">{data.bank.name}</span>
              )}
            </div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
              当前现汇卖出价（每 {unit} 外币）：
              <strong className="tabular" style={{ color: '#a71e32', fontSize: 15 }}>
                {' '}
                {formatRate(latestRate, unit)}
              </strong>
            </div>
          </div>

          <button
            type="button"
            className="icon-btn-subtle"
            onClick={onClose}
            aria-label="关闭详情"
          >
            <X size={20} />
          </button>
        </div>

        <div className="drawer-body">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div className="segmented">
              {(['24h', '7d', '30d'] as HistoryRange[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={range === r ? 'active' : ''}
                  onClick={() => setRange(r)}
                >
                  {r === '24h' ? '24小时' : r === '7d' ? '近7天' : '近30天'}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() =>
                onCreateAlert(bankCode, currencyCode, data?.currencyName ?? currencyCode)
              }
            >
              <BellPlus size={14} />
              为此币种建报警
            </button>
          </div>

          {loading && !data ? (
            <div className="chart-empty">加载走势中…</div>
          ) : (
            <InteractiveTrendChart points={data?.points ?? []} unit={unit} />
          )}

          {data && (
            <>
              <div className="stats-grid">
                <div className="stat-box">
                  <div className="stat-label">区间最高</div>
                  <div className="stat-val tabular">
                    {formatRate(data.stats.high, unit)}
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">区间最低</div>
                  <div className="stat-val tabular">
                    {formatRate(data.stats.low, unit)}
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">区间均值</div>
                  <div className="stat-val tabular">
                    {formatRate(data.stats.avg, unit)}
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">当前历史分位</div>
                  <div className="stat-val tabular" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    {data.stats.percentile !== null ? (
                      <>
                        {data.stats.percentile <= 30 ? (
                          <TrendingDown size={14} color="#059669" />
                        ) : data.stats.percentile >= 70 ? (
                          <TrendingUp size={14} color="#dc2626" />
                        ) : null}
                        {data.stats.percentile}%
                      </>
                    ) : (
                      '--'
                    )}
                  </div>
                </div>
              </div>

              <div>
                <h4 style={{ margin: '6px 0 10px', fontSize: 13, fontWeight: 700 }}>
                  各大银行实时横评（{currencyCode}）
                </h4>
                <div className="rule-list">
                  {[...data.compareEntries]
                    .sort(
                      (a, b) =>
                        (a.rate.spotSell ?? Infinity) - (b.rate.spotSell ?? Infinity)
                    )
                    .map((entry, idx) => (
                      <div key={entry.bank.code} className="rule-item">
                        <div className="rule-top">
                          <div className="rule-title">
                            <span
                              className="bank-dot"
                              style={{ backgroundColor: entry.bank.color }}
                            />
                            <span>{entry.bank.name}</span>
                            {idx === 0 && (
                              <span className="best-chip">购汇最优</span>
                            )}
                          </div>
                          <span className="tabular" style={{ fontWeight: 700, color: '#a71e32' }}>
                            汇卖 {formatRate(entry.rate.spotSell, unit)}
                          </span>
                        </div>
                        <div className="rule-meta tabular">
                          <span>汇买 {formatRate(entry.rate.spotBuy, unit)}</span>
                          <span>钞买 {formatRate(entry.rate.cashBuy, unit)}</span>
                          <span>钞卖 {formatRate(entry.rate.cashSell, unit)}</span>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
