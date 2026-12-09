const SESSION_KEY = 'sps_session';

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'API_ERROR', data = null, isNetwork = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
    this.isNetwork = isNetwork;
  }
}

export const SessionStore = {
  get() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  getToken() {
    return this.get()?.token || null;
  },
  getUser() {
    return this.get()?.user || null;
  },
  save(token, user) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ token, user }));
  },
  clear() {
    sessionStorage.removeItem(SESSION_KEY);
  },
};

function validateApiUrl(path) {
  if (!path || typeof path !== 'string' || !path.trim()) {
    throw new ApiError('Request destination must be a non-empty string.', { code: 'INVALID_URL' });
  }
  const baseHref = window.location.href;
  const expectedOrigin = window.location.origin;
  let resolved;
  try {
    resolved = new URL(path, baseHref);
  } catch {
    throw new ApiError('Request destination is not a valid URL.', { code: 'INVALID_URL' });
  }
  if (resolved.origin !== expectedOrigin) {
    throw new ApiError('Cross-origin requests are not permitted.', { code: 'CROSS_ORIGIN_FORBIDDEN' });
  }
  if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
    throw new ApiError('Unsupported URL protocol.', { code: 'UNSUPPORTED_PROTOCOL' });
  }
  if (resolved.pathname !== '/api' && !resolved.pathname.startsWith('/api/')) {
    throw new ApiError('API requests must be within /api/.', { code: 'UNSUPPORTED_DESTINATION' });
  }
  return resolved;
}

function buildQuery(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      sp.set(k, String(v).trim());
    }
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

async function request(path, options = {}) {
  const resolvedUrl = validateApiUrl(path);
  const { method = 'GET', headers = {}, body, signal } = options;
  const configHeaders = { ...headers };

  let serializedBody = body;
  if (body !== undefined && body !== null && typeof body === 'object' && !(body instanceof FormData)) {
    if (!configHeaders['Content-Type']) {
      configHeaders['Content-Type'] = 'application/json';
    }
    serializedBody = JSON.stringify(body);
  }

  const token = SessionStore.getToken();
  if (token && !configHeaders.Authorization) {
    configHeaders.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(resolvedUrl.href, {
      method,
      headers: configHeaders,
      body: serializedBody,
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError(
      'Unable to connect to the server. Please verify the Express backend is running.',
      { status: 0, code: 'NETWORK_ERROR', isNetwork: true }
    );
  }

  const contentType = response.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null);
  } else {
    const text = await response.text().catch(() => '');
    data = text ? { rawText: text } : null;
  }

  if (!response.ok) {
    const message =
      (data && typeof data.message === 'string' && data.message.trim()) ||
      `Request failed (${response.status}).`;
    const code = (data && data.code) || `HTTP_${response.status}`;
    throw new ApiError(message, { status: response.status, code, data });
  }

  return data;
}

export const api = {
  health: () => request('/api/health'),
  ready: () => request('/api/ready'),

  auth: {
    register: (payload) => request('/api/auth/register', { method: 'POST', body: payload }),
    login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
    me: () => request('/api/auth/me'),
  },

  locations: {
    list: (params = {}, signal) => request(`/api/locations${buildQuery(params)}`, { signal }),
    get: (locationId, signal) => request(`/api/locations/${encodeURIComponent(locationId)}`, { signal }),
    getSlots: (locationId, params = {}, signal) =>
      request(`/api/locations/${encodeURIComponent(locationId)}/slots${buildQuery(params)}`, { signal }),
    getRecommendations: (locationId, params = {}, signal) =>
      request(`/api/locations/${encodeURIComponent(locationId)}/recommendations${buildQuery(params)}`, { signal }),
  },

  bookings: {
    create: (payload) => request('/api/bookings', { method: 'POST', body: payload }),
    getMine: (params = {}, signal) => request(`/api/bookings/me${buildQuery(params)}`, { signal }),
    cancel: (bookingId) => request(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, { method: 'PATCH' }),
  },

  vehicles: {
    getMine: (signal) => request('/api/vehicles/me', { signal }),
    create: (payload) => request('/api/vehicles', { method: 'POST', body: payload }),
    update: (vehicleId, payload) =>
      request(`/api/vehicles/${encodeURIComponent(vehicleId)}`, { method: 'PATCH', body: payload }),
    remove: (vehicleId) =>
      request(`/api/vehicles/${encodeURIComponent(vehicleId)}`, { method: 'DELETE' }),
  },

  admin: {
    getSummary: () => request('/api/admin/summary'),
    listLocations: (params = {}) => request(`/api/admin/locations${buildQuery(params)}`),
    createLocation: (payload) => request('/api/admin/locations', { method: 'POST', body: payload }),
    updateLocation: (locationId, payload) =>
      request(`/api/admin/locations/${encodeURIComponent(locationId)}`, { method: 'PATCH', body: payload }),
    listSlots: (locationId) => request(`/api/admin/locations/${encodeURIComponent(locationId)}/slots`),
    createSlot: (locationId, payload) =>
      request(`/api/admin/locations/${encodeURIComponent(locationId)}/slots`, { method: 'POST', body: payload }),
    updateSlot: (locationId, slotId, payload) =>
      request(`/api/admin/locations/${encodeURIComponent(locationId)}/slots/${encodeURIComponent(slotId)}`, {
        method: 'PATCH',
        body: payload,
      }),
    listBookings: (params = {}) => request(`/api/admin/bookings${buildQuery(params)}`),
    listUsers: (params = {}) => request(`/api/admin/users${buildQuery(params)}`),
  },
};
