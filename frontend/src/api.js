async function req(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...options,
  })
  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try {
      const data = await res.json()
      if (data?.detail) msg = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail)
    } catch {
      // ignore
    }
    throw new Error(msg)
  }
  return res.json()
}

export const api = {
  bootstrap: () => req('api/bootstrap'),
  login: (password) =>
    req('api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    }),
  logout: () => req('api/auth/logout', { method: 'POST' }),
  getPresence: () => req('api/presence'),
  presenceHeartbeat: (payload) =>
    req('api/presence/heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  presenceOffline: (clientId) =>
    req('api/presence/offline', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId }),
    }),
  listIncidents: (params = {}) => {
    const sp = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') sp.set(k, String(v))
    })
    return req(`api/incidents?${sp.toString()}`)
  },
  createIncident: (payload) =>
    req('api/incidents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  updateIncident: (id, payload) =>
    req(`api/incidents/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  addNote: (id, payload) =>
    req(`api/incidents/${id}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  uploadAttachment: (id, file, caption, operator) => {
    const fd = new FormData()
    fd.append('file', file)
    fd.append('caption', caption || '')
    fd.append('operator', operator || 'Steve')
    return req(`api/incidents/${id}/attachments`, {
      method: 'POST',
      body: fd,
    })
  },
  deleteIncident: (id) => req(`api/incidents/${id}`, { method: 'DELETE' }),
  getSummary: (shiftDate) =>
    req(`api/summary${shiftDate ? `?shift_date=${encodeURIComponent(shiftDate)}` : ''}`),
  updateStoreConfig: (payload) =>
    req('api/settings/store', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  importTheme: (url) =>
    req('api/settings/theme/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    }),
  activateTheme: (name) =>
    req('api/settings/theme/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }),
  listJeffMessages: (includePrevious = false, operator = 'Steve') =>
    req(
      `api/jeff/messages?include_previous=${includePrevious ? 'true' : 'false'}&operator=${encodeURIComponent(
        operator || 'Steve',
      )}`,
    ),
  clearJeffMessages: (operator = 'Steve') =>
    req('api/jeff/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator }),
    }),
  sendToJeff: ({ message, operator, linkedIncidentId, imageFile }) => {
    const fd = new FormData()
    fd.append('message', message || '')
    fd.append('operator', operator || 'Steve')
    if (linkedIncidentId) fd.append('linked_incident_id', String(linkedIncidentId))
    if (imageFile) fd.append('image', imageFile)
    return req('api/jeff/message', {
      method: 'POST',
      body: fd,
    })
  },
}
