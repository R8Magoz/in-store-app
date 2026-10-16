const base = import.meta.env.VITE_API_BASE ?? '';

export type User = {
  id: string;
  email: string;
  fullName?: string;
  role: 'admin' | 'user';
  passwordResetRequired: boolean;
  lastLoginAt?: string | null;
};

export type UserRow = User & {
  isActive?: boolean;
  hasChangedInitialPassword?: boolean;
  createdAt?: string;
};

async function parseJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!text) return {} as T;
  return JSON.parse(text) as T;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = await parseJson<{ error?: string } & T>(res);
  if (!res.ok) {
    const msg = (data as { error?: string }).error || res.statusText;
    throw new Error(msg);
  }
  return data as T;
}

export type AuthPolicy = {
  testMode: boolean;
  minLength: number;
};

export const authApi = {
  policy: () => api<AuthPolicy>('/api/auth/policy'),
  me: () => api<{ user: User }>('/api/auth/me'),
  login: (body: { email: string; password: string }) =>
    api<{ user: User }>('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  logout: () => api<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    api<{ user: User }>('/api/auth/change-password', { method: 'POST', body: JSON.stringify(body) }),
};

export const usersApi = {
  list: () => api<{ users: UserRow[] }>('/api/users'),
  create: (body: { fullName: string; email: string; password: string; role: string }) =>
    api<{ user: UserRow }>('/api/users', { method: 'POST', body: JSON.stringify(body) }),
  patch: (id: string, body: { fullName?: string; email?: string; role?: string; isActive?: boolean }) =>
    api<{ user: UserRow }>(`/api/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  resetPassword: (id: string, newPassword: string) =>
    api<{ ok: boolean }>(`/api/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),
};
