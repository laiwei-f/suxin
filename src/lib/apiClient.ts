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

export interface PostAiOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export const AI_REQUEST_TIMEOUT_MS = 45_000;

export async function postAiJson<T = Record<string, unknown>>(
  path: string,
  payload: unknown,
  options?: PostAiOptions
): Promise<T> {
  const configuredBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  const runningInTauri = isTauriRuntime();
  const timeoutMs = options?.timeoutMs ?? AI_REQUEST_TIMEOUT_MS;

  if (runningInTauri) {
    const desktopConfig = await loadDesktopAiConfig();
    if (isDesktopAiConfigured(desktopConfig)) {
      return callDesktopAi<T>(desktopConfig, path, payload, {
        signal: options?.signal,
        timeoutMs,
      });
    }
    if (!configuredBase) {
      throw new Error(
        '尚未配置桌面端 AI 接口：请在右上角「设置 → AI 接口配置」中添加 Google AI Studio 或其他兼容 API。'
      );
    }
  }

  const url = configuredBase ? `${configuredBase}${path}` : path;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (options?.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      throw Object.assign(new Error('已取消请求'), { name: 'AbortError' });
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    if (options?.signal?.aborted) {
      throw Object.assign(new Error('已取消请求'), { name: 'AbortError' });
    }
    if (timedOut) {
      throw new Error(`请求超时（超过 ${Math.round(timeoutMs / 1000)} 秒未响应），请重试。`);
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    throw new Error('无法连接 AI 服务，请检查网络或服务端地址配置。');
  } finally {
    clearTimeout(timer);
    options?.signal?.removeEventListener('abort', onExternalAbort);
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
