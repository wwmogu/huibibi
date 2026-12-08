import { useMemo, useRef, useState } from 'react';
import {
  Download,
  ImageUp,
  Lock,
  Plus,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { api } from '../api/client';
import type { DisplayUnit, ExchangeRate } from '../types';
import { formatRate, getCurrencyFlag } from '../utils/format';
import {
  ANNUAL_PERSONAL_QUOTA_USD,
  type LedgerAction,
  type LedgerEntry,
  computeAnnualQuotaUsd,
  computeHoldings,
  loadLedgerEntries,
  saveLedgerEntries,
} from '../utils/ledger';

interface LedgerViewProps {
  rates: ExchangeRate[];
  unit: DisplayUnit;
  onOpenAiSettings: () => void;
}

const BANK_OPTIONS = ['中国银行', '中国建设银行', '招商银行', '中国工商银行', '中国农业银行', '其他银行'];

export function LedgerView({ rates, unit, onOpenAiSettings }: LedgerViewProps) {
  const [entries, setEntries] = useState<LedgerEntry[]>(loadLedgerEntries);
  const [showForm, setShowForm] = useState(false);
  const [action, setAction] = useState<LedgerAction>('buy');
  const [bankName, setBankName] = useState('中国银行');
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [fxAmount, setFxAmount] = useState('');
  const [rateInput, setRateInput] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  const liveSpotBuyByCode = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const r of rates) {
      map.set(r.currencyCode, r.spotBuy);
    }
    return map;
  }, [rates]);

  const holdings = useMemo(
    () => computeHoldings(entries, liveSpotBuyByCode),
    [entries, liveSpotBuyByCode]
  );

  const usdMiddle = useMemo(() => {
    const usd = rates.find((r) => r.currencyCode === 'USD');
    return usd?.middleRate ?? usd?.spotSell ?? usd?.spotBuy ?? null;
  }, [rates]);

  const quota = useMemo(
    () => computeAnnualQuotaUsd(entries, usdMiddle),
    [entries, usdMiddle]
  );

  const totalCostCny = holdings.reduce((s, h) => s + h.costBasisCny, 0);
  const totalMarketCny = holdings.reduce(
    (s, h) => s + (h.marketValueCny ?? h.costBasisCny),
    0
  );
  const totalUnrealized = holdings.reduce(
    (s, h) => s + (h.unrealizedPnlCny ?? 0),
    0
  );

  const openNewForm = () => {
    const found = rates.find((r) => r.currencyCode === currencyCode) ?? rates[0];
    const refRate = action === 'buy' ? found?.spotSell : found?.spotBuy;
    if (refRate) {
      setRateInput(formatRate(refRate, unit));
    }
    setShowForm(true);
  };

  const handleCurrencyChange = (code: string) => {
    setCurrencyCode(code);
    const found = rates.find((r) => r.currencyCode === code);
    const refRate = action === 'buy' ? found?.spotSell : found?.spotBuy;
    if (refRate) {
      setRateInput(formatRate(refRate, unit));
    }
  };

  const handleAddEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number.parseFloat(fxAmount);
    const parsedRate = Number.parseFloat(rateInput);
    if (!Number.isFinite(amt) || amt <= 0 || !Number.isFinite(parsedRate) || parsedRate <= 0) {
      return;
    }

    const ratePer100 = unit === 1 ? parsedRate * 100 : parsedRate;
    const cnyAmount = Number(((amt * ratePer100) / 100).toFixed(2));
    const found = rates.find((r) => r.currencyCode === currencyCode);

    const nextEntry: LedgerEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      action,
      bankName,
      currencyCode,
      currencyName: found?.currencyName ?? currencyCode,
      fxAmount: amt,
      ratePer100: Number(ratePer100.toFixed(4)),
      cnyAmount,
      date,
      note: note.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    const next = [nextEntry, ...entries];
    setEntries(next);
    saveLedgerEntries(next);
    setFxAmount('');
    setNote('');
    setShowForm(false);
  };

  const handleDelete = (id: string) => {
    const next = entries.filter((e) => e.id !== id);
    setEntries(next);
    saveLedgerEntries(next);
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(entries, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `huibibi-ledger-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        throw new Error('JSON 格式不正确');
      }
      const valid = parsed.filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          typeof item.currencyCode === 'string' &&
          typeof item.fxAmount === 'number'
      ) as LedgerEntry[];
      setEntries(valid);
      saveLedgerEntries(valid);
      setImportMsg(`已恢复 ${valid.length} 条本地账本记录`);
      setTimeout(() => setImportMsg(null), 4000);
    } catch {
      setImportMsg('导入失败：请选择汇比比导出的 JSON 备份文件');
    } finally {
      e.target.value = '';
    }
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOcrError(null);
    if (file.size > 5 * 1024 * 1024) {
      setOcrError('截图文件请控制在 5MB 以内');
      e.target.value = '';
      return;
    }

    setOcrLoading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('读取图片失败'));
        reader.readAsDataURL(file);
      });

      const { draft } = await api.parseReceiptImage(dataUrl);
      setAction(draft.action);
      setBankName(draft.bankName);
      setCurrencyCode(draft.currencyCode);
      setFxAmount(String(draft.fxAmount));
      setRateInput(formatRate(draft.ratePer100, unit));
      setDate(draft.date);
      setNote(draft.note ?? 'AI 截图识别入账');
      setShowForm(true);
      setImportMsg('✨ 已通过你的 BYOK 视觉模型识别截图，请核对下方表单后点击「保存记录」。');
      setTimeout(() => setImportMsg(null), 6000);
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : '截图识别失败');
    } finally {
      setOcrLoading(false);
      e.target.value = '';
    }
  };

  return (
    <section className="card" aria-label="纯本地隐私外汇账本">
      <div className="card-header">
        <div>
          <h2 className="card-title">
            <Wallet size={17} color="#a71e32" />
            外汇账本
            <span className="privacy-pill">
              <Lock size={11} />
              100% 本地存储 · 数据不出本机
            </span>
          </h2>
          <div className="card-subtitle" style={{ marginTop: 3 }}>
            所有购汇/结汇记录仅存于你的浏览器本地存储，不上传任何服务器，支持随时导出 JSON 备份
          </div>
        </div>

        <div className="table-toolbar">
          <button type="button" className="btn btn-sm" onClick={handleExport} disabled={entries.length === 0}>
            <Download size={13} />
            导出备份
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={13} />
            导入恢复
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            style={{ display: 'none' }}
            onChange={(e) => void handleImportFile(e)}
          />
          <button
            type="button"
            className="btn btn-sm btn-soft"
            disabled={ocrLoading}
            onClick={() => receiptInputRef.current?.click()}
            title="上传银行购汇/结汇回单截图，调用你自己的 BYOK 视觉模型自动填表"
          >
            <ImageUp size={13} />
            {ocrLoading ? '识别中…' : 'AI 截图记账'}
          </button>
          <input
            ref={receiptInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => void handleReceiptUpload(e)}
          />
          <button type="button" className="btn btn-sm btn-primary" onClick={openNewForm}>
            <Plus size={13} />
            记一笔
          </button>
        </div>
      </div>

      {importMsg && (
        <div className="compare-callout" style={{ borderRadius: 0 }}>
          {importMsg}
        </div>
      )}

      {ocrError && (
        <div
          className="banner warning"
          style={{ margin: 0, borderRadius: 0, borderLeft: 'none', borderRight: 'none' }}
        >
          <span>{ocrError}</span>
          <button type="button" className="btn btn-sm btn-primary" onClick={onOpenAiSettings}>
            配置 AI Key
          </button>
        </div>
      )}

      <div className="ledger-summary-bar">
        <div className="stat-box">
          <div className="stat-label">持仓总成本 (CNY)</div>
          <div className="stat-val tabular">
            ¥ {totalCostCny.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="stat-box">
          <div className="stat-label">当前实时估值 (按现汇买入价)</div>
          <div className="stat-val tabular">
            ¥ {totalMarketCny.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="stat-box">
          <div className="stat-label">持仓浮动盈亏</div>
          <div
            className="stat-val tabular"
            style={{ color: totalUnrealized >= 0 ? '#059669' : '#dc2626' }}
          >
            {totalUnrealized >= 0 ? '+' : ''}¥ {totalUnrealized.toFixed(2)}
          </div>
        </div>
      </div>

      <div className="quota-panel">
        <div className="quota-header">
          <span style={{ fontWeight: 600, fontSize: 12, color: '#0f172a' }}>
            {quota.year} 年个人年度便利化额度备忘（每自然年等值 ${ANNUAL_PERSONAL_QUOTA_USD.toLocaleString('en-US')}）
          </span>
          <span style={{ fontSize: 11, color: '#64748b' }}>
            仅依据本机账本估算，实际剩余请以银行 App 为准
          </span>
        </div>
        <div className="quota-bars">
          <div className="quota-item">
            <div className="quota-row tabular">
              <span>当年购汇已记：<strong>${quota.buyUsedUsd.toLocaleString('en-US')}</strong></span>
              <span style={{ color: '#059669' }}>
                约剩 ${quota.buyRemainingUsd.toLocaleString('en-US')} ({quota.buyPct}%)
              </span>
            </div>
            <div className="quota-track">
              <div
                className="quota-fill buy"
                style={{ width: `${quota.buyPct}%` }}
              />
            </div>
          </div>

          <div className="quota-item">
            <div className="quota-row tabular">
              <span>当年结汇已记：<strong>${quota.sellUsedUsd.toLocaleString('en-US')}</strong></span>
              <span style={{ color: '#2563eb' }}>
                约剩 ${quota.sellRemainingUsd.toLocaleString('en-US')} ({quota.sellPct}%)
              </span>
            </div>
            <div className="quota-track">
              <div
                className="quota-fill sell"
                style={{ width: `${quota.sellPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleAddEntry} className="ledger-form">
          <div className="ledger-form-grid">
            <div className="field-group">
              <label className="field-label">类型</label>
              <select
                className="select"
                value={action}
                onChange={(e) => setAction(e.target.value as LedgerAction)}
              >
                <option value="buy">购汇（买入外币）</option>
                <option value="sell">结汇（卖出外币）</option>
              </select>
            </div>

            <div className="field-group">
              <label className="field-label">银行</label>
              <select
                className="select"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
              >
                {BANK_OPTIONS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label">币种</label>
              <select
                className="select"
                value={currencyCode}
                onChange={(e) => handleCurrencyChange(e.target.value)}
              >
                {rates.map((r) => (
                  <option key={r.currencyName} value={r.currencyCode}>
                    {getCurrencyFlag(r.currencyCode)} {r.currencyName} ({r.currencyCode})
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label">外币金额 ({currencyCode})</label>
              <input
                type="number"
                step="any"
                min="0"
                className="input tabular"
                placeholder="如 5000"
                value={fxAmount}
                onChange={(e) => setFxAmount(e.target.value)}
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label">成交牌价（每 {unit} 外币）</label>
              <input
                type="number"
                step="any"
                min="0"
                className="input tabular"
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label">日期</label>
              <input
                type="date"
                className="input tabular"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 10, alignItems: 'center' }}>
            <input
              type="text"
              className="input"
              placeholder="备注（可选，如：学费定金、旅游换汇）"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <button type="button" className="btn btn-sm" onClick={() => setShowForm(false)}>
              取消
            </button>
            <button type="submit" className="btn btn-sm btn-primary">
              保存记录
            </button>
          </div>
        </form>
      )}

      {holdings.length > 0 && (
        <div className="ledger-holdings">
          {holdings.map((h) => (
            <div key={h.currencyCode} className="holding-card">
              <div className="rule-top">
                <div className="rule-title">
                  <span>{getCurrencyFlag(h.currencyCode)}</span>
                  <span>
                    {h.currencyName} ({h.currencyCode})
                  </span>
                </div>
                <span className="tabular" style={{ fontWeight: 700, fontSize: 15 }}>
                  {h.fxBalance.toLocaleString('zh-CN')} {h.currencyCode}
                </span>
              </div>
              <div className="rule-meta tabular" style={{ marginTop: 4 }}>
                <span>持仓均价 {formatRate(h.avgCostPer100, unit)}</span>
                <span>
                  实时汇买 {formatRate(h.currentBidPer100, unit)}
                </span>
              </div>
              <div className="rule-meta tabular" style={{ marginTop: 4 }}>
                <span>成本 ¥{h.costBasisCny.toLocaleString('zh-CN')}</span>
                <span
                  style={{
                    fontWeight: 600,
                    color:
                      (h.unrealizedPnlCny ?? 0) >= 0 ? '#059669' : '#dc2626',
                  }}
                >
                  {h.unrealizedPnlCny !== null
                    ? `浮盈 ${h.unrealizedPnlCny >= 0 ? '+' : ''}¥${h.unrealizedPnlCny.toFixed(2)} (${h.unrealizedPnlPct ?? 0}%)`
                    : '--'}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="table-wrap">
        <table className="rate-table">
          <thead>
            <tr>
              <th>日期 / 币种</th>
              <th>类型</th>
              <th>银行</th>
              <th>外币金额</th>
              <th>成交牌价</th>
              <th>折合人民币</th>
              <th>备注</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {entries.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: 36, color: '#64748b' }}>
                  还没有记账记录。点击右上角「记一笔」开始记录你的换汇成本与持仓盈亏（数据 100% 仅保存在本机）。
                </td>
              </tr>
            ) : (
              entries.map((e) => (
                <tr key={e.id}>
                  <td>
                    <div className="currency-cell">
                      <span>{getCurrencyFlag(e.currencyCode)}</span>
                      <div>
                        <div style={{ fontWeight: 600 }}>
                          {e.currencyName} ({e.currencyCode})
                        </div>
                        <div style={{ fontSize: 11, color: '#64748b' }} className="tabular">
                          {e.date}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className={`cond-badge ${e.action === 'buy' ? 'lte' : 'gte'}`}>
                      {e.action === 'buy' ? '购汇' : '结汇'}
                    </span>
                  </td>
                  <td style={{ color: '#475569' }}>{e.bankName}</td>
                  <td className="tabular rate-emphasis">
                    {e.fxAmount.toLocaleString('zh-CN')} {e.currencyCode}
                  </td>
                  <td className="tabular rate-muted">
                    {formatRate(e.ratePer100, unit)}
                  </td>
                  <td className="tabular rate-emphasis">
                    ¥ {e.cnyAmount.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ color: '#64748b', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {e.note || '--'}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="icon-btn-subtle"
                      title="删除记录"
                      onClick={() => handleDelete(e.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
