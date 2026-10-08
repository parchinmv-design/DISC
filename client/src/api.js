const API = 'http://localhost:3001/api';

const getToken = () => localStorage.getItem('disc_token');

const handleResponse = async (res) => {
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: 'Request failed' }));
    if (res.status === 401) {
      localStorage.removeItem('disc_token');
      window.location.reload();
    }
    throw new Error(error.error || 'Request failed');
  }
  return res.json();
};

export const api = {
  register: async (username, password) => {
    const res = await fetch(`${API}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    return handleResponse(res);
  },

  login: async (username, password) => {
    const res = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    return handleResponse(res);
  },

  me: async () => {
    const res = await fetch(`${API}/auth/me`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  getObjects: async () => {
    const res = await fetch(`${API}/objects`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  searchObjects: async (query) => {
    const res = await fetch(`${API}/objects/search?${query}`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  getObject: async (id) => {
    const res = await fetch(`${API}/objects/${id}`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  createObject: async (data) => {
    const res = await fetch(`${API}/objects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
      body: JSON.stringify(data)
    });
    return handleResponse(res);
  },

  addReflexion: async (objectId, content) => {
    const res = await fetch(`${API}/objects/${objectId}/reflexions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
      body: JSON.stringify({ content })
    });
    return handleResponse(res);
  },

  react: async (objectId, type) => {
    const res = await fetch(`${API}/objects/${objectId}/react`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
      body: JSON.stringify({ type })
    });
    return handleResponse(res);
  },

  getReflection: async (userId) => {
    const res = await fetch(`${API}/users/${userId}/reflection`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  getUserReflexions: async (userId) => {
    const res = await fetch(`${API}/users/${userId}/reflexions`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  getUserProfile: async (userId) => {
    const res = await fetch(`${API}/users/${userId}/profile`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  getUserObjects: async (userId) => {
    const res = await fetch(`${API}/users/${userId}/objects`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  sendDialogRequest: async (targetUserId) => {
    const res = await fetch(`${API}/dialog-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
      body: JSON.stringify({ targetUserId })
    });
    return handleResponse(res);
  },

  getIncomingDialogRequests: async () => {
    const res = await fetch(`${API}/dialog-requests/incoming`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  acceptDialogRequest: async (requestId) => {
    const res = await fetch(`${API}/dialog-requests/${requestId}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  rejectDialogRequest: async (requestId) => {
    const res = await fetch(`${API}/dialog-requests/${requestId}/reject`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  getRandomObject: async () => {
    const res = await fetch(`${API}/objects/random`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  getDailyPrompt: async () => {
    const res = await fetch(`${API}/daily-prompt`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  getAchievements: async (userId) => {
    const res = await fetch(`${API}/users/${userId}/achievements`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  getInterlocutors: async (userId) => {
    const res = await fetch(`${API}/users/${userId}/interlocutors`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  },

  sendMessage: async (toUserId, content) => {
    const res = await fetch(`${API}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
      body: JSON.stringify({ toUserId, content })
    });
    return handleResponse(res);
  },

  getMessages: async (userId) => {
    const res = await fetch(`${API}/messages/${userId}`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    return handleResponse(res);
  }
};
