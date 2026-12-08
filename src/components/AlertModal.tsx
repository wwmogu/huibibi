import { useEffect, useMemo, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { api } from '../api/client';
import type {
  AlertCondition,
  AlertRuleType,
  BankCode,
  BankInfo,
  DisplayUnit,
  ExchangeRate,
  ExtremeDirection,
  RateField,
  VolatilityDirection,
} from '../types';
import { RATE_FIELD_LABELS } from '../types';
import { formatRate, getCurrencyFlag } from '../utils/format';

interface AlertModalProps {
  open: boolean;
  banks: BankInfo[];
  initialBankCode: BankCode;
  rates: ExchangeRate[];
  unit: DisplayUnit;
  initialCurrencyCode?: string;
  onClose: () => void;
  onSubmit: (payload: {
    bankCode: BankCode;
    currencyCode: string;
    currencyName: string;
    rateField: RateField;
    ruleType: AlertRuleType;
    condition?: AlertCondition;
    threshold?: number;
    windowHours?: number;
    extremeDirection?: ExtremeDirection;
    volatilityPercent?: number;
    volatilityDirection?: VolatilityDirection;
    cooldownMinutes: number;
    note?: string;
  }) => Promise<void>;
}

const RATE_FIELDS: RateField[] = [
  'spotSell',
  'spotBuy',
  'cashSell',
  'cashBuy',
  'middleRate',
];

export function AlertModal({
  open,
  banks,
  initialBankCode,
  rates,
  unit,
  initialCurrencyCode,
  onClose,
  onSubmit,
}: AlertModalProps) {
  const activeBanks = banks.filter((b) => b.status === 'active');
  const [bankCode, setBankCode] = useState<BankCode>(initialBankCode);
  const [currencyCode, setCurrencyCode] = useState(initialCurrencyCode ?? 'USD');
  const [rateField, setRateField] = useState<RateField>('spotSell');
  const [ruleType, setRuleType] = useState<AlertRuleType | 'grid'>('threshold');
  const [condition, setCondition] = useState<AlertCondition>('lte');
  const [thresholdInput, setThresholdInput] = useState('');
  const [gridStartInput, setGridStartInput] = useState('');
  const [gridEndInput, setGridEndInput] = useState('');
  const [gridSteps, setGridSteps] = useState(4);
  const [windowHours, setWindowHours] = useState<number>(24);
  const [extremeDirection, setExtremeDirection] = useState<ExtremeDirection>('low');
  const [volatilityPercent, setVolatilityPercent] = useState('0.3');
  const [volatilityDirection, setVolatilityDirection] =
    useState<VolatilityDirection>('both');
  const [cooldownMinutes, setCooldownMinutes] = useState(15);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nlInput, setNlInput] = useState('');
  const [nlParsing, setNlParsing] = useState(false);
  const [nlExplanation, setNlExplanation] = useState<string | null>(null);

  const selectedRate = useMemo(() => {
    return rates.find((r) => r.currencyCode === currencyCode) ?? rates[0];
  }, [rates, currencyCode]);

  const currentValPer100 = selectedRate?.[rateField] ?? null;

  useEffect(() => {
    if (!open) return;
    setBankCode(initialBankCode);
    setCurrencyCode(initialCurrencyCode ?? 'USD');
    setRateField('spotSell');
    setRuleType('threshold');
    setCondition('lte');
    setWindowHours(24);
    setExtremeDirection('low');
    setVolatilityPercent('0.3');
    setVolatilityDirection('both');
    setGridSteps(4);
    setNote('');
    setError(null);
    setNlInput('');
    setNlExplanation(null);
  }, [open, initialBankCode, initialCurrencyCode]);

  useEffect(() => {
    if (!open || currentValPer100 === null) return;
    const suggestedPer100 =
      condition === 'lte' ? currentValPer100 * 0.995 : currentValPer100 * 1.005;
    setThresholdInput(formatRate(suggestedPer100, unit));
    const gStart =
      condition === 'lte' ? currentValPer100 * 0.997 : currentValPer100 * 1.003;
    const gEnd =
      condition === 'lte' ? currentValPer100 * 0.985 : currentValPer100 * 1.015;
    setGridStartInput(formatRate(gStart, unit));
    setGridEndInput(formatRate(gEnd, unit));
  }, [open, currencyCode, rateField, condition, unit, currentValPer100]);

  const gridPreviewValues = useMemo(() => {
    const s = Number.parseFloat(gridStartInput);
    const e = Number.parseFloat(gridEndInput);
    const n = Math.max(2, Math.min(6, gridSteps));
    if (!Number.isFinite(s) || !Number.isFinite(e) || s <= 0 || e <= 0) return [];
    const list: number[] = [];
    for (let i = 0; i < n; i++) {
      const val = s + ((e - s) * i) / (n - 1);
      list.push(Number(val.toFixed(val < 10 ? 4 : 2)));
    }
    return list;
  }, [gridStartInput, gridEndInput, gridSteps]);

  if (!open) return null;

  const handleNlParse = async (overrideText?: string) => {
    const query = (overrideText ?? nlInput).trim();
    if (!query) return;
    setNlParsing(true);
    setError(null);
    setNlExplanation(null);
    try {
      const { draft } = await api.parseNaturalAlert(query);
      setBankCode(draft.bankCode);
      setCurrencyCode(draft.currencyCode);
      setRateField(draft.rateField);
      setRuleType(draft.ruleType);
      setCondition(draft.condition);
      if (draft.ruleType === 'threshold' && draft.threshold) {
        setThresholdInput(formatRate(draft.threshold, unit));
      }
      if (draft.windowHours) setWindowHours(draft.windowHours);
      if (draft.extremeDirection) setExtremeDirection(draft.extremeDirection);
      if (draft.volatilityPercent) setVolatilityPercent(String(draft.volatilityPercent));
      if (draft.volatilityDirection) setVolatilityDirection(draft.volatilityDirection);
      if (draft.note) setNote(draft.note);
      setNlExplanation(draft.explanation);
    } catch (err) {
      setError(err instanceof Error ? err.message : '智能解析失败');
    } finally {
      setNlParsing(false);
    }
  };

  const applyOffset = (pct: number) => {
    if (currentValPer100 === null) return;
    const targetPer100 = currentValPer100 * (1 + pct);
    setThresholdInput(formatRate(targetPer100, unit));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (ruleType === 'threshold') {
      const parsed = Number.parseFloat(thresholdInput);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setError('请输入有效的目标汇率数值');
        return;
      }
      const thresholdPer100 =
        unit === 1 ? Number((parsed * 100).toFixed(4)) : parsed;

      try {
        setSubmitting(true);
        await onSubmit({
          bankCode,
          currencyCode: selectedRate?.currencyCode ?? currencyCode,
          currencyName: selectedRate?.currencyName ?? currencyCode,
          rateField,
          ruleType: 'threshold',
          condition,
          threshold: thresholdPer100,
          cooldownMinutes,
          note: note.trim() || undefined,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : '创建失败');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (ruleType === 'grid') {
      if (gridPreviewValues.length < 2) {
        setError('请输入有效的起止阶梯价格');
        return;
      }
      try {
        setSubmitting(true);
        const pctShare = Math.round(100 / gridPreviewValues.length);
        for (let i = 0; i < gridPreviewValues.length; i++) {
          const val = gridPreviewValues[i];
          const thresholdPer100 =
            unit === 1 ? Number((val * 100).toFixed(4)) : val;
          await onSubmit({
            bankCode,
            currencyCode: selectedRate?.currencyCode ?? currencyCode,
            currencyName: selectedRate?.currencyName ?? currencyCode,
            rateField,
            ruleType: 'threshold',
            condition,
            threshold: thresholdPer100,
            cooldownMinutes,
            note: `${note.trim() ? `${note.trim()} · ` : ''}阶梯第${i + 1}/${gridPreviewValues.length}批(${pctShare}%)`,
          });
        }
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : '批量创建失败');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (ruleType === 'extreme') {
      try {
        setSubmitting(true);
        await onSubmit({
          bankCode,
          currencyCode: selectedRate?.currencyCode ?? currencyCode,
          currencyName: selectedRate?.currencyName ?? currencyCode,
          rateField,
          ruleType: 'extreme',
          windowHours,
          extremeDirection,
          cooldownMinutes,
          note: note.trim() || undefined,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : '创建失败');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const pct = Number.parseFloat(volatilityPercent);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 50) {
      setError('请输入 0~50 之间的异动百分比');
      return;
    }

    try {
      setSubmitting(true);
      await onSubmit({
        bankCode,
        currencyCode: selectedRate?.currencyCode ?? currencyCode,
        currencyName: selectedRate?.currencyName ?? currencyCode,
        rateField,
        ruleType: 'volatility',
        volatilityPercent: pct,
        volatilityDirection,
        cooldownMinutes,
        note: note.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="alert-modal-title"
        style={{ maxWidth: 500 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 id="alert-modal-title">新建汇率报警规则</h3>
          <button
            type="button"
            className="icon-btn-subtle"
            onClick={onClose}
            aria-label="关闭"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="nl-alert-box">
              <div className="nl-alert-row">
                <Sparkles size={15} color="#a71e32" style={{ flexShrink: 0 }} />
                <input
                  type="text"
                  className="nl-alert-input"
                  placeholder="一句话建报警，如：中行美元跌破6.65提醒我"
                  value={nlInput}
                  onChange={(e) => setNlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleNlParse();
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  disabled={nlParsing || !nlInput.trim()}
                  onClick={() => void handleNlParse()}
                >
                  {nlParsing ? '解析中…' : '智能填充'}
                </button>
              </div>
              <div className="quick-chips" style={{ marginTop: 6 }}>
                {[
                  '中行美元跌破6.65 备注交学费',
                  '招行澳元近7天新低',
                  '建行日元波动超过0.5%',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    className="quick-chip"
                    onClick={() => {
                      setNlInput(sample);
                      void handleNlParse(sample);
                    }}
                  >
                    {sample}
                  </button>
                ))}
              </div>
              {nlExplanation && (
                <div style={{ fontSize: 11, color: '#059669', marginTop: 6, fontWeight: 500 }}>
                  ✓ {nlExplanation}
                </div>
              )}
            </div>

            <div className="segmented" style={{ width: '100%', display: 'flex' }}>
              <button
                type="button"
                style={{ flex: 1 }}
                className={ruleType === 'threshold' ? 'active' : ''}
                onClick={() => setRuleType('threshold')}
              >
                固定目标价
              </button>
              <button
                type="button"
                style={{ flex: 1 }}
                className={ruleType === 'extreme' ? 'active' : ''}
                onClick={() => setRuleType('extreme')}
              >
                智能极值
              </button>
              <button
                type="button"
                style={{ flex: 1 }}
                className={ruleType === 'volatility' ? 'active' : ''}
                onClick={() => setRuleType('volatility')}
              >
                异动波动
              </button>
              <button
                type="button"
                style={{ flex: 1 }}
                className={ruleType === 'grid' ? 'active' : ''}
                onClick={() => setRuleType('grid')}
              >
                阶梯网格
              </button>
            </div>

            <div className="form-row">
              <div className="field-group">
                <label className="field-label" htmlFor="alert-bank">
                  监控银行
                </label>
                <select
                  id="alert-bank"
                  className="select"
                  value={bankCode}
                  onChange={(e) => setBankCode(e.target.value as BankCode)}
                >
                  {activeBanks.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="alert-currency">
                  监控币种
                </label>
                <select
                  id="alert-currency"
                  className="select"
                  value={selectedRate?.currencyCode ?? currencyCode}
                  onChange={(e) => setCurrencyCode(e.target.value)}
                >
                  {rates.map((r) => (
                    <option key={r.currencyName} value={r.currencyCode}>
                      {getCurrencyFlag(r.currencyCode)} {r.currencyName} ({r.currencyCode})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="alert-field">
                监控牌价类型
              </label>
              <select
                id="alert-field"
                className="select"
                value={rateField}
                onChange={(e) => setRateField(e.target.value as RateField)}
              >
                {RATE_FIELDS.map((f) => (
                  <option key={f} value={f}>
                    {RATE_FIELD_LABELS[f]}
                  </option>
                ))}
              </select>
            </div>

            {ruleType === 'threshold' && (
              <>
                <div className="form-row">
                  <div className="field-group">
                    <label className="field-label" htmlFor="alert-cond">
                      触发条件
                    </label>
                    <select
                      id="alert-cond"
                      className="select"
                      value={condition}
                      onChange={(e) => setCondition(e.target.value as AlertCondition)}
                    >
                      <option value="lte">低于等于 (≤) · 购汇</option>
                      <option value="gte">高于等于 (≥) · 结汇</option>
                    </select>
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="alert-threshold">
                      目标汇率（每 {unit} 外币）
                    </label>
                    <input
                      id="alert-threshold"
                      type="number"
                      step="any"
                      className="input tabular"
                      value={thresholdInput}
                      onChange={(e) => setThresholdInput(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div style={{ fontSize: 12, color: '#64748b' }}>
                  当前参考 {RATE_FIELD_LABELS[rateField]}：
                  <strong className="tabular" style={{ color: '#0f172a' }}>
                    {formatRate(currentValPer100, unit)}
                  </strong>
                  {currentValPer100 !== null && (
                    <div className="quick-chips">
                      <button type="button" className="quick-chip" onClick={() => applyOffset(-0.01)}>
                        -1.0%
                      </button>
                      <button type="button" className="quick-chip" onClick={() => applyOffset(-0.005)}>
                        -0.5%
                      </button>
                      <button type="button" className="quick-chip" onClick={() => applyOffset(0)}>
                        当前价
                      </button>
                      <button type="button" className="quick-chip" onClick={() => applyOffset(0.005)}>
                        +0.5%
                      </button>
                      <button type="button" className="quick-chip" onClick={() => applyOffset(0.01)}>
                        +1.0%
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            {ruleType === 'extreme' && (
              <div className="form-row">
                <div className="field-group">
                  <label className="field-label" htmlFor="alert-window">
                    统计时间窗口
                  </label>
                  <select
                    id="alert-window"
                    className="select"
                    value={windowHours}
                    onChange={(e) => setWindowHours(Number(e.target.value))}
                  >
                    <option value={24}>近 24 小时</option>
                    <option value={168}>近 7 天</option>
                    <option value={720}>近 30 天</option>
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="alert-extreme-dir">
                    极值方向
                  </label>
                  <select
                    id="alert-extreme-dir"
                    className="select"
                    value={extremeDirection}
                    onChange={(e) =>
                      setExtremeDirection(e.target.value as ExtremeDirection)
                    }
                  >
                    <option value="low">跌破区间新低 · 购汇抄底</option>
                    <option value="high">突破区间新高 · 高位结汇</option>
                  </select>
                </div>
              </div>
            )}

            {ruleType === 'volatility' && (
              <div className="form-row">
                <div className="field-group">
                  <label className="field-label" htmlFor="alert-vol-dir">
                    波动方向
                  </label>
                  <select
                    id="alert-vol-dir"
                    className="select"
                    value={volatilityDirection}
                    onChange={(e) =>
                      setVolatilityDirection(e.target.value as VolatilityDirection)
                    }
                  >
                    <option value="both">涨跌双向异动</option>
                    <option value="down">仅急跌提醒</option>
                    <option value="up">仅急涨提醒</option>
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="alert-vol-pct">
                    波动幅度阈值 (%)
                  </label>
                  <input
                    id="alert-vol-pct"
                    type="number"
                    step="0.05"
                    min="0.05"
                    max="50"
                    className="input tabular"
                    value={volatilityPercent}
                    onChange={(e) => setVolatilityPercent(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            {ruleType === 'grid' && (
              <>
                <div className="form-row">
                  <div className="field-group">
                    <label className="field-label">阶梯方向</label>
                    <select
                      className="select"
                      value={condition}
                      onChange={(e) => setCondition(e.target.value as AlertCondition)}
                    >
                      <option value="lte">分批购汇 (≤ 越跌越买)</option>
                      <option value="gte">分批结汇 (≥ 越涨越卖)</option>
                    </select>
                  </div>
                  <div className="field-group">
                    <label className="field-label">拆分数（2~6 批）</label>
                    <select
                      className="select"
                      value={gridSteps}
                      onChange={(e) => setGridSteps(Number(e.target.value))}
                    >
                      {[2, 3, 4, 5, 6].map((n) => (
                        <option key={n} value={n}>
                          拆成 {n} 批（每批约 {Math.round(100 / n)}%）
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-row">
                  <div className="field-group">
                    <label className="field-label">第 1 批目标价（每 {unit} 外币）</label>
                    <input
                      type="number"
                      step="any"
                      className="input tabular"
                      value={gridStartInput}
                      onChange={(e) => setGridStartInput(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">最后 1 批目标价（每 {unit} 外币）</label>
                    <input
                      type="number"
                      step="any"
                      className="input tabular"
                      value={gridEndInput}
                      onChange={(e) => setGridEndInput(e.target.value)}
                      required
                    />
                  </div>
                </div>

                {gridPreviewValues.length > 0 && (
                  <div style={{ fontSize: 12, color: '#475569', background: '#f8fafc', padding: '8px 10px', borderRadius: 8, border: '1px solid #e5e9f0' }}>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>
                      将一键生成 {gridPreviewValues.length} 条独立提醒规则：
                    </div>
                    <div className="quick-chips">
                      {gridPreviewValues.map((v, i) => (
                        <span key={i} className="bank-mini-tag tabular">
                          #{i + 1} {condition === 'lte' ? '≤' : '≥'} {v}
                        </span>
                      ))}
                    </div>
                    <div style={{ fontSize: 11, color: '#64748b', marginTop: 6 }}>
                      仅按您自设价格生成纪律闹钟，不构成任何投资或换汇建议。
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="form-row">
              <div className="field-group">
                <label className="field-label" htmlFor="alert-cooldown">
                  提醒冷却时间（分钟）
                </label>
                <input
                  id="alert-cooldown"
                  type="number"
                  min={1}
                  max={1440}
                  className="input tabular"
                  value={cooldownMinutes}
                  onChange={(e) => setCooldownMinutes(Number(e.target.value) || 15)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="alert-note">
                  备注（可选）
                </label>
                <input
                  id="alert-note"
                  type="text"
                  className="input"
                  placeholder="如：留学购汇目标价"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
            </div>

            {error && (
              <div style={{ color: '#dc2626', fontSize: 12, fontWeight: 500 }}>
                {error}
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting
                ? '保存中…'
                : ruleType === 'grid'
                  ? `一键生成 ${gridPreviewValues.length} 条阶梯报警`
                  : '保存报警规则'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
