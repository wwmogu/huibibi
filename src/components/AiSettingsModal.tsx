import { useEffect, useState } from 'react';
import { CheckCircle2, Sparkles, X, XCircle } from 'lucide-react';
import { api } from '../api/client';
import type { AiProvider, PublicAiConfig } from '../types';

interface AiSettingsModalProps {
  open: boolean;
  config: PublicAiConfig | null;
  onClose: () => void;
  onSaved: (config: PublicAiConfig) => void;
}

const PROVIDER_PRESETS: Record<
  AiProvider,
  { label: string; baseUrl: string; model: string; visionModel: string }
> = {
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    visionModel: '',
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    visionModel: 'gpt-4o-mini',
  },
  gemini: {
    label: 'Google Gemini (OpenAI 兼容)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    visionModel: 'gemini-2.5-flash',
  },
  qwen: {
    label: '通义千问 (DashScope)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    visionModel: 'qwen-vl-plus',
  },
  ollama: {
    label: '本地 Ollama（零费用离线）',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
    visionModel: 'llava',
  },
  custom: {
    label: '自定义 OpenAI 兼容接口',
    baseUrl: '',
    model: '',
    visionModel: '',
  },
};

export function AiSettingsModal({
  open,
  config,
  onClose,
  onSaved,
}: AiSettingsModalProps) {
  const [enabled, setEnabled] = useState(false);
  const [provider, setProvider] = useState<AiProvider>('deepseek');
  const [baseUrl, setBaseUrl] = useState(PROVIDER_PRESETS.deepseek.baseUrl);
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(PROVIDER_PRESETS.deepseek.model);
  const [visionModel, setVisionModel] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!open || !config) return;
    setEnabled(config.enabled);
    setProvider(config.provider);
    setBaseUrl(config.baseUrl);
    setModel(config.model);
    setVisionModel(config.visionModel ?? '');
    setApiKey('');
    setTestResult(null);
  }, [open, config]);

  if (!open) return null;

  const handleProviderChange = (next: AiProvider) => {
    setProvider(next);
    const preset = PROVIDER_PRESETS[next];
    if (next !== 'custom') {
      setBaseUrl(preset.baseUrl);
      setModel(preset.model);
      setVisionModel(preset.visionModel);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setTestResult(null);
    try {
      const res = await api.updateAiConfig({
        enabled,
        provider,
        baseUrl,
        apiKey: apiKey.trim() || undefined,
        model,
        visionModel,
      });
      onSaved(res.config);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      await api.updateAiConfig({
        enabled: true,
        provider,
        baseUrl,
        apiKey: apiKey.trim() || undefined,
        model,
        visionModel,
      });
      const res = await api.testAiConnection();
      setTestResult({
        ok: res.ok,
        message: res.ok
          ? `连接成功（模型回复：${res.reply ?? 'OK'}）`
          : `连接失败：${res.error ?? '未知错误'}`,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : '测试失败',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-modal-title"
        style={{ maxWidth: 500 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 id="ai-modal-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={17} color="#a71e32" />
            AI 模型接口设置（BYOK 自带 Key）
          </h3>
          <button
            type="button"
            className="icon-btn-subtle"
            onClick={onClose}
            aria-label="关闭"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)}>
          <div className="modal-body">
            <div style={{ fontSize: 12, color: '#475569', lineHeight: 1.55, background: '#f8fafc', padding: '10px 12px', borderRadius: 8, border: '1px solid #e5e9f0' }}>
              汇比比开源版采用 <strong>BYOK（自带密钥）</strong> 架构：Key 仅保存在你本地服务器的{' '}
              <code>data/ai-config.json</code> 中。不配置 Key 时，一句话建报警仍可使用内置零成本本地解析；配置后可解锁更复杂语境理解与<strong>银行截图 OCR 自动记账</strong>。
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>启用自定义 AI 接口</span>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                <span className="slider" />
              </label>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="ai-provider">
                模型服务商预设
              </label>
              <select
                id="ai-provider"
                className="select"
                value={provider}
                onChange={(e) => handleProviderChange(e.target.value as AiProvider)}
              >
                {(Object.keys(PROVIDER_PRESETS) as AiProvider[]).map((k) => (
                  <option key={k} value={k}>
                    {PROVIDER_PRESETS[k].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="ai-baseurl">
                OpenAI 兼容 Base URL
              </label>
              <input
                id="ai-baseurl"
                type="text"
                className="input"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://api.openai.com/v1"
                required
              />
            </div>

            {provider !== 'ollama' && (
              <div className="field-group">
                <label className="field-label" htmlFor="ai-key">
                  API Key
                  {config?.hasApiKey && (
                    <span style={{ color: '#059669', marginLeft: 6 }}>
                      （已保存：{config.maskedApiKey}，留空保持不变）
                    </span>
                  )}
                </label>
                <input
                  id="ai-key"
                  type="password"
                  className="input"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={config?.hasApiKey ? '留空表示继续使用已保存的 Key' : 'sk-...'}
                />
              </div>
            )}

            <div className="form-row">
              <div className="field-group">
                <label className="field-label" htmlFor="ai-model">
                  文本模型（自然语言报警）
                </label>
                <input
                  id="ai-model"
                  type="text"
                  className="input"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="gpt-4o-mini"
                  required
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="ai-vision">
                  视觉模型（截图记账，可选）
                </label>
                <input
                  id="ai-vision"
                  type="text"
                  className="input"
                  value={visionModel}
                  onChange={(e) => setVisionModel(e.target.value)}
                  placeholder="留空则复用文本模型"
                />
              </div>
            </div>

            {testResult && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 500,
                  color: testResult.ok ? '#059669' : '#dc2626',
                }}
              >
                {testResult.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                {testResult.message}
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn"
              onClick={() => void handleTest()}
              disabled={testing}
            >
              {testing ? '测试中…' : '测试连通'}
            </button>
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? '保存中…' : '保存设置'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
