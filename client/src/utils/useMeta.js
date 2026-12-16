import { useEffect, useState } from 'react';
import { api } from '../api/client.js';

let cache = null;
/** Option lists (categories, units...) served by the API so client and server stay in sync. */
export function useMeta() {
  const [meta, setMeta] = useState(cache);
  useEffect(() => {
    if (cache) return;
    api.get('/medicines/meta').then((r) => { cache = r.data.data; setMeta(cache); }).catch(() => {});
  }, []);
  return meta || { categories: [], dosageForms: [], prescriptionClasses: [], units: [] };
}

/** Loads every active medicine (for pickers). */
export function useMedicineOptions() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const load = () => api.get('/medicines', { params: { limit: 200, sort: 'name' } }).then((r) => setItems(r.data.data)).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);
  return { items, loading, reload: load };
}

export function useSupplierOptions() {
  const [items, setItems] = useState([]);
  useEffect(() => { api.get('/suppliers', { params: { limit: 200 } }).then((r) => setItems(r.data.data)).catch(() => {}); }, []);
  return items;
}
