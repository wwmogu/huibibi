import { BellPlus } from 'lucide-react';
import type { DisplayUnit, ExchangeRate } from '../types';
import { formatRate, getCurrencyFlag } from '../utils/format';

interface HighlightsBarProps {
  rates: ExchangeRate[];
  unit: DisplayUnit;
  onQuickAlert: (rate: ExchangeRate) => void;
  onSelectCurrency: (rate: ExchangeRate) => void;
}

const FEATURED_CODES = ['USD', 'EUR', 'HKD', 'JPY', 'GBP', 'AUD'];

function MiniSparkline({ points }: { points?: number[] }) {
  if (!points || points.length < 2) {
    return null;
  }

  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const width = 64;
  const height = 22;

  const coords = points
    .map((v, i) => {
      const x = (i / (points.length - 1)) * width;
      const y = height - ((v - min) / span) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const isDown = points[points.length - 1] < points[0];
  const color = isDown ? '#059669' : '#a71e32';

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
}

export function HighlightsBar({
  rates,
  unit,
  onQuickAlert,
  onSelectCurrency,
}: HighlightsBarProps) {
  const featured = FEATURED_CODES.map((code) =>
    rates.find((r) => r.currencyCode === code)
  ).filter((r): r is ExchangeRate => Boolean(r));

  if (featured.length === 0) {
    return null;
  }

  return (
    <section className="highlights-grid" aria-label="热门币种概览">
      {featured.map((rate) => (
        <article
          key={rate.currencyCode}
          className="highlight-card"
          style={{ cursor: 'pointer' }}
          onClick={() => onSelectCurrency(rate)}
          title={`点击查看 ${rate.currencyName} 历史趋势与多行横评`}
        >
          <div className="highlight-top">
            <div className="highlight-currency">
              <span className="currency-flag">{getCurrencyFlag(rate.currencyCode)}</span>
              <div>
                <div className="currency-code">{rate.currencyCode}</div>
                <div className="currency-cn">{rate.currencyName}</div>
              </div>
            </div>
            <button
              type="button"
              className="icon-btn-subtle"
              title={`为${rate.currencyName}设置汇率报警`}
              onClick={(e) => {
                e.stopPropagation();
                onQuickAlert(rate);
              }}
            >
              <BellPlus size={15} />
            </button>
          </div>

          <div className="highlight-rate tabular">
            {formatRate(rate.spotSell ?? rate.middleRate, unit)}
          </div>

          <div className="highlight-meta">
            <span className="tabular">
              汇买 {formatRate(rate.spotBuy, unit)}
            </span>
            <MiniSparkline points={rate.history} />
          </div>
        </article>
      ))}
    </section>
  );
}
