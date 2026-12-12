/** Staging (Cloudflare Pages) leaves this empty so requests stay same-origin `/api` via the Pages Function. Do not set VITE_API_BASE in staging. */
const base = import.meta.env.VITE_API_BASE ?? '';

export type ElevatedAdmin = {
  id: string;
  email: string;
  fullName?: string;
  idleMs: number;
  /** Epoch ms when elevation idle timer was last touched. */
  elevatedAt?: number;
};

export type User = {
  id: string;
  email: string;
  fullName?: string;
  role: 'admin' | 'user';
  passwordResetRequired: boolean;
  lastLoginAt?: string | null;
  /** Modo encargado on the Tienda session; null when not elevated. */
  elevated?: ElevatedAdmin | null;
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

/** User-facing Spanish messages — never surface raw Error.message / English fetch text. */
export const MSG_NETWORK =
  'No hay conexión con el servidor. Comprueba la conexión y vuelve a intentarlo.';
export const MSG_SERVER =
  'Algo ha fallado en el servidor. Vuelve a intentarlo en un momento.';

export function userFacingApiError(err: unknown, fallback = MSG_SERVER): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof TypeError) return MSG_NETWORK;
  if (err instanceof Error) {
    const raw = err.message || '';
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(raw)) {
      return MSG_NETWORK;
    }
    if (/internal server error|bad gateway|service unavailable|gateway timeout/i.test(raw)) {
      return MSG_SERVER;
    }
    // Keep Spanish API messages that somehow bypassed ApiError.
    if (/[áéíóúñü¿¡]|conexión|servidor|contraseña|obligatorio|inválid/i.test(raw)) {
      return raw;
    }
  }
  return fallback;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
  } catch {
    throw new ApiError(MSG_NETWORK, 0);
  }
  const data = await parseJson<{ error?: string } & T>(res);
  if (!res.ok) {
    if (res.status >= 500) {
      throw new ApiError(MSG_SERVER, res.status);
    }
    const msg = (data as { error?: string }).error;
    if (msg && String(msg).trim()) {
      throw new ApiError(String(msg).trim(), res.status);
    }
    throw new ApiError(MSG_SERVER, res.status);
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
  elevate: (body: { email: string; password: string }) =>
    api<{ user: User }>('/api/auth/elevate', { method: 'POST', body: JSON.stringify(body) }),
  deelevate: () => api<{ user: User }>('/api/auth/deelevate', { method: 'POST' }),
};

export const usersApi = {
  list: () => api<{ users: UserRow[] }>('/api/users'),
  create: (body: { fullName: string; email: string; password: string; role: string }) =>
    api<{ user: UserRow }>('/api/users', { method: 'POST', body: JSON.stringify(body) }),
  patch: (
    id: string,
    body: {
      fullName?: string;
      email?: string;
      role?: string;
      isActive?: boolean;
    },
  ) => api<{ user: UserRow }>(`/api/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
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
export type Unit = {
  id: string;
  name: string;
  abrev: string;
  sortOrder?: number;
  isActive?: boolean;
  /** Step of + and − on Conteo: 1 or 0.5. */
  countStep?: number;
};
export type ProductHit = {
  id: string;
  name: string;
  unitBaseId?: string | null;
  unitAbrev?: string | null;
  /** Step of + and − on Conteo for the product's unit: 1 or 0.5. */
  unitCountStep?: number;
  unitName?: string | null;
  familyId?: string | null;
  familyName?: string | null;
  familyColorToken?: string | null;
  imgUrl?: string | null;
  /** ISO weekdays (1 = lunes ... 7 = domingo) on which the product is compulsory. */
  compulsoryDays?: number[];
  /** @deprecated Retired; the API no longer returns it (legacy Catálogo page only). */
  countFrequency?: 'daily' | 'weekly';
  countOrder?: number;
  minStock?: number;
  /** Optional maximum ("lo que cabe en tienda"); null when not set. */
  maxStock?: number | null;
  notes?: string | null;
  isActive?: boolean;
  hasMovements?: boolean;
  /** Admin list only: the preferred supplier, or null ("Sin proveedor"). */
  preferredSupplierId?: string | null;
  preferredSupplierName?: string | null;
};

export type PreferredSupplierItem = { productId: string; supplierId: string | null };

export type Employee = {
  id: string;
  name: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export type ColorToken = 'oliva' | 'azulejo' | 'teja' | 'sol' | 'harina';

export type Family = {
  id: string;
  name: string;
  colorToken: ColorToken | string;
  sortOrder: number;
  isActive: boolean;
};

export type Supplier = {
  id: string;
  name: string;
  contactName?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  website?: string | null;
  orderNotes?: string | null;
  isActive: boolean;
  productCount?: number;
  /** ISO weekdays 1 (lunes) to 7 (domingo). */
  deliveryDays?: number[];
  /** Antelación: days of notice, 0 to 7. */
  leadDays?: number;
  /** Hora límite, "HH:MM". */
  cutoffTime?: string;
  orderMethod?: 'portal' | 'email' | 'telefono' | 'whatsapp' | null;
  orderContact?: string | null;
  /** "Otras condiciones" (free text, e.g. "60 kg"). */
  minOrder?: string | null;
  /** "Pedido mínimo (€)": the supplier's minimum order in euros (an order condition, not a price). */
  minOrderEur?: number | null;
};

/** Per-supplier ordering settings (Ajustes, Proveedores), all optional. */
export type SupplierOrderSettings = {
  deliveryDays?: number[];
  leadDays?: number;
  cutoffTime?: string;
  orderMethod?: 'portal' | 'email' | 'telefono' | 'whatsapp' | null;
  orderContact?: string | null;
  minOrder?: string | null;
  /** "150" or "62,50" as typed; the API parses it. */
  minOrderEur?: string | number | null;
};

export type ProductSupplierLink = {
  id?: string;
  productId?: string;
  supplierId: string;
  supplierName?: string;
  purchaseFormat?: string | null;
  purchaseUnitId?: string | null;
  purchaseUnitAbrev?: string | null;
  conversionToBase: number;
  /** @deprecated Prices are not used; the API never returns one (legacy Catálogo page only). */
  price?: number | null;
  purchaseMultiple: number;
  isPreferred: boolean;
  supplierSku?: string | null;
};

export type Product = ProductHit & {
  suppliers?: ProductSupplierLink[];
};

export type AppSettings = {
  storeName: string;
  currency: string;
  defaultMinStock: number;
  allowedVideoHosts: string[];
  notifyEmails?: string[];
};

export type AppNotification = {
  id: string;
  kind: 'low_stock' | 'count_closed';
  title: string;
  body: string;
  readAt?: string | null;
  createdAt: string;
};

export const notificationsApi = {
  list: () => api<{ notifications: AppNotification[]; unread: number }>('/api/notifications'),
  markRead: (id: string) =>
    api<{ notification: AppNotification }>(`/api/notifications/${id}/read`, { method: 'POST', body: '{}' }),
  markAllRead: () => api<{ ok: boolean }>('/api/notifications/read-all', { method: 'POST', body: '{}' }),
};

export async function apiWithStatus<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
  } catch {
    throw new ApiError(MSG_NETWORK, 0);
  }
  const data = await parseJson<{ error?: string } & T>(res);
  if (!res.ok) {
    if (res.status >= 500) throw new ApiError(MSG_SERVER, res.status);
    const msg = (data as { error?: string }).error;
    throw new ApiError(msg && String(msg).trim() ? String(msg).trim() : MSG_SERVER, res.status);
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
  setPublished: (id: string, publish: boolean) =>
    api<{ guide: Guide }>(`/api/guides/${id}/publish`, {
      method: 'POST',
      body: JSON.stringify({ publish }),
    }),
  categories: () => api<{ categories: GuideCategory[] }>('/api/guides/categories'),
};

export const videosApi = {
  createFromUrl: (body: { url: string; title?: string }) =>
    api<{ video: GuideVideo }>('/api/videos', { method: 'POST', body: JSON.stringify(body) }),
};

function qs(params: Record<string, string | undefined | boolean | number>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === '' || v === false) continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const catalogueApi = {
  units: (params?: { q?: string; inactive?: boolean }) =>
    api<{ units: Unit[] }>(`/api/units${qs({ q: params?.q, inactive: params?.inactive ? '1' : undefined })}`),
  createUnit: (body: { name: string; abrev: string; sortOrder?: number; countStep?: number }) =>
    api<{ unit: Unit }>('/api/units', { method: 'POST', body: JSON.stringify(body) }),
  patchUnit: (
    id: string,
    body: Partial<{ name: string; abrev: string; sortOrder: number; isActive: boolean; countStep: number }>,
  ) =>
    api<{ unit: Unit }>(`/api/units/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteUnit: (id: string) => api<{ unit: Unit }>(`/api/units/${id}`, { method: 'DELETE' }),
  reorderUnits: (ids: string[]) =>
    api<{ units: Unit[] }>('/api/units/reorder', { method: 'PUT', body: JSON.stringify({ ids }) }),

  families: (params?: { q?: string; inactive?: boolean }) =>
    api<{ families: Family[] }>(
      `/api/families${qs({ q: params?.q, inactive: params?.inactive ? '1' : undefined })}`,
    ),
  createFamily: (body: { name: string; colorToken: string; sortOrder?: number }) =>
    api<{ family: Family }>('/api/families', { method: 'POST', body: JSON.stringify(body) }),
  patchFamily: (
    id: string,
    body: Partial<{ name: string; colorToken: string; sortOrder: number; isActive: boolean }>,
  ) => api<{ family: Family }>(`/api/families/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteFamily: (id: string) => api<{ family: Family }>(`/api/families/${id}`, { method: 'DELETE' }),
  reorderFamilies: (ids: string[]) =>
    api<{ families: Family[] }>('/api/families/reorder', { method: 'PUT', body: JSON.stringify({ ids }) }),

  suppliers: (params?: { q?: string; inactive?: boolean }) =>
    api<{ suppliers: Supplier[] }>(
      `/api/suppliers${qs({ q: params?.q, inactive: params?.inactive ? '1' : undefined })}`,
    ),
  getSupplier: (id: string) =>
    api<{ supplier: Supplier; products: { id: string; name: string; isActive: boolean; isPreferred: boolean }[] }>(
      `/api/suppliers/${id}`,
    ),
  createSupplier: (body: {
    name: string;
    contactName?: string | null;
    phone?: string | null;
    whatsapp?: string | null;
    email?: string | null;
    website?: string | null;
    orderNotes?: string | null;
  } & SupplierOrderSettings) => api<{ supplier: Supplier }>('/api/suppliers', { method: 'POST', body: JSON.stringify(body) }),
  patchSupplier: (
    id: string,
    body: Partial<{
      name: string;
      contactName: string | null;
      phone: string | null;
      whatsapp: string | null;
      email: string | null;
      website: string | null;
      orderNotes: string | null;
      isActive: boolean;
    } & SupplierOrderSettings>,
  ) => api<{ supplier: Supplier }>(`/api/suppliers/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteSupplier: (id: string) =>
    api<{ supplier: Supplier }>(`/api/suppliers/${id}`, { method: 'DELETE' }),
  mergeSupplier: (id: string, intoSupplierId: string) =>
    api<{ supplier: Supplier; intoSupplier: Supplier; moved: number; skipped: number }>(
      `/api/suppliers/${id}/merge`,
      { method: 'POST', body: JSON.stringify({ intoSupplierId }) },
    ),

  products: (params?: { q?: string; familyId?: string; inactive?: boolean; limit?: number } | string) => {
    if (typeof params === 'string' || params === undefined) {
      const q = typeof params === 'string' ? params : undefined;
      return api<{ products: ProductHit[] }>(`/api/products${qs({ q })}`);
    }
    return api<{ products: Product[] }>(
      `/api/products${qs({
        q: params.q,
        familyId: params.familyId,
        inactive: params.inactive ? '1' : undefined,
        limit: params.limit,
      })}`,
    );
  },
  getProduct: (id: string) => api<{ product: Product }>(`/api/products/${id}`),
  createProduct: (body: Record<string, unknown>) =>
    api<{ product: Product }>('/api/products', { method: 'POST', body: JSON.stringify(body) }),
  saveProduct: (id: string, body: Record<string, unknown>) =>
    api<{ product: Product }>(`/api/products/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  patchProduct: (id: string, body: Record<string, unknown>) =>
    api<{ product: Product }>(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteProduct: (id: string) => api<{ product: Product }>(`/api/products/${id}`, { method: 'DELETE' }),
  /** Bulk "Días obligatorios…"; `items` restores per-product values (undo). Returns previous values. */
  setPreferredSupplier: (
    body:
      | { productIds: string[]; supplierId: string }
      | { items: PreferredSupplierItem[]; removeLinks?: { productId: string; supplierId: string }[] },
  ) =>
    api<{
      updated: number;
      previous: PreferredSupplierItem[];
      created: { productId: string; supplierId: string }[];
    }>('/api/products/preferred-supplier', { method: 'POST', body: JSON.stringify(body) }),
  setCompulsoryDays: (
    body:
      | { productIds: string[]; compulsoryDays: number[] }
      | { items: { productId: string; compulsoryDays: number[] }[] },
  ) =>
    api<{ updated: number; previous: { productId: string; compulsoryDays: number[] }[] }>(
      '/api/products/compulsory-days',
      { method: 'POST', body: JSON.stringify(body) },
    ),
  reorderProducts: (ids: string[]) =>
    api<{ ok: boolean; count: number }>('/api/products/order', {
      method: 'PUT',
      body: JSON.stringify({ ids }),
    }),
  uploadProductPhoto: async (file: File) => {
    const body = new FormData();
    body.append('photo', file);
    const res = await fetch(`${base}/api/products/photo`, {
      method: 'POST',
      credentials: 'include',
      body,
    });
    const data = await parseJson<{ error?: string; imgUrl?: string }>(res);
    if (!res.ok) throw new Error(data.error || res.statusText);
    return data as { imgUrl: string; publicId?: string };
  },
};

export const employeesApi = {
  list: (params?: { inactive?: boolean }) =>
    api<{ employees: Employee[] }>(
      `/api/employees${qs({ inactive: params?.inactive ? '1' : undefined })}`,
    ),
  create: (body: { name: string }) =>
    api<{ employee: Employee }>('/api/employees', { method: 'POST', body: JSON.stringify(body) }),
  patch: (id: string, body: Partial<{ name: string; isActive: boolean }>) =>
    api<{ employee: Employee }>(`/api/employees/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
};

/** ISO weekday "1" (lunes) to "7" (domingo): "HH:MM" Madrid time, or null for "Sin email". */
/** Send times per ISO weekday "1" (lunes) to "7" (domingo): sorted "HH:MM", at most 24; [] = Sin email. */
export type DailyEmailSlots = Record<string, string[]>;

export type DailyEmailSettings = {
  enabled: boolean;
  recipients: string[];
  slots: DailyEmailSlots;
};

export type DailyEmailEnvio = {
  id: string;
  kind: 'count_summary' | 'count_correction' | 'no_count' | string;
  /** unchanged: "Sin cambios", a send time with nothing new since the day's previous email. */
  status: 'sent' | 'skipped' | 'failed' | 'unchanged';
  /** hora | tarde | correccion | sin_conteo | sin_cambios (a_la_hora on older rows) */
  reason: string | null;
  recipients: string[];
  subject: string;
  createdAt: string;
  /** When the email was built (the cron's time). */
  builtAt: string;
  day: string | null;
};

export type DailyEmailSnapshot = {
  id: string;
  status: DailyEmailEnvio['status'];
  createdAt: string;
  snapshot: {
    subject: string;
    recipients: string[];
    builtAt: string;
    html: string;
    text: string;
    kind: string;
    reason: string | null;
  };
};

export type PanelStatus = 'en_rotura' | 'casi_minimo' | 'encima_maximo' | 'ok';

export type PanelFigure = {
  status: Exclude<PanelStatus, 'ok'>;
  title: string;
  count: number;
  names: string[];
  more: number;
  explanation: string;
};

export type PanelEstadoRow = {
  productId: string;
  name: string;
  status: PanelStatus;
  statusText: string;
  stockText: string;
  minText: string;
  maxText: string;
  supplierName: string;
  inusual: string | null;
};

export type PanelHecho = { id: string; doneByName: string; doneAt: string; deliveryDate: string; text?: string };

export type PanelOrderRow = {
  productId: string;
  name: string;
  status: PanelStatus;
  /** The minimum (0 without one). */
  min: number;
  stockText: string;
  minText: string;
  usePerDayText: string | null;
  countedOn: string | null;
  sugeridoText: string;
};

export type PanelSupplierBase = {
  supplierId: string;
  name: string;
  lastHechoText: string | null;
  /** Control de stock header, right: "Último Hecho: Marc, lunes 7". */
  lastHechoShort: string | null;
  deadline: string | null;
  deadlineText: string | null;
  howText: string | null;
  /** "Pedir como muy tarde los domingos a las 11:00. Entrega los martes." (null without Días de reparto) */
  ruleText: string | null;
  /** "Por email. Pedido mínimo: 150 €. Otras condiciones: 3 bandejas." */
  conditionsText: string | null;
};

export type PanelPendingSupplier = PanelSupplierBase & { rows: PanelOrderRow[] };
export type PanelDoneSupplier = PanelSupplierBase & { hecho: PanelHecho; canUndo: boolean };
export type PanelIdleSupplier = PanelSupplierBase & { whenText: string };

export type PanelRecepcionRow = {
  /** Día: the expected delivery day of the Hecho, or the count that saw the rise. */
  day: string;
  dayText: string;
  supplierName: string;
  kind: 'recibido' | 'no_ha_llegado' | 'sin_pedido';
  /** "Pedido marcado", "Sin pedido marcado" or "No ha llegado". */
  estado: string;
  /** "Croissant de 4 a 28 ud, Tomate de 7 a 8 kg", "+N" when long, or "Nada ha subido". */
  productsText: string;
};

export type PanelTrendRow = {
  productId: string;
  name: string;
  nowPerDay: number | null;
  beforePerDay: number;
  nowText: string;
  beforeText: string;
  change: number;
  changeText: string;
  /** Change of 10 % or more: shown before "Ver todos". */
  shown: boolean;
};

/** Tendencias, "Productos más veces en rotura": days in rotura of the counted days, last 4 weeks. */
export type PanelRoturaRow = { productId: string; name: string; days: number; total: number; text: string };

/** Tendencias, "Uso por día de la semana": average use Lun to Dom (index 0 = lunes); null without data. */
export type PanelUsoSemanaRow = {
  productId: string;
  name: string;
  unit: string;
  values: (number | null)[];
  texts: string[];
  /** The busiest weekday (tinted), or null. */
  peakIndex: number | null;
};

export type PanelCalendarCell = { day: string; entrega: boolean; pedir: string | null };

export type PanelCalendario = {
  /** By weekday: short "Lun" … "Dom", long "Lunes" … "Domingo" (no dates). */
  days: { day: string; short: string; long: string }[];
  /** Reglas: "WhatsApp, mínimo 150 €", or "Sin reglas". */
  rows: { supplierId: string; name: string; reglas: string; cells: PanelCalendarCell[] }[];
  sinDias: number;
};

export type PanelRegistroRow = { day: string; dayText: string; sent: boolean; timeText: string; byText: string };
export type PanelRegistro = { rows: PanelRegistroRow[]; nextBefore: string | null };

export type Panel = {
  generatedAt: string;
  warning: { reason: string; text: string } | null;
  summary: { countText: string; emailText: string | null };
  figures: PanelFigure[];
  estado: { rows: PanelEstadoRow[]; correctCount: number; footText: string | null };
  pedidos: {
    pending: PanelPendingSupplier[];
    done: PanelDoneSupplier[];
    /** Suppliers with products, Días de reparto and nothing to order. */
    idle: PanelIdleSupplier[];
    /** Suppliers with products but no Días de reparto (folded into one line). */
    sinDias: number;
    sinProveedor: { enRotura: number };
  };
  recepcion: PanelRecepcionRow[];
  tendencias: PanelTrendRow[];
  rotura: PanelRoturaRow[];
  usoSemana: PanelUsoSemanaRow[];
  calendario: PanelCalendario;
  registro: PanelRegistro;
};

export const panelApi = {
  get: () => api<{ panel: Panel }>('/api/panel'),
  registro: (before: string) =>
    api<{ registro: PanelRegistro }>(`/api/panel/registro?before=${encodeURIComponent(before)}`),
  hecho: (supplierId: string) =>
    api<{ hecho: { id: string; deliveryDate: string } }>(`/api/panel/suppliers/${supplierId}/hecho`, {
      method: 'POST',
      body: '{}',
    }),
  deshacer: (hechoId: string) => api<{ ok: true }>(`/api/panel/hecho/${hechoId}`, { method: 'DELETE' }),
};

export const dailyEmailApi = {
  get: () => api<{ dailyEmail: DailyEmailSettings }>('/api/settings/daily-email'),
  save: (body: DailyEmailSettings) =>
    api<{ dailyEmail: DailyEmailSettings }>('/api/settings/daily-email', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  envios: () => api<{ envios: DailyEmailEnvio[] }>('/api/settings/daily-email/envios'),
  envio: (id: string) =>
    api<{ envio: DailyEmailSnapshot }>(`/api/settings/daily-email/envios/${encodeURIComponent(id)}`),
};

export const conteosApi = {
  get: () => api<{ conteos: ConteosSettings }>('/api/settings/conteos'),
  save: (body: ConteosSettings) =>
    api<{ conteos: ConteosSettings }>('/api/settings/conteos', { method: 'PUT', body: JSON.stringify(body) }),
};

export const settingsApi = {
  get: () => api<{ settings: AppSettings }>('/api/settings'),
  patch: (body: Partial<AppSettings> & { storeName?: string; allowedVideoHosts?: string[] }) =>
    api<{ settings: AppSettings }>('/api/settings', { method: 'PATCH', body: JSON.stringify(body) }),
};

/** Shared rule: lib/stockLevel.ts (frontend) and services/stockLevel.js (API). */
export type StockStatus = 'en_rotura' | 'casi_minimo' | 'encima_maximo' | 'ok';

export type StockProduct = {
  id: string;
  name: string;
  familyId?: string | null;
  familyName?: string | null;
  familyColorToken?: string | null;
  unitBaseId?: string | null;
  unitName?: string | null;
  unitAbrev?: string | null;
  /** Step of + and − on Conteo for the product's unit: 1 or 0.5. */
  unitCountStep?: number;
  minStock: number;
  /** Optional maximum ("lo que cabe en tienda"); null when not set. */
  maxStock?: number | null;
  imgUrl?: string | null;
  /** ISO weekdays (1 = lunes ... 7 = domingo) on which the product is compulsory. */
  compulsoryDays?: number[];
  countOrder?: number;
  quantity: number;
  lastCountedQty?: number | null;
  lastCountedAt?: string | null;
  lastMovementAt?: string | null;
  status: StockStatus;
  preferredPurchaseFormat?: string | null;
  preferredSupplierId?: string | null;
  preferredSupplierName?: string | null;
};

export type StockMovement = {
  id: string;
  productId: string;
  quantity: number;
  type: string;
  reason?: string | null;
  refType?: string | null;
  refId?: string | null;
  occurredAt: string;
  createdAt?: string;
};

export type CountSession = {
  id: string;
  status: 'abierto' | 'cerrado' | 'cancelado' | 'abandonado';
  startedAt: string;
  closedAt?: string | null;
  notes?: string | null;
  startedBy?: string | null;
  closedBy?: string | null;
  startedByName?: string | null;
  closedByName?: string | null;
  lineCount?: number;
  belowMinCount?: number;
  correctionCount?: number;
  submittedAt?: string | null;
  emailDueAt?: string | null;
  /** When the count was first sent; a correction moves submittedAt, never this. */
  firstSubmittedAt?: string | null;
  revision?: number;
  countedByName?: string | null;
  countedByEmployeeId?: string | null;
  /** Optional products saved in this count (snapshot); null for counts before compulsory days. */
  optionalCount?: number | null;
  /** Open session only: Madrid day of the session (YYYY-MM-DD). */
  sessionDate?: string;
  /** Open session only: started on an earlier Madrid day than today. */
  isPreviousDay?: boolean;
  /** Open session only: products due on the session's day, and how many are confirmed. */
  dueCount?: number;
  reviewedCount?: number;
  /** Open session that was sent and reopened: corrections not sent yet. */
  unsentCorrections?: UnsentCorrection[];
  /** Two counts a day: 'mediodia' or 'noche'; null on one-count days. */
  turno?: Turno | null;
  /** Open session only: midday with "Solo en el conteo de noche", every product optional. */
  allOptional?: boolean;
};

export type Turno = 'mediodia' | 'noche';

export type SentTurn = {
  id: string;
  turno: Turno;
  countedByName: string | null;
  submittedAt: string;
  closedAt: string | null;
  startedAt: string;
};

/** Today's counts for the Conteo cards (GET /api/stock/counts/today). */
export type CountsToday = {
  twoCounts: boolean;
  mediodiaDesde: string;
  nocheDesde: string;
  obligatoriosMediodia: boolean;
  sent: SentTurn[];
};

/** Admin, Conteos. */
export type ConteosSettings = {
  enabled: boolean;
  mediodiaDesde: string;
  nocheDesde: string;
  /** ISO weekdays, 1 lunes to 7 domingo. */
  dias: number[];
  obligatoriosMediodia: boolean;
};

export type UnsentCorrection = {
  productId: string;
  productName: string;
  unitAbrev?: string | null;
  sentQty: number;
  newQty: number;
};

/** Correction dropped when a reopened count was closed back as sent ("Correcciones no enviadas"). */
export type DiscardedCorrection = {
  id: string;
  productId: string;
  productName: string;
  unitAbrev?: string | null;
  sentQty: number;
  discardedQty: number;
  appliedAt?: string | null;
  createdAt?: string;
};

export type CountLine = {
  id?: string;
  productId: string;
  productName?: string;
  familyId?: string | null;
  familyName?: string | null;
  unitAbrev?: string | null;
  minStock?: number;
  maxStock?: number | null;
  countedQty: number;
  expectedQty?: number;
  diff?: number;
  note?: string | null;
  countedAt?: string;
  reviewed?: boolean;
  reviewedAt?: string | null;
  reopenedAt?: string | null;
  /** Compulsory per the snapshot taken when the count was sent; null while open or for older counts. */
  compulsory?: boolean | null;
};

export type CountCorrection = {
  id: string;
  productId: string;
  productName?: string;
  unitAbrev?: string | null;
  oldQty: number;
  newQty: number;
  employeeName?: string | null;
  createdAt?: string;
};

export const stockApi = {
  list: (params?: { q?: string; familyId?: string }) =>
    api<{ products: StockProduct[] }>(
      `/api/stock${qs({ q: params?.q, familyId: params?.familyId })}`,
    ),
  movements: (productId: string, params?: { limit?: number; offset?: number }) =>
    api<{ product: { id: string; name: string }; quantity: number; movements: StockMovement[] }>(
      `/api/stock/${productId}/movements${qs({ limit: params?.limit, offset: params?.offset })}`,
    ),
  merma: (body: { productId: string; quantity: number; reason: string; reasonText?: string }) =>
    api<{ movement: StockMovement; quantity: number }>('/api/stock/merma', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createMovement: (body: {
    productId: string;
    type: 'inicial' | 'entrada' | 'salida_manual';
    quantity: number;
    reason: string;
  }) =>
    api<{ movement: StockMovement; quantity: number }>('/api/stock/movements', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  openSession: () =>
    api<{ session: CountSession | null }>('/api/stock/counts/sessions/open'),
  listSessions: (status?: string) =>
    api<{ sessions: CountSession[] }>(
      `/api/stock/counts/sessions${qs({ status })}`,
    ),
  getSession: (id: string) =>
    api<{
      session: CountSession;
      lines: CountLine[];
      corrections?: CountCorrection[];
      discardedCorrections?: DiscardedCorrection[];
    }>(
      `/api/stock/counts/sessions/${id}`,
    ),
  startSession: (notes?: string, turno?: Turno | null) =>
    api<{ session: CountSession }>('/api/stock/counts/sessions', {
      method: 'POST',
      body: JSON.stringify({ notes: notes || null, ...(turno ? { turno } : {}) }),
    }),
  today: () => api<{ today: CountsToday }>('/api/stock/counts/today'),
  saveLine: (
    sessionId: string,
    body: { productId: string; countedQty: number; note?: string; reviewed?: boolean },
  ) =>
    api<{ line: CountLine }>(`/api/stock/counts/sessions/${sessionId}/lines`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  closeSession: (id: string, body?: { frequency?: 'daily' | 'weekly' | 'all'; allowPartial?: boolean }) =>
    api<{ sessionId: string; movements: StockMovement[] }>(`/api/stock/counts/sessions/${id}/close`, {
      method: 'POST',
      body: JSON.stringify(body || {}),
    }),
  submitSession: (id: string, body: { employeeId: string }) =>
    api<{
      session: CountSession;
      movements: StockMovement[];
      corrections: Array<{ productId: string; oldQty: number; newQty: number; employeeName?: string }>;
      firstSubmit: boolean;
    }>(`/api/stock/counts/sessions/${id}/submit`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  /** "Empezar el conteo de hoy": closes an old open session as abandonado and starts today's. */
  abandonSession: (id: string, discardCorrections = false) =>
    api<{ previous: CountSession; discarded: UnsentCorrection[]; session: CountSession }>(
      `/api/stock/counts/sessions/${id}/abandon`,
      { method: 'POST', body: JSON.stringify({ discardCorrections }) },
    ),
  /** Admin: apply a correction that was discarded when the count was closed back as sent. */
  applyDiscardedCorrection: (sessionId: string, correctionId: string) =>
    api<{ correction: CountCorrection }>(
      `/api/stock/counts/sessions/${sessionId}/discarded-corrections/${correctionId}/apply`,
      { method: 'POST', body: '{}' },
    ),
  reopenSession: (id: string) =>
    api<{ session: CountSession }>(`/api/stock/counts/sessions/${id}/reopen`, {
      method: 'POST',
      body: '{}',
    }),
  cancelSession: (id: string) =>
    api<{ session: CountSession }>(`/api/stock/counts/sessions/${id}/cancel`, {
      method: 'POST',
      body: '{}',
    }),
};

export const exportsApi = {
  countsXlsx: async (body: { desde: string; hasta: string }) => {
    const res = await fetch(`${base}/api/exports/counts.xlsx`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      let message = res.statusText;
      try {
        const data = (await res.json()) as { error?: string };
        if (data.error) message = data.error;
      } catch {
        // binary error body
      }
      throw new Error(message || 'No se pudo exportar');
    }
    const disposition = res.headers.get('Content-Disposition') || '';
    // Prefer the UTF-8 name ("Solana conteos 1 a 30 nov 2026.xlsx").
    const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
    const plain = /filename="?([^";]+)"?/i.exec(disposition);
    const filename = utf8 ? decodeURIComponent(utf8[1]) : plain?.[1] || 'Solana conteos.xlsx';
    const blob = await res.blob();
    return { blob, filename };
  },
  preview: (q: { desde: string; hasta: string }) =>
    api<{ preview: ExportPreview }>(
      `/api/exports/preview?desde=${encodeURIComponent(q.desde)}&hasta=${encodeURIComponent(q.hasta)}`,
    ),
};

/** What the Excel file for a period will hold (Ajustes, Exportar a Excel). */
export type ExportPreview = {
  desde: string;
  hasta: string;
  fileName: string;
  /** Por producto: one column per day (up to 31 days), week (up to 6 months) or month. */
  mode: 'day' | 'week' | 'month';
  days: number;
  counts: number;
  sentDays: number;
  products: number;
  columns: number;
};

export type OrderLevel = 'critico' | 'bajo' | 'ok';

export type ResumenLine = {
  productId: string;
  productName: string;
  unitAbrev?: string | null;
  registrado: number;
  /** Start of the count the registered value comes from (may be older than the last count). */
  registeredAt?: string | null;
  minStock: number;
  /** Gap in count units (mínimo − registrado). */
  shortfallBase: number;
  /** Packs suggested to order. */
  faltan: number;
  purchaseFormat?: string | null;
  conversionToBase?: number | null;
};

export type ResumenBlock = {
  supplier: {
    id: string | null;
    name: string;
    contactName?: string | null;
    phone?: string | null;
    whatsapp?: string | null;
    email?: string | null;
  };
  lines: ResumenLine[];
};

export type OrderResumen = {
  sessionId: string | null;
  closedAt: string | null;
  blocks: ResumenBlock[];
};

/** @deprecated Legacy plan types; UI uses OrderResumen. */
export type PlanLine = {
  linkId: string;
  productId: string;
  productName: string;
  imgUrl?: string | null;
  unitAbrev?: string | null;
  quantity: number;
  minStock: number;
  level: OrderLevel;
  supplierSku?: string | null;
  purchaseFormat?: string | null;
  /** Prices are not used: always null. */
  price: number | null;
  conversionToBase: number;
  purchaseMultiple: number;
  shortfallBase: number;
  suggestedQty: number;
};

/** @deprecated Legacy plan types; UI uses OrderResumen. */
export type PlanBlock = {
  supplier: {
    id: string;
    name: string;
    contactName?: string | null;
    phone?: string | null;
    email?: string | null;
    orderNotes?: string | null;
  };
  lines: PlanLine[];
};

export type PurchaseOrderLine = {
  id: string;
  productId: string;
  productName: string;
  supplierSku?: string | null;
  purchaseFormat?: string | null;
  quantity: number;
  unitPrice: number;
  conversionToBase: number;
  subtotal: number;
};

export type PurchaseOrder = {
  id: string;
  supplierId: string;
  supplierName: string;
  supplierEmail?: string | null;
  status: 'enviado' | 'recibido' | 'cancelado';
  notes?: string | null;
  total: number;
  sentAt: string;
  receivedAt?: string | null;
  cancelledAt?: string | null;
  lineCount: number;
  lines?: PurchaseOrderLine[];
};

export const ordersApi = {
  resumen: () => api<OrderResumen>('/api/orders/resumen'),
  /** @deprecated Prefer resumen. */
  plan: () => api<{ blocks: PlanBlock[] }>('/api/orders/plan'),
  list: () => api<{ orders: PurchaseOrder[] }>('/api/orders'),
  get: (id: string) => api<{ order: PurchaseOrder }>(`/api/orders/${id}`),
};
