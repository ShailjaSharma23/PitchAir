const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export function isAwsApiConfigured() {
  return Boolean(API_BASE);
}

export function getApiBaseUrl() {
  return API_BASE;
}

async function requestJson(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API ${res.status}: ${text || res.statusText}`);
  }
  return res.json();
}

export async function fetchAwsComparison({ risk, hour, duration }) {
  const params = new URLSearchParams({
    risk: risk || 'balanced',
    hour: String(hour),
    duration: String(duration || 90),
  });
  return requestJson(`/api/grounds?${params.toString()}`);
}

export async function fetchAwsGroundDetail(groundId, risk = 'balanced') {
  return requestJson(`/api/grounds/${encodeURIComponent(groundId)}?risk=${encodeURIComponent(risk)}`);
}

export async function triggerAwsRefresh() {
  return requestJson('/api/refresh', { method: 'POST' });
}

export async function createAwsGround(payload) {
  return requestJson('/api/grounds', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchAwsHealth() {
  return requestJson('/api/health');
}
