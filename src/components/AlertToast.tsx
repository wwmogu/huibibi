import { BellRing, X } from 'lucide-react';
import type { AlertEvent, DisplayUnit } from '../types';
import { RATE_FIELD_LABELS } from '../types';
import { formatRate } from '../utils/format';

interface AlertToastProps {
  toasts: AlertEvent[];
  unit: DisplayUnit;
  onDismiss: (id: string) => void;
}

export function AlertToast({ toasts, unit, onDismiss }: AlertToastProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="toast-container" aria-live="assertive">
      {toasts.map((ev) => (
        <div key={ev.id} className="toast">
          <div>
            <div className="toast-title">
              <BellRing size={14} color="#f87171" />
              {ev.isTest ? '[测试] ' : ''}
              {ev.bankName} · {ev.currencyName}({ev.currencyCode}) 触发报警
            </div>
            <div className="toast-body tabular">
              {RATE_FIELD_LABELS[ev.rateField]}当前{' '}
              <strong style={{ color: '#fff' }}>
                {formatRate(ev.actualValue, unit)}
              </strong>{' '}
              （条件 {ev.condition === 'lte' ? '≤' : '≥'}{' '}
              {formatRate(ev.threshold, unit)}，每{unit}外币）
              {ev.note && <div>备注：{ev.note}</div>}
            </div>
          </div>
          <button
            type="button"
            className="toast-close"
            onClick={() => onDismiss(ev.id)}
            aria-label="关闭通知"
          >
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
