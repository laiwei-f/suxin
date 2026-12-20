import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  PlugZap,
  RefreshCw,
  Server,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AvailableModelOption,
  clearDesktopAiConfig,
  DEFAULT_GEMINI_BASE_URL,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_OPENAI_MODEL,
  DesktopAiConfig,
  DesktopAiProvider,
  fetchAvailableDesktopModels,
  loadDesktopAiConfig,
  saveDesktopAiConfig,
  testDesktopAiConnection,
} from '../lib/aiConfig';

interface AiConfigModalProps {
  open: boolean;
  onClose: () => void;
  onSaved?: (configured: boolean) => void;
}

const FALLBACK_OPENAI_PRESETS = [
  'gpt-4o-mini',
  'deepseek-chat',
  'Qwen/Qwen2.5-72B-Instruct',
];

export const AiConfigModal: React.FC<AiConfigModalProps> = ({
  open,
  onClose,
  onSaved,
}) => {
  const [draft, setDraft] = useState<DesktopAiConfig>({
    enabled: true,
    provider: 'gemini',
    apiKey: '',
    baseUrl: DEFAULT_GEMINI_BASE_URL,
    model: DEFAULT_GEMINI_MODEL,
    proxyUrl: '',
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [availableModels, setAvailableModels] = useState<AvailableModelOption[]>([]);
  const [manualModelMode, setManualModelMode] = useState(false);
  const [showAdvancedGeminiUrl, setShowAdvancedGeminiUrl] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const lastFetchedKeyRef = useRef('');

  const runFetchModels = useCallback(
    async (targetDraft: DesktopAiConfig, silent = false) => {
      if (targetDraft.provider === 'proxy') return;
      if (targetDraft.provider === 'gemini' && targetDraft.apiKey.trim().length < 16) {
        if (!silent) {
          setStatusMsg({ type: 'err', text: '请先填入完整的 Google AI Studio API Key。' });
        }
        return;
      }
      if (targetDraft.provider === 'openai' && !targetDraft.baseUrl.trim()) {
        if (!silent) {
          setStatusMsg({ type: 'err', text: '请先填写接口地址（Base URL）。' });
        }
        return;
      }

      const fetchSig = `${targetDraft.provider}|${targetDraft.baseUrl}|${targetDraft.apiKey.trim()}`;
      lastFetchedKeyRef.current = fetchSig;
      setFetchingModels(true);
      if (!silent) setStatusMsg(null);

      try {
        const models = await fetchAvailableDesktopModels(targetDraft);
        setAvailableModels(models);
        setManualModelMode(false);

        let autoPickedModel = '';
        setDraft((prev) => {
          const curClean = prev.model.trim().replace(/^models\//i, '');
          const exists = models.some((m) => m.id === curClean);
          if (exists) {
            return curClean !== prev.model ? { ...prev, model: curClean } : prev;
          }
          autoPickedModel = models[0].id;
          return { ...prev, model: autoPickedModel };
        });

        setStatusMsg({
          type: 'ok',
          text: autoPickedModel
            ? `已识别 ${models.length} 个可用模型，并自动切换至 ${autoPickedModel}`
            : `已识别 ${models.length} 个可用模型`,
        });
      } catch (err) {
        if (!silent) {
          setStatusMsg({
            type: 'err',
            text: err instanceof Error ? err.message : '获取可用模型失败',
          });
        }
      } finally {
        setFetchingModels(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open) return;
    let active = true;
    setStatusMsg(null);
    setAvailableModels([]);
    setManualModelMode(false);
    lastFetchedKeyRef.current = '';
    setLoading(true);
    loadDesktopAiConfig(true)
      .then((cfg) => {
        if (!active) return;
        setDraft(cfg);
        setShowAdvancedGeminiUrl(
          cfg.provider === 'gemini' &&
            Boolean(cfg.baseUrl) &&
            cfg.baseUrl !== DEFAULT_GEMINI_BASE_URL
        );
        if (
          cfg.provider === 'gemini' &&
          cfg.apiKey.trim().length >= 16
        ) {
          runFetchModels(cfg, true);
        } else if (
          cfg.provider === 'openai' &&
          cfg.baseUrl.trim() &&
          cfg.apiKey.trim().length >= 8
        ) {
          runFetchModels(cfg, true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, runFetchModels]);

  // Auto-detect available models smoothly after user pastes or finishes typing a Gemini API key
  useEffect(() => {
    if (!open || loading || draft.provider !== 'gemini') return;
    const key = draft.apiKey.trim();
    if (key.length < 28) return;
    const sig = `${draft.provider}|${draft.baseUrl}|${key}`;
    if (sig === lastFetchedKeyRef.current) return;

    const timer = window.setTimeout(() => {
      runFetchModels(draft, true);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [open, loading, draft.provider, draft.apiKey, draft.baseUrl, draft, runFetchModels]);

  if (!open) return null;

  const switchProvider = (provider: DesktopAiProvider) => {
    setStatusMsg(null);
    setAvailableModels([]);
    setManualModelMode(false);
    lastFetchedKeyRef.current = '';
    setDraft((prev) => {
      if (prev.provider === provider) return prev;
      if (provider === 'gemini') {
        return {
          ...prev,
          provider,
          baseUrl: DEFAULT_GEMINI_BASE_URL,
          model: DEFAULT_GEMINI_MODEL,
        };
      }
      if (provider === 'openai') {
        return {
          ...prev,
          provider,
          baseUrl: DEFAULT_OPENAI_BASE_URL,
          model: DEFAULT_OPENAI_MODEL,
        };
      }
      return { ...prev, provider };
    });
  };

  const handleTest = async () => {
    setTesting(true);
    setStatusMsg(null);
    try {
      const msg = await testDesktopAiConnection(draft);
      setStatusMsg({ type: 'ok', text: msg });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : '连接测试失败',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const saved = await saveDesktopAiConfig(draft);
      const configured =
        saved.enabled &&
        ((saved.provider === 'gemini' && Boolean(saved.apiKey)) ||
          (saved.provider === 'openai' && Boolean(saved.baseUrl && saved.model)) ||
          (saved.provider === 'proxy' && Boolean(saved.proxyUrl)));
      onSaved?.(configured);
      setStatusMsg({ type: 'ok', text: '已保存至本地 data/ai_config.json' });
      window.setTimeout(() => {
        onClose();
      }, 450);
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : '保存配置失败',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    setStatusMsg(null);
    setAvailableModels([]);
    lastFetchedKeyRef.current = '';
    try {
      const cleared = await clearDesktopAiConfig();
      setDraft(cleared);
      onSaved?.(false);
      setStatusMsg({ type: 'ok', text: '已清除本地 API 配置' });
    } finally {
      setSaving(false);
    }
  };

  const providerTabs: {
    id: DesktopAiProvider;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'gemini',
      label: 'Google AI Studio',
      icon: <Sparkles className="w-3.5 h-3.5" />,
    },
    {
      id: 'openai',
      label: 'OpenAI 兼容接口',
      icon: <PlugZap className="w-3.5 h-3.5" />,
    },
    {
      id: 'proxy',
      label: '自建后端代理',
      icon: <Server className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              桌面端 AI 接口配置
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              配置仅保存在本地 <code className="font-mono-num">data/ai_config.json</code>，升级时复制 data 文件夹即可保留
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>正在读取本地配置…</span>
            </div>
          ) : (
            <>
              {/* Provider Switcher */}
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                {providerTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => switchProvider(tab.id)}
                    className={`py-2 px-2 rounded-lg text-[11.5px] font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      draft.provider === tab.id
                        ? 'bg-white dark:bg-slate-700 text-[#1D4ED8] dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>

              {/* Enable Toggle */}
              <label className="flex items-center justify-between cursor-pointer py-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  启用自定义 AI 接口
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, enabled: !prev.enabled }))
                  }
                  className={`w-9 h-5 rounded-full transition-colors p-0.5 ${
                    draft.enabled ? 'bg-[#2563EB]' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                      draft.enabled ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </label>

              {draft.provider === 'proxy' ? (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    代理服务端地址
                  </label>
                  <input
                    type="url"
                    value={draft.proxyUrl}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, proxyUrl: e.target.value }))
                    }
                    placeholder="例如：https://your-server.example.com"
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                  />
                  <p className="text-[11px] text-slate-400">
                    指向部署了本项目服务端接口的地址，程序会自动请求其 <code className="font-mono-num">/api/ai/*</code> 路由。
                  </p>
                </div>
              ) : (
                <>
                  {/* API Key */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {draft.provider === 'gemini'
                        ? 'Google AI Studio API Key'
                        : 'API Key（本地 Ollama 可留空）'}
                    </label>
                    <div className="relative">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={draft.apiKey}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, apiKey: e.target.value }))
                        }
                        placeholder={
                          draft.provider === 'gemini' ? 'AIza...' : 'sk-...'
                        }
                        autoComplete="off"
                        className="w-full h-9 pl-3 pr-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-xs font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((v) => !v)}
                        title={showKey ? '隐藏密钥' : '显示密钥'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {showKey ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    {draft.provider === 'gemini' && (
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        AI Studio 无需填写 Base URL（官方接口地址已内置），粘贴密钥后会自动识别该密钥可用的模型。
                      </p>
                    )}
                  </div>

                  {/* Base URL: visible by default for OpenAI-compatible; collapsible optional override for Gemini */}
                  {draft.provider === 'openai' ? (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        接口地址（Base URL）
                      </label>
                      <input
                        type="url"
                        value={draft.baseUrl}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, baseUrl: e.target.value }))
                        }
                        placeholder="https://api.deepseek.com/v1 或 http://localhost:11434/v1"
                        className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-xs font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                      />
                    </div>
                  ) : (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowAdvancedGeminiUrl((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                      >
                        {showAdvancedGeminiUrl ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        <span>高级：自定义代理地址（可选，使用中转服务时才需修改）</span>
                      </button>
                      {showAdvancedGeminiUrl && (
                        <input
                          type="url"
                          value={draft.baseUrl}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, baseUrl: e.target.value }))
                          }
                          placeholder={DEFAULT_GEMINI_BASE_URL}
                          className="mt-1.5 w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-xs font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                        />
                      )}
                    </div>
                  )}

                  {/* Model Selection with Live Auto-Discovery */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        可用模型
                        {availableModels.length > 0 && (
                          <span className="ml-1.5 text-[11px] font-normal text-emerald-600 dark:text-emerald-400">
                            （已识别 {availableModels.length} 个）
                          </span>
                        )}
                      </label>
                      <div className="flex items-center gap-2">
                        {availableModels.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setManualModelMode((v) => !v)}
                            className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                          >
                            {manualModelMode ? '下拉选择' : '手动输入'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={fetchingModels || testing || saving}
                          onClick={() => runFetchModels(draft, false)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-[#EEF4FF] dark:hover:bg-blue-950/40 text-[11px] font-medium text-[#1D4ED8] dark:text-blue-400 transition-colors disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${fetchingModels ? 'animate-spin' : ''}`}
                          />
                          <span>{fetchingModels ? '识别中…' : '获取可用模型'}</span>
                        </button>
                      </div>
                    </div>

                    {availableModels.length > 0 && !manualModelMode ? (
                      <select
                        value={draft.model}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, model: e.target.value }))
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-xs font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                      >
                        {!availableModels.some((m) => m.id === draft.model) && draft.model && (
                          <option value={draft.model}>{draft.model}</option>
                        )}
                        {availableModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={draft.model}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, model: e.target.value }))
                        }
                        placeholder={
                          draft.provider === 'gemini'
                            ? DEFAULT_GEMINI_MODEL
                            : DEFAULT_OPENAI_MODEL
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-xs font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                      />
                    )}

                    {draft.provider === 'openai' && availableModels.length === 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {FALLBACK_OPENAI_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({ ...prev, model: preset }))
                            }
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-mono-num border transition-colors ${
                              draft.model === preset
                                ? 'border-blue-400 bg-blue-50 dark:bg-blue-950/50 text-[#1D4ED8] dark:text-blue-400'
                                : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {statusMsg && (
                <div
                  className={`rounded-xl px-3 py-2 text-xs leading-relaxed flex items-start gap-2 ${
                    statusMsg.type === 'ok'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-900'
                      : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-900'
                  }`}
                >
                  {statusMsg.type === 'ok' && (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  )}
                  <span className="break-words">{statusMsg.text}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={loading || saving || testing}
            onClick={handleClear}
            className="h-8 px-2.5 rounded-xl text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1 transition-colors disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>清空</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading || saving || testing || fetchingModels}
              onClick={handleTest}
              className="h-8 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {testing && <Loader2 className="w-3 h-3 animate-spin" />}
              <span>{testing ? '测试中…' : '测试连接'}</span>
            </button>

            <button
              type="submit"
              disabled={loading || saving || testing}
              className="h-8 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {saving && <Loader2 className="w-3 h-3 animate-spin" />}
              <span>{saving ? '保存中…' : '保存配置'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
