import {
  callDesktopAi,
  isDesktopAiConfigured,
  loadDesktopAiConfig,
} from './aiConfig';

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    '__TAURI_INTERNALS__' in window ||
    '__TAURI__' in window ||
    window.location.protocol === 'tauri:' ||
    window.location.hostname === 'tauri.localhost'
  );
}

export async function postAiJson<T = Record<string, unknown>>(
  path: string,
  payload: unknown
): Promise<T> {
  const configuredBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  const runningInTauri = isTauriRuntime();

  if (runningInTauri) {
    const desktopConfig = await loadDesktopAiConfig();
    if (isDesktopAiConfigured(desktopConfig)) {
      return callDesktopAi<T>(desktopConfig, path, payload);
    }
    if (!configuredBase) {
      throw new Error(
        '尚未配置桌面端 AI 接口：请在右上角「设置 → AI 接口配置」中添加 Google AI Studio 或其他兼容 API。'
      );
    }
  }

  const url = configuredBase ? `${configuredBase}${path}` : path;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('无法连接 AI 服务，请检查网络或服务端地址配置。');
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(`AI 服务响应异常（HTTP ${res.status}）`);
  }

  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `AI 请求失败（HTTP ${res.status}）`);
  }
  return data;
}
