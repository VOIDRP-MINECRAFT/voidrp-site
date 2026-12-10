import { apiRequest, buildAuthHeaders } from './apiBase.js'

// Build-tournament admin API for the active server (apiBase sends X-Server-Slug).
function ah(token) { return { headers: buildAuthHeaders(token) } }

/** Dashboard: live state, headline numbers, last contest, top builders. */
export const buildOverview = (token) => apiRequest('/admin/build/overview', { method: 'GET', toast: false, ...ah(token) })

/** Settings set here (mode, theme, times, prizes); the plugin polls them. */
export const buildSettings = (token) => apiRequest('/admin/build/settings', { method: 'GET', ...ah(token) })
export const buildSaveSettings = (token, body) =>
  apiRequest('/admin/build/settings', { method: 'PUT', body: JSON.stringify(body), ...ah(token) })

/** One host action: start / start_force / judging / finish / stop / theme. */
export const buildCommand = (token, body) =>
  apiRequest('/admin/build/command', { method: 'POST', body: JSON.stringify(body), ...ah(token) })

/** Registered-participant list (allowed list for the registered mode). */
export const buildRegistrations = (token) => apiRequest('/admin/build/registrations', { method: 'GET', toast: false, ...ah(token) })
export const buildAddRegistration = (token, body) =>
  apiRequest('/admin/build/registrations', { method: 'POST', body: JSON.stringify(body), ...ah(token) })
export const buildDelRegistration = (token, nick) =>
  apiRequest(`/admin/build/registrations/${encodeURIComponent(nick)}`, { method: 'DELETE', ...ah(token) })

/** Finished contests + one contest's full results. */
export const buildContests = (token, limit = 30) => apiRequest(`/admin/build/contests?limit=${limit}`, { method: 'GET', toast: false, ...ah(token) })
export const buildContest = (token, id) => apiRequest(`/admin/build/contest/${id}`, { method: 'GET', toast: false, ...ah(token) })
export const buildDelContest = (token, id) => apiRequest(`/admin/build/contest/${id}`, { method: 'DELETE', ...ah(token) })
