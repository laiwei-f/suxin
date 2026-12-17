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

  if (runningInTauri && !configuredBase) {
    throw new Error(
      '当前桌面版为纯离线模式，未连接云端 AI 服务（阅读、导入书目、批注与人物地点卡片均已支持离线使用）。'
    );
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
