import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../api/client.js';

/** GET helper with loading / error state and stale-response protection. */
export function useFetch(url, params, { enabled = true } = {}) {
  const [state, setState] = useState({ data: null, meta: null, loading: Boolean(enabled && url), error: null });
  const key = JSON.stringify(params || {});
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!enabled || !url) return;
    const id = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const res = await api.get(url, { params: JSON.parse(key) });
      if (id === seq.current) setState({ data: res.data.data, meta: res.data.meta || null, loading: false, error: null });
    } catch (err) {
      if (id === seq.current) setState((s) => ({ ...s, loading: false, error: errorMessage(err) }));
    }
  }, [url, key, enabled]);

  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

/** Keeps list filters in component state with a page reset on filter change. */
export function useFilters(initial) {
  const [filters, setFilters] = useState(initial);
  const set = useCallback((patch) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 })), []);
  return [filters, set];
}
