import { useMemo, useState } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import type { ExchangeRate } from '../types';
import { getCurrencyFlag } from '../utils/format';

interface ConverterCardProps {
  rates: ExchangeRate[];
}

export function ConverterCard({ rates }: ConverterCardProps) {
  const [mode, setMode] = useState<'buyFx' | 'sellFx'>('buyFx');
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [amount, setAmount] = useState('1000');

  const selectedRate = useMemo(() => {
    return (
      rates.find((r) => r.currencyCode === currencyCode) ??
      rates.find((r) => r.currencyCode === 'USD') ??
      rates[0]
    );
  }, [rates, currencyCode]);

  const numericAmount = Number.parseFloat(amount);
  const effectiveRate =
    mode === 'buyFx'
      ? selectedRate?.spotSell ?? selectedRate?.cashSell ?? null
      : selectedRate?.spotBuy ?? selectedRate?.cashBuy ?? null;

  const result = useMemo(() => {
    if (!Number.isFinite(numericAmount) || numericAmount < 0 || !effectiveRate) {
      return null;
    }
    if (mode === 'buyFx') {
      // CNY -> FX using spotSell (per 100 FX)
      return (numericAmount / effectiveRate) * 100;
    }
    // FX -> CNY using spotBuy (per 100 FX)
    return (numericAmount * effectiveRate) / 100;
  }, [numericAmount, effectiveRate, mode]);

  if (!selectedRate) return null;

  return (
    <section className="card" aria-label="快捷换汇计算器">
      <div className="card-header">
        <h2 className="card-title">
          <ArrowRightLeft size={16} />
          换汇试算
        </h2>
        <div className="segmented">
          <button
            type="button"
            className={mode === 'buyFx' ? 'active' : ''}
            onClick={() => setMode('buyFx')}
          >
            我要购汇
          </button>
          <button
            type="button"
            className={mode === 'sellFx' ? 'active' : ''}
            onClick={() => setMode('sellFx')}
          >
            我要结汇
          </button>
        </div>
      </div>

      <div className="converter-body">
        <div className="form-row">
          <div className="field-group">
            <label className="field-label" htmlFor="conv-currency">
              目标外币
            </label>
            <select
              id="conv-currency"
              className="select"
              value={selectedRate.currencyCode}
              onChange={(e) => setCurrencyCode(e.target.value)}
            >
              {rates.map((r) => (
                <option key={r.currencyName} value={r.currencyCode}>
                  {getCurrencyFlag(r.currencyCode)} {r.currencyName} ({r.currencyCode})
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="conv-amount">
              {mode === 'buyFx' ? '人民币金额 (CNY)' : `外币金额 (${selectedRate.currencyCode})`}
            </label>
            <input
              id="conv-amount"
              type="number"
              min="0"
              step="any"
              className="input tabular"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
        </div>

        <div className="converter-result">
          <div className="converter-result-label">
            {mode === 'buyFx'
              ? `按现汇卖出价 (${effectiveRate ?? '--'} / 100 ${selectedRate.currencyCode}) 约可购得`
              : `按现汇买入价 (${effectiveRate ?? '--'} / 100 ${selectedRate.currencyCode}) 约可兑换`}
          </div>
          <div className="converter-result-value tabular">
            {result !== null
              ? mode === 'buyFx'
                ? `${result.toLocaleString('zh-CN', { maximumFractionDigits: 2 })} ${selectedRate.currencyCode}`
                : `¥ ${result.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`
              : '--'}
          </div>
        </div>
      </div>
    </section>
  );
}
