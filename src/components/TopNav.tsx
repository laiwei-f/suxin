import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  BookOpen,
  Feather,
  FileText,
  GitFork,
  Library,
  LogIn,
  LogOut,
  Moon,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Users,
} from 'lucide-react';
import { isTauriRuntime } from '../lib/apiClient';
import { ActiveTab, FontSizeOption, PaperTheme, ReaderPreferences } from '../types/reader';

interface TopNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenSearch: () => void;
  prefs: ReaderPreferences;
  onUpdatePrefs: (patch: Partial<ReaderPreferences>) => void;
  user: User | null;
  authLoading: boolean;
  onLogin: () => void;
  onLogout: () => void;
  entityCount: number;
  cacheSizeBytes?: number;
  onRefreshCacheSize?: () => void;
  onClearCache?: () => Promise<void>;
  onOpenAiConfig?: () => void;
  aiConfigured?: boolean;
}

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenSearch,
  prefs,
  onUpdatePrefs,
  user,
  authLoading,
  onLogin,
  onLogout,
  entityCount,
  cacheSizeBytes = 0,
  onRefreshCacheSize,
  onClearCache,
  onOpenAiConfig,
  aiConfigured = false,
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [iconFailed, setIconFailed] = useState(false);
  const inDesktop = isTauriRuntime();

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'bookshelf', label: '我的书架' },
    { id: 'reader', label: '典籍精读' },
    { id: 'mindmap', label: '导图回顾' },
    { id: 'entities', label: `人物名物 (${entityCount})` },
    { id: 'chronicle', label: '纪事本末' },
  ];

  const fontOptions: { id: FontSizeOption; label: string }[] = [
    { id: 'sm', label: '紧凑' },
    { id: 'md', label: '适中' },
    { id: 'lg', label: '宽舒' },
  ];

  const themeOptions: { id: PaperTheme; label: string; icon: React.ReactNode }[] = [
    { id: 'clean', label: '素瓷', icon: <Sun className="w-3.5 h-3.5" /> },
    { id: 'paper', label: '象牙纸', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'dark', label: '夜读', icon: <Moon className="w-3.5 h-3.5" /> },
  ];

  return (
    <header className="relative z-30 h-14 px-4 lg:px-6 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-8">
      {/* Zone 1: Soft Pastel Reading Capsule Brand */}
      <button
        type="button"
        onClick={() => onSelectTab('reader')}
        className="flex items-center gap-2 whitespace-nowrap shrink-0 group rounded-full pl-1.5 pr-4 py-1 bg-[#F2F6FF] dark:bg-blue-950/50 border border-blue-200/65 dark:border-blue-800/60 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-[#EAF1FF] dark:hover:bg-blue-950/70 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
      >
        <span
          aria-hidden="true"
          className="w-7 h-7 rounded-full overflow-hidden flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform duration-200"
        >
          {iconFailed ? (
            <span className="w-full h-full rounded-full bg-white dark:bg-slate-900 shadow-xs ring-1 ring-orange-100 dark:ring-slate-700 flex items-center justify-center text-[#F97316] dark:text-orange-400">
              <Feather className="w-3.5 h-3.5 stroke-[2.2]" />
            </span>
          ) : (
            <img
              src="/cover.webp"
              alt=""
              onError={() => setIconFailed(true)}
              className="w-full h-full object-contain"
            />
          )}
        </span>
        <span className="text-[15px] font-semibold tracking-[0.06em] text-slate-800 dark:text-slate-100 select-none">
          素心读鉴
        </span>
        <span
          aria-hidden="true"
          className="flex items-center gap-[3px] ml-0.5"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400/90" />
          <span className="w-1.5 h-1.5 rounded-full bg-rose-400/80" />
          <span className="w-1.5 h-1.5 rounded-full bg-blue-400/85" />
        </span>
      </button>

      {/* Zone 2: 5 Clean Single-Line Nav Links */}
      <nav className="hidden md:flex items-center gap-6 lg:gap-8 h-full">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative h-full px-1 flex items-center text-[13.5px] font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none ${
                isActive
                  ? 'text-[#1D4ED8] dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <span>{item.label}</span>
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-t-full bg-[#2563EB] dark:bg-blue-400" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Primary Controls */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenSearch}
          title="全文与批注检索 (Ctrl/Cmd + K)"
          className="h-9 px-3 rounded-xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <Search className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">全文检索</span>
        </button>

        {/* Reading Settings */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              const next = !settingsOpen;
              setSettingsOpen(next);
              setUserMenuOpen(false);
              if (next) onRefreshCacheSize?.();
            }}
            title="排版与纸面色调"
            className="h-9 w-9 rounded-xl border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          {settingsOpen && (
            <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xl p-4 z-50">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  阅读排版设置
                </span>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 px-1.5 py-0.5 rounded-lg"
                >
                  完成
                </button>
              </div>

              <div className="space-y-3.5">
                <div>
                  <span className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                    正文字号
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                    {fontOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdatePrefs({ fontSize: opt.id })}
                        className={`py-1.5 text-xs font-medium rounded-lg transition-colors ${
                          prefs.fontSize === opt.id
                            ? 'bg-white dark:bg-slate-700 text-[#1D4ED8] dark:text-blue-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                    纸面色调
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                    {themeOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdatePrefs({ paperTheme: opt.id })}
                        className={`py-1.5 text-xs font-medium rounded-lg flex items-center justify-center gap-1 transition-colors ${
                          prefs.paperTheme === opt.id
                            ? 'bg-white dark:bg-slate-700 text-[#1D4ED8] dark:text-blue-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                        }`}
                      >
                        {opt.icon}
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-xs text-slate-700 dark:text-slate-300">
                      文白双栏对照
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePrefs({ showTranslation: !prefs.showTranslation })
                      }
                      className={`w-9 h-5 rounded-full transition-colors p-0.5 ${
                        prefs.showTranslation
                          ? 'bg-[#2563EB]'
                          : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                          prefs.showTranslation ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </label>

                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-xs text-slate-700 dark:text-slate-300">
                      展开名家辑注
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePrefs({ showInlineNotes: !prefs.showInlineNotes })
                      }
                      className={`w-9 h-5 rounded-full transition-colors p-0.5 ${
                        prefs.showInlineNotes
                          ? 'bg-[#2563EB]'
                          : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                          prefs.showInlineNotes ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </label>

                  {inDesktop && (
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-xs text-slate-700 dark:text-slate-300">
                        关闭程序后自动清理缓存
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePrefs({
                            autoCleanCache: prefs.autoCleanCache === false,
                          })
                        }
                        className={`w-9 h-5 rounded-full transition-colors p-0.5 ${
                          prefs.autoCleanCache !== false
                            ? 'bg-[#2563EB]'
                            : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                            prefs.autoCleanCache !== false
                              ? 'translate-x-4'
                              : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </label>
                  )}
                </div>

                {inDesktop && onOpenAiConfig && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(false);
                        onOpenAiConfig();
                      }}
                      className="w-full h-8 px-3 rounded-xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 hover:bg-[#EEF4FF] dark:hover:bg-blue-950/40 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center justify-between transition-colors"
                    >
                      <span className="flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400" />
                        <span>AI 接口配置</span>
                      </span>
                      <span
                        className={`text-[11px] flex items-center gap-1 ${
                          aiConfigured
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-400'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            aiConfigured ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                          }`}
                        />
                        {aiConfigured ? '已配置' : '未配置'}
                      </span>
                    </button>
                  </div>
                )}

                {onClearCache && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      disabled={clearingCache}
                      onClick={async () => {
                        setClearingCache(true);
                        try {
                          await onClearCache();
                        } finally {
                          setClearingCache(false);
                        }
                      }}
                      className="w-full h-8 px-3 rounded-xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center justify-between transition-colors disabled:opacity-50"
                    >
                      <span className="flex items-center gap-1.5">
                        <Trash2 className="w-3.5 h-3.5 text-slate-400" />
                        <span>{clearingCache ? '清理中…' : '一键清理缓存'}</span>
                      </span>
                      {inDesktop && (
                        <span className="text-[11px] font-mono-num text-slate-400">
                          {formatSize(cacheSizeBytes)}
                        </span>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Account Login / Sync Button */}
        {user ? (
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen((v) => !v);
                setSettingsOpen(false);
              }}
              className="h-9 pl-1.5 pr-3 rounded-xl border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || '用户头像'}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-lg object-cover"
                />
              ) : (
                <span className="w-6 h-6 rounded-lg bg-[#EEF4FF] text-[#1D4ED8] text-xs font-semibold flex items-center justify-center">
                  {(user.displayName || '读')[0]}
                </span>
              )}
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200 max-w-[84px] truncate">
                {user.displayName || '已登录'}
              </span>
            </button>

            {userMenuOpen && (
              <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-3 z-50">
                <div className="px-2 py-1.5 border-b border-slate-100 dark:border-slate-800 mb-2">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {user.displayName || '精读用户'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    云端批注同步已开启
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    onLogout();
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>退出登录</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            disabled={authLoading}
            onClick={onLogin}
            className="h-9 px-3.5 rounded-xl bg-[#EEF4FF] dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-[#1D4ED8] dark:text-blue-300 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{authLoading ? '连接中…' : '登录同步'}</span>
          </button>
        )}
      </div>

      {/* Mobile Tab Bar */}
      <div className="md:hidden fixed bottom-3 left-3 right-3 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl shadow-lg p-1.5 flex items-center justify-around">
        {[
          { id: 'bookshelf' as ActiveTab, label: '书架', icon: <Library className="w-4 h-4" /> },
          { id: 'reader' as ActiveTab, label: '精读', icon: <BookOpen className="w-4 h-4" /> },
          { id: 'mindmap' as ActiveTab, label: '导图', icon: <GitFork className="w-4 h-4" /> },
          { id: 'entities' as ActiveTab, label: '人物名物', icon: <Users className="w-4 h-4" /> },
        ].map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => onSelectTab(m.id)}
            className={`flex-1 py-1.5 rounded-xl flex items-center justify-center gap-1 text-xs font-medium transition-colors ${
              activeTab === m.id
                ? 'bg-[#EEF4FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-400'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {m.icon}
            <span>{m.label}</span>
          </button>
        ))}
      </div>
    </header>
  );
};
