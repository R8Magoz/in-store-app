# SOLANA Stock Pro — Sprint acceso (usuarios y roles)

Monorepo con **API Node/Express + PostgreSQL** (sesiones en BD, Argon2id, auditoría) y **frontend Vite + React** con identidad visual SOLANA.

## Alcance

Stock + recetas/guías con vídeo; fichaje fuera de alcance.

## Requisitos

- Node.js 20+
- PostgreSQL 14+

## Setup mínimo

1. **Base de datos**

```bash
createdb solana_stock
```

2. **Backend**

```bash
cd backend
cp .env.example .env
# Edita .env: DATABASE_URL, SESSION_SECRET (≥32 chars), INITIAL_ADMIN_PASSWORD (≥10 chars)
npm install
npm run migrate
npm run seed
npm run dev
```

3. **Frontend** (otra terminal)

```bash
cd frontend
npm install
npm run dev
```

Abre `http://localhost:5173`. El proxy de Vite reenvía `/api` a `http://localhost:4000`, así la cookie de sesión es **same-site** con el origen del front en desarrollo.

## Producción (resumen)

- Sirve el frontend build detrás del mismo dominio que la API, o configura `CORS_ORIGIN` y `VITE_API_BASE` apuntando al origen público de la API.
- `COOKIE_SECURE=true` y HTTPS obligatorio.
- `TRUST_PROXY=true` si hay reverse proxy.

## Variables de entorno

| Variable | Dónde | Descripción |
|----------|--------|-------------|
| `DATABASE_URL` | backend | Cadena PostgreSQL |
| `SESSION_SECRET` | backend | Secreto firmado de sesión (≥32 caracteres) |
| `CORS_ORIGIN` | backend | Origen permitido del navegador |
| `PORT` | backend | Puerto API (default 4000) |
| `NODE_ENV` | backend | `production` en prod |
| `COOKIE_SECURE` | backend | `true` si solo HTTPS |
| `TRUST_PROXY` | backend | `true` detrás de nginx/traefik |
| `INITIAL_ADMIN_EMAIL` | backend | Email sembrado (default `r8magoz@gmail.com`) |
| `INITIAL_ADMIN_PASSWORD` | backend | Contraseña temporal del seed (≥10) |
| `VITE_API_BASE` | frontend | URL base de la API si no usas proxy (ej. prod) |

`INITIAL_SUPER_ADMIN_EMAIL` / `INITIAL_SUPER_ADMIN_PASSWORD` siguen admitidos como alias deprecados (aviso en consola).

## Arquitectura

- **Sesión**: `express-session` + `connect-pg-simple` → tabla `session`, cookie `solana.sid` (HttpOnly, SameSite=Lax).
- **Autorización**: cada ruta protegida carga el usuario desde PostgreSQL (`requireAuth`); reglas por rol en rutas y servicios.
- **Contraseñas**: Argon2id; primer acceso con `password_reset_required` fuerza pantalla de cambio.
- **Auditoría**: tabla `audit_logs` con acciones de login, usuarios, contraseñas y roles.
- **Usuarios (API)**: `GET/POST/PATCH /api/users`, `POST /api/users/:id/reset-password` — solo `admin` (`requireAdmin`). El admin gestiona todas las cuentas. Invariante: siempre ≥1 admin activo; desactivar/degradar el último admin o a uno mismo → 409. Campos: `fullName`, `email`, `role`, `isActive`, contraseña inicial en alta o reset temporal.
- **Frontend Admin**: rutas bajo `/admin` con layout compartido; **Usuarios** (`/admin/usuarios`) lista en tarjetas/filas SOLANA, modal de alta/edición, integración con la API anterior. El portal de usuario vive en `/tienda`.

## Roles

- `admin`: gestión total de usuarios y panel admin.
- `user`: portal tienda (`/tienda`); la API de usuarios devuelve 403.
