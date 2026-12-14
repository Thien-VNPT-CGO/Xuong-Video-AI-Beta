import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

export function useApiData<T>(
  path: string | null,
  options: { pollMs?: number; admin?: boolean; deps?: string; enabled?: boolean } = {}
) {
  const { pollMs = 0, admin = false, deps = '', enabled = true } = options;
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(Boolean(path && enabled));
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!path || !enabled) return;
    let cancelled = false;

    const load = async (showLoading: boolean) => {
      if (showLoading && mounted.current) setLoading(true);
      try {
        const result = await api<T>(path, { admin });
        if (!cancelled && mounted.current) {
          setData(result);
          setError(null);
        }
      } catch (err) {
        if (!cancelled && mounted.current) {
          setError(err instanceof Error ? err.message : 'Không tải được dữ liệu');
        }
      } finally {
        if (!cancelled && mounted.current) setLoading(false);
      }
    };

    void load(true);
    let timer: ReturnType<typeof setInterval> | null = null;
    if (pollMs > 0) {
      timer = setInterval(() => void load(false), pollMs);
    }
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [path, pollMs, admin, deps, enabled, tick]);

  return { data, loading, error, refresh, setData };
}

export function useTicker(active = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

export function useLocalStorage<T>(key: string, initial: T): [T, (value: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });

  const update = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
        try {
          localStorage.setItem(key, JSON.stringify(resolved));
        } catch {
          /* ignore quota */
        }
        return resolved;
      });
    },
    [key]
  );

  return [value, update];
}
