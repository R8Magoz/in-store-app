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

export type GuideVideo = {
  id: string;
  title: string;
  provider: 'youtube' | 'vimeo' | string;
  externalId: string;
  startSeconds?: number;
  description?: string | null;
};

export type GuideIngredient = {
  id?: string;
  productId?: string | null;
  productName?: string | null;
  freeTextName?: string | null;
  quantity: number;
  unitId?: string | null;
  unit?: { id: string; name: string; abrev: string } | null;
  notes?: string;
  sortOrder?: number;
};

export type GuideStep = {
  id?: string;
  stepNumber: number;
  instruction: string;
  tip?: string;
  timerSeconds?: number | null;
  videoId?: string | null;
  video?: GuideVideo | null;
};

export type Guide = {
  id: string;
  type: 'receta' | 'procedimiento';
  title: string;
  slug: string;
  summary: string;
  coverImageUrl?: string;
  prepMinutes?: number | null;
  yieldQty?: number | null;
  yieldUnitId?: string | null;
  yieldUnit?: { id: string; name: string; abrev: string } | null;
  categoryId?: string | null;
  category?: { id: string; name: string } | null;
  isPublished: boolean;
  version: number;
  ingredients: GuideIngredient[];
  steps: GuideStep[];
  videos: GuideVideo[];
  updatedAt?: string;
};

export type GuideListItem = Omit<Guide, 'ingredients' | 'steps' | 'videos' | 'yieldQty' | 'yieldUnit' | 'yieldUnitId'>;

export type GuideCategory = { id: string; name: string; sortOrder: number };
export type Unit = { id: string; name: string; abrev: string };
export type ProductHit = { id: string; name: string; unitBaseId?: string | null; unitAbrev?: string | null };

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiWithStatus<T>(path: string, init?: RequestInit): Promise<T> {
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
    throw new ApiError((data as { error?: string }).error || res.statusText, res.status);
  }
  return data as T;
}

export const guidesApi = {
  list: (params?: { q?: string; type?: string; categoryId?: string }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.type) sp.set('type', params.type);
    if (params?.categoryId) sp.set('categoryId', params.categoryId);
    const qs = sp.toString();
    return api<{ guides: GuideListItem[] }>(`/api/guides${qs ? `?${qs}` : ''}`);
  },
  get: (idOrSlug: string) => api<{ guide: Guide }>(`/api/guides/${encodeURIComponent(idOrSlug)}`),
  create: (body: { title: string; type: 'receta' | 'procedimiento'; categoryId?: string | null }) =>
    api<{ guide: Guide }>('/api/guides', { method: 'POST', body: JSON.stringify(body) }),
  save: (id: string, body: Record<string, unknown>) =>
    apiWithStatus<{ guide: Guide }>(`/api/guides/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  categories: () => api<{ categories: GuideCategory[] }>('/api/guides/categories'),
};

export const videosApi = {
  createFromUrl: (body: { url: string; title?: string }) =>
    api<{ video: GuideVideo }>('/api/videos', { method: 'POST', body: JSON.stringify(body) }),
};

export const catalogueApi = {
  units: () => api<{ units: Unit[] }>('/api/units'),
  products: (q?: string) =>
    api<{ products: ProductHit[] }>(`/api/products${q ? `?q=${encodeURIComponent(q)}` : ''}`),
};
