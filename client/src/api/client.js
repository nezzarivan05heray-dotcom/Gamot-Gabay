import axios from 'axios';

// All requests go to the same origin (/api is proxied to Express); the httpOnly session cookie is sent automatically.
export const api = axios.create({ baseURL: '/api', withCredentials: true, timeout: 20000 });

let onUnauthorized = () => {};
let onPasswordRequired = () => {};
export const setAuthHandlers = (handlers) => {
  onUnauthorized = handlers.onUnauthorized || onUnauthorized;
  onPasswordRequired = handlers.onPasswordRequired || onPasswordRequired;
};

api.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error.response?.status;
    const code = error.response?.data?.code;
    const url = error.config?.url || '';
    if (status === 401 && !url.includes('/auth/login') && !url.includes('/auth/me')) onUnauthorized(code);
    if (status === 403 && code === 'PASSWORD_CHANGE_REQUIRED') onPasswordRequired();
    return Promise.reject(error);
  },
);

export const errorMessage = (err, fallback = 'Something went wrong') =>
  err?.response?.data?.message || (err?.code === 'ERR_NETWORK' ? 'Cannot reach the server. Is the API running?' : err?.message) || fallback;

export const fieldErrors = (err) =>
  Object.fromEntries((err?.response?.data?.details || []).map((d) => [d.field, d.message]));

/** Downloads a CSV export through the authenticated session. */
export async function downloadFile(url, params) {
  const res = await api.get(url, { params, responseType: 'blob' });
  const name = /filename="([^"]+)"/.exec(res.headers['content-disposition'] || '')?.[1] || 'export.csv';
  const href = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
  URL.revokeObjectURL(href);
}
