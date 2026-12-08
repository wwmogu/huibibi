import { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Calculator, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import type { BankCompareEntry, DisplayUnit } from '../types';
import { formatRate, getCurrencyFlag } from '../utils/format';

interface ParallelConverterViewProps {
  unit: DisplayUnit;
}

const CURRENCIES = [
  { code: 'USD', name: '美元' },
  { code: 'AUD', name: '澳元' },
  { code: 'EUR', name: '欧元' },
  { code: 'GBP', name: '英镑' },
  { code: 'HKD', name: '港币' },
  { code: 'JPY', name: '日元' },
  { code: 'CAD', name: '加元' },
  { code: 'SGD', name: '新元' },
  { code: 'CHF', name: '瑞郎' },
  { code: 'NZD', name: '纽元' },
];

const QUICK_AMOUNTS = [1000, 5000, 10000, 50000];

/**
 * Reference domestic cross-border wire fee schedules (public bank tariff tables).
 * Users can toggle standard vs mobile-app / VIP waivers.
 */
interface WireFeeRule {
  ratePct: number;
  minCny: number;
  maxCny: number;
  cableCny: number;
  promoLabel: string;
}

const BANK_WIRE_FEES: Record<string, WireFeeRule> = {
  boc: {
    ratePct: 0.001,
    minCny: 50,
    maxCny: 260,
    cableCny: 150,
    promoLabel: '中银跨境GO/手机银行常享减免',
  },
  ccb: {
    ratePct: 0.001,
    minCny: 20,
    maxCny: 300,
    cableCny: 80,
    promoLabel: '手机银行常有手续费折扣',
  },
  cmb: {
    ratePct: 0.001,
    minCny: 100,
    maxCny: 1000,
    cableCny: 150,
    promoLabel: '金葵花及以上通常免电报费',
  },
};

function calcDomesticWireFee(
  bankCode: string,
  cnyAmount: number,
  tier: 'standard' | 'waived'
): number {
  if (tier === 'waived' || cnyAmount <= 0) return 0;
  const rule = BANK_WIRE_FEES[bankCode];
  if (!rule) return 0;
  const commission = Math.min(rule.maxCny, Math.max(rule.minCny, cnyAmount * rule.ratePct));
  return Number((commission + rule.cableCny).toFixed(2));
}

/** Safe arithmetic parser supporting +, -, *, / and decimals (no eval). */
function evaluateAmountExpr(input: string): number | null {
  const cleaned = input.replace(/,/g, '').replace(/\s+/g, '');
  if (!cleaned || !/^[0-9+\-*/.]+$/.test(cleaned)) return null;

  const tokens = cleaned.match(/(\d+(?:\.\d+)?|[+\-*/])/g);
  if (!tokens || tokens.length === 0) return null;

  // Handle * and / first
  const addSub: (number | string)[] = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    if (t === '*' || t === '/') {
      const prev = addSub.pop();
      const next = Number.parseFloat(tokens[i + 1] ?? '');
      if (typeof prev !== 'number' || !Number.isFinite(next)) return null;
      if (t === '/' && next === 0) return null;
      addSub.push(t === '*' ? prev * next : prev / next);
      i += 2;
    } else if (t === '+' || t === '-') {
      addSub.push(t);
      i += 1;
    } else {
      const num = Number.parseFloat(t);
      if (!Number.isFinite(num)) return null;
      addSub.push(num);
      i += 1;
    }
  }

  let total = typeof addSub[0] === 'number' ? addSub[0] : 0;
  for (let j = 1; j < addSub.length; j += 2) {
    const op = addSub[j];
    const rhs = addSub[j + 1];
    if (typeof rhs !== 'number') return null;
    total = op === '+' ? total + rhs : total - rhs;
  }

  return Number.isFinite(total) && total >= 0 ? total : null;
}

export function ParallelConverterView({ unit }: ParallelConverterViewProps) {
  const [mode, setMode] = useState<'buyFx' | 'sellFx'>('buyFx');
  const [inputSide, setInputSide] = useState<'cny' | 'fx'>('fx');
  const [currency, setCurrency] = useState('USD');
  const [expr, setExpr] = useState('10000');
  const [includeWireFee, setIncludeWireFee] = useState(false);
  const [feeTier, setFeeTier] = useState<'standard' | 'waived'>('standard');
  const [entries, setEntries] = useState<BankCompareEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async (code: string, force = false) => {
    setLoading(true);
    try {
      const res = await api.compareCurrency(code, force);
      setEntries(res.entries);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(currency, false);
  }, [currency]);

  const parsedAmount = useMemo(() => evaluateAmountExpr(expr), [expr]);

  const rows = useMemo(() => {
    const computed = entries
      .map((entry) => {
        const ratePer100 =
          mode === 'buyFx' ? entry.rate.spotSell : entry.rate.spotBuy;
        if (!ratePer100 || parsedAmount === null) {
          return {
            entry,
            ratePer100,
            baseOutput: null as number | null,
            wireFeeCny: 0,
            output: null as number | null,
          };
        }
        const baseOutput =
          inputSide === 'fx'
            ? (parsedAmount * ratePer100) / 100
            : (parsedAmount / ratePer100) * 100;

        const wireFeeCny =
          includeWireFee && mode === 'buyFx' && inputSide === 'fx'
            ? calcDomesticWireFee(entry.bank.code, baseOutput, feeTier)
            : 0;
        const output = baseOutput + wireFeeCny;

        return { entry, ratePer100, baseOutput, wireFeeCny, output };
      })
      .filter((r) => r.ratePer100 !== null);

    computed.sort((a, b) => {
      if (includeWireFee && mode === 'buyFx' && inputSide === 'fx') {
        return (a.output ?? Infinity) - (b.output ?? Infinity);
      }
      if (mode === 'buyFx') {
        return (a.ratePer100 ?? Infinity) - (b.ratePer100 ?? Infinity);
      }
      return (b.ratePer100 ?? -Infinity) - (a.ratePer100 ?? -Infinity);
    });

    return computed;
  }, [entries, mode, inputSide, parsedAmount, includeWireFee, feeTier]);

  const bestOutput = rows[0]?.output ?? null;
  const currencyMeta = CURRENCIES.find((c) => c.code === currency);

  return (
    <section className="card" aria-label="多银行并行换算器">
      <div className="card-header">
        <div>
          <h2 className="card-title">
            <Calculator size={17} color="#a71e32" />
            多银行并行换算器
          </h2>
          <div className="card-subtitle" style={{ marginTop: 3 }}>
            一次输入金额（支持加减乘除算式如 <code>3500+1200</code>），同屏对比多家银行真实到手/所需金额与差价
          </div>
        </div>

        <div className="table-toolbar">
          <div className="segmented">
            <button
              type="button"
              className={mode === 'buyFx' ? 'active' : ''}
              onClick={() => setMode('buyFx')}
            >
              我要购汇 (买外币)
            </button>
            <button
              type="button"
              className={mode === 'sellFx' ? 'active' : ''}
              onClick={() => setMode('sellFx')}
            >
              我要结汇 (换人民币)
            </button>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void load(currency, true)}
            disabled={loading}
          >
            <RefreshCw size={13} className={loading ? 'spin' : ''} />
            刷新牌价
          </button>
        </div>
      </div>

      <div className="currency-pill-strip">
        {CURRENCIES.map((c) => (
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

      <div className="parallel-input-panel">
        <div className="parallel-input-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 22 }}>
              {inputSide === 'fx' ? getCurrencyFlag(currency) : '🇨🇳'}
            </span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                {inputSide === 'fx'
                  ? `输入${currencyMeta?.name ?? currency}金额 (${currency})`
                  : '输入人民币金额 (CNY)'}
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>
                {mode === 'buyFx'
                  ? inputSide === 'fx'
                    ? '计算各银行购汇所需人民币（越少越省）'
                    : '计算各银行可购得外币金额（越多越省）'
                  : inputSide === 'fx'
                    ? '计算各银行结汇可得人民币（越多越赚）'
                    : '计算各银行换取该人民币所需外币（越少越赚）'}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setInputSide((s) => (s === 'fx' ? 'cny' : 'fx'))}
          >
            <ArrowRightLeft size={13} />
            切换为按{inputSide === 'fx' ? '人民币' : currency}输入
          </button>
        </div>

        <div className="parallel-input-row">
          <input
            type="text"
            className="parallel-amount-input tabular"
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
            placeholder="输入金额或算式，如 10000 或 3500+1500"
            aria-label="换算金额"
          />
          {parsedAmount !== null && expr.match(/[+\-*/]/) && (
            <span className="parallel-eval-badge tabular">
              = {parsedAmount.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}
            </span>
          )}
        </div>

        <div className="quick-chips" style={{ marginTop: 10, justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {QUICK_AMOUNTS.map((amt) => (
              <button
                key={amt}
                type="button"
                className="parallel-quick-btn tabular"
                onClick={() => setExpr(String(amt))}
              >
                {amt.toLocaleString('zh-CN')}
              </button>
            ))}
          </div>

          {mode === 'buyFx' && inputSide === 'fx' && (
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                color: '#cbd5e1',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={includeWireFee}
                onChange={(e) => setIncludeWireFee(e.target.checked)}
              />
              计入境内电汇参考费（手续费+电报费）
              {includeWireFee && (
                <select
                  value={feeTier}
                  onChange={(e) => setFeeTier(e.target.value as 'standard' | 'waived')}
                  style={{
                    background: 'rgba(255,255,255,0.14)',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.25)',
                    borderRadius: 6,
                    padding: '2px 6px',
                    fontSize: 11,
                  }}
                >
                  <option value="standard" style={{ color: '#0f172a' }}>标准牌价费率</option>
                  <option value="waived" style={{ color: '#0f172a' }}>已享全免优惠(跨境GO/VIP)</option>
                </select>
              )}
            </label>
          )}
        </div>
      </div>

      <div className="parallel-cards-grid">
        {rows.length === 0 ? (
          <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
            {loading ? '正在获取各大银行实时牌价…' : '请输入有效金额以对比各银行结果'}
          </div>
        ) : (
          rows.map(({ entry, ratePer100, wireFeeCny, output }, idx) => {
            const diff =
              output !== null && bestOutput !== null
                ? Math.abs(output - bestOutput)
                : 0;
            const outputUnit = inputSide === 'fx' ? 'CNY' : currency;

            return (
              <article
                key={entry.bank.code}
                className={`parallel-bank-card ${idx === 0 ? 'best' : ''}`}
              >
                <div className="rule-top">
                  <div className="rule-title">
                    <span className={`rank-badge ${idx === 0 ? 'best' : ''}`}>
                      #{idx + 1}
                    </span>
                    <span
                      className="bank-dot"
                      style={{ backgroundColor: entry.bank.color }}
                    />
                    <span style={{ fontSize: 15 }}>{entry.bank.name}</span>
                  </div>
                  {idx === 0 ? (
                    <span className="best-chip">
                      {mode === 'buyFx' ? '购汇最优' : '结汇最优'}
                    </span>
                  ) : (
                    <span
                      className="tabular"
                      style={{ fontSize: 12, fontWeight: 600, color: '#dc2626' }}
                    >
                      {inputSide === 'fx'
                        ? mode === 'buyFx'
                          ? `多花 ¥${diff.toFixed(2)}`
                          : `少得 ¥${diff.toFixed(2)}`
                        : mode === 'buyFx'
                          ? `少换 ${diff.toFixed(2)} ${currency}`
                          : `多用 ${diff.toFixed(2)} ${currency}`}
                    </span>
                  )}
                </div>

                <div className="parallel-result-num tabular">
                  {output !== null ? (
                    outputUnit === 'CNY' ? (
                      `¥ ${output.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    ) : (
                      `${output.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`
                    )
                  ) : (
                    '--'
                  )}
                </div>

                <div className="rule-meta tabular" style={{ marginTop: 8 }}>
                  <span>
                    {mode === 'buyFx' ? '现汇卖出价' : '现汇买入价'}：
                    <strong>{formatRate(ratePer100, unit)}</strong>（每{unit}外币）
                  </span>
                  <span>
                    {includeWireFee && mode === 'buyFx' && inputSide === 'fx'
                      ? wireFeeCny > 0
                        ? `含电汇费 ¥${wireFeeCny.toFixed(0)}`
                        : '电汇费已减免'
                      : entry.rate.publishedAt
                        ? entry.rate.publishedAt.split(' ')[1] ?? entry.rate.publishedAt
                        : '--'}
                  </span>
                </div>
                {includeWireFee && BANK_WIRE_FEES[entry.bank.code] && (
                  <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                    {BANK_WIRE_FEES[entry.bank.code].promoLabel}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {includeWireFee && mode === 'buyFx' && inputSide === 'fx' && (
        <div className="table-footer">
          <span>
            注：境内电汇费依据各行公开标准费率估算（中行 0.1% ¥50~260 + 电报费 ¥150；建行 0.1% ¥20~300 + 电报费 ¥80；招行 0.1% ¥100~1000 + 电报费 ¥150）。境外中转行扣费因收款行路线而异（通常 $15–$35），未计入此处。
          </span>
        </div>
      )}
    </section>
  );
}
