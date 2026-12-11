# SOLANA Stock Pro — Sprint acceso (usuarios y roles)

Monorepo con **API Node/Express + PostgreSQL** (sesiones en BD, Argon2id, auditoría) y **frontend Vite + React** con identidad visual SOLANA.

## Alcance

Stock (niveles, conteos, mermas y pedidos a proveedor) y recetas/guías con vídeo. El fichaje —entrada y salida de turno— queda fuera: esta app no registra horarios.

## Requisitos

- Node 24 LTS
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
npm run bootstrap-admin   # crea el admin solo si no existe
npm run seed              # solo si el catálogo está vacío (menú v4 insert-only)
npm run dev
```

**El seed nunca se ejecuta automáticamente; los datos en vivo solo se editan en la app.** En despliegues, `startCommand` hace `migrate && bootstrap-admin && start` (sin seed). Para rellenar filas faltantes sin tocar las existentes: `npm run seed -- --force-insert-missing`.

3. **Frontend** (otra terminal)

```bash
cd frontend
npm install
npm run dev
```

Abre `http://localhost:5173`. El proxy de Vite reenvía `/api` a `http://localhost:4000`, así la cookie de sesión es **same-site** con el origen del front en desarrollo.

## Despliegue de prueba (gratis)

Staging gratuito en las cuentas de Marc: **frontend en Cloudflare Pages**, **API + Postgres en Render Free**. No uses planes de pago en `render.yaml` (comentario FREE TIER ONLY).

**Límites:** la web de Render se duerme tras ~15 min de inactividad (arranque en frío hasta ~1 min). La base **free caduca a los 30 días** (+14 de gracia). Contraseña **`0000`** (solo cuentas de tablet tienda creadas sin contraseña en modo prueba, `AUTH_TEST_MODE=true`): solo datos inventados.

### 1) Render Blueprint (API + DB)

1. Abre [Render Dashboard](https://dashboard.render.com/) → **New** → **Blueprint**.
2. Conecta el repo `R8Magoz/test1` (o `in-store-app`) y selecciona la rama con el `render.yaml` en la **raíz del repo**.
3. Apply. Se crean `solana-stock-db` (Postgres 16, free) y `solana-stock-api` (Node free, `rootDir` = `solana-stock-pro/backend`).
4. Espera el primer deploy (`migrate && bootstrap-admin && start`). El seed **no** corre al arrancar. Si la base está vacía y necesitas el menú v4, ejecuta `npm run seed` una vez en un shell del servicio (o `npm run seed -- --force-insert-missing`). Health: `https://<servicio>.onrender.com/api/health` → `{ ok, db, testMode }`.
5. En el servicio web → **Environment**, copia el valor generado de **`PROXY_SHARED_SECRET`** (lo necesitas en Pages). Anota también la URL pública del servicio = `API_ORIGIN`.

Variables ya definidas en el Blueprint (no hace falta inventarlas):

| Key | Origen |
|-----|--------|
| `DATABASE_URL` | fromDatabase connectionString |
| `SESSION_SECRET` | generateValue |
| `PROXY_SHARED_SECRET` | generateValue → **copiar a Pages** |
| `NODE_ENV` | `staging` |
| `AUTH_TEST_MODE` | `true` |
| `COOKIE_SECURE` / `TRUST_PROXY` | `true` |
| `CORS_ORIGIN` | `https://solana-stock.pages.dev` |
| `INITIAL_ADMIN_EMAIL` | `sync: false`: **lo pones tú** (ver abajo) |
| `INITIAL_ADMIN_PASSWORD` | `sync: false`: **lo pones tú** (ver abajo) |

**Admin inicial (secretos).** El repo no guarda ni el email ni la contraseña del admin. En Render, servicio `solana-stock-api` → **Environment** → **Add Environment Variable**, añade `INITIAL_ADMIN_EMAIL` y `INITIAL_ADMIN_PASSWORD` (contraseña temporal, mínimo 10 caracteres fuera del modo prueba) y guarda. Al crear el Blueprint por primera vez, Render los pide en pantalla. `bootstrap-admin` solo crea el admin si ese email no existe; si faltan las dos variables y ya hay un admin, el arranque sigue sin cambios. Después del primer acceso, cambia la contraseña en la app.

### 2) Cloudflare Pages (frontend + proxy `/api`)

1. [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Pages** → conectar el mismo repo.
2. Ajustes de build:
   - **Root directory:** `solana-stock-pro/frontend`
   - **Build command:** `npm ci && npm run build`
   - **Build output directory:** `dist`
   - **Functions** viven en `functions/` (proxy `api/[[path]].ts`); no configures `VITE_API_BASE`.
3. **Custom domain / project name** para que la URL sea `https://solana-stock.pages.dev` (o actualiza `CORS_ORIGIN` en Render si usas otro hostname).
4. **Settings → Environment variables** (Production):

| Variable | Valor |
|----------|--------|
| `API_ORIGIN` | `https://<solana-stock-api>.onrender.com` (sin `/api` final) |
| `PROXY_SHARED_SECRET` | el mismo valor que en Render |

5. Redeploy Pages. Abre `https://solana-stock.pages.dev`: si el API está dormido verás *Despertando el servidor…*; luego entra con el email y la contraseña que pusiste en `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD`.

### 3) Caducidad de la DB (30 días) — recrear

1. En Render: borra el database `solana-stock-db` (y, si hace falta, el servicio web).
2. Vuelve a sincronizar el **Blueprint** (o New Blueprint otra vez) → se crea DB + servicio nuevos.
3. El `startCommand` vuelve a ejecutar `migrate && bootstrap-admin` (admin solo si no existe). El catálogo **no** se siembra solo: en base nueva corre `npm run seed` una vez a mano.
4. Actualiza `API_ORIGIN` en Pages si la URL del servicio cambió; el `PROXY_SHARED_SECRET` regenerado hay que copiarlo de nuevo.

### Producción (resumen)

- Sirve el frontend build detrás del mismo dominio que la API, o configura `CORS_ORIGIN` y (solo si no hay proxy same-origin) `VITE_API_BASE`.
- `COOKIE_SECURE=true` y HTTPS obligatorio.
- `TRUST_PROXY=true` si hay reverse proxy.
- **Staging:** deja `VITE_API_BASE` vacío; el Pages Function hace de proxy.

## Lista de productos aprobada (diciembre 2026): aplicar en Render desde Windows

El script `scripts/apply-catalogue-2026-12.mjs` cambia el catálogo de la base de Render (desactiva, renombra y crea productos, familias, proveedores y días obligatorios). Por defecto **solo simula**: lee la base, imprime una tabla con todos los cambios y no escribe nada. Con `--apply` hace todos los cambios en una sola transacción: si algo falla, no cambia nada. Se puede repetir sin riesgo: la segunda vez dice «ningún cambio: ya aplicado».

1. **Node 24 LTS.** En PowerShell, `node -v` debe mostrar `v24...`. Si no, instala Node 24 LTS desde nodejs.org.
2. **Código actualizado y desplegado.** En la carpeta del repo, con los PR ya fusionados: `git checkout main` y `git pull`. Espera a que Render haya desplegado `main`: al arrancar aplica la migración 026 (precio opcional), que el script necesita para borrar los precios. Sin ella, la simulación lo avisa en «Notas» y `--apply` se niega a escribir.
3. **Carpeta correcta.** Abre PowerShell en la carpeta `solana-stock-pro` (la que tiene `package.json` y la carpeta `scripts`), por ejemplo:
   ```powershell
   cd C:\Users\TU_USUARIO\in-store-app\solana-stock-pro
   ```
4. **Dependencias (solo la primera vez).** El script usa `pg` y `dotenv` de esta carpeta (`solana-stock-pro`), así que el `npm ci` va aquí; no hace falta en `backend`:
   ```powershell
   npm ci
   ```
5. **URL de la base.** En Render: Dashboard, base `solana-stock-db`, botón **Connect**, **External Database URL**, copiar. No uses la Internal: solo funciona dentro de Render.
6. **Variable en esta ventana de PowerShell** (solo dura mientras la ventana está abierta). Render exige SSL para conexiones desde fuera: añade `?sslmode=require` al final de la URL (o `&sslmode=require` si la URL ya tiene un `?`):
   ```powershell
   $env:DATABASE_URL = "postgresql://USUARIO:CLAVE@HOST.frankfurt-postgres.render.com/BASE?sslmode=require"
   ```
   Pega la URL copiada en lugar del ejemplo. No la pegues en chats, issues ni commits. Si `backend\.env` tiene otra `DATABASE_URL`, manda la de la ventana.
7. **Simulación (no escribe nada):**
   ```powershell
   node scripts/apply-catalogue-2026-12.mjs | Tee-Object -FilePath catalogo-simulacion.txt
   ```
   Comprueba:
   - la línea `Base de datos:` muestra el host de Render (`...render.com`), no `127.0.0.1` ni `localhost`;
   - la tabla de cambios (renombrados, desactivados, creados, días obligatorios);
   - la línea `Activos después: 72 (esperado 72). Obligatorios a diario: 28 (esperado 28). Borrados: 0`;
   - la línea `Precios borrados: N` (la app no usa precios: todos los precios de proveedor quedan vacíos);
   - las «Notas» al final, si hay.
8. **Aplicar** (solo si la simulación es correcta):
   ```powershell
   node scripts/apply-catalogue-2026-12.mjs --apply
   ```
   Al final debe decir `Aplicado.`
9. **Comprobar.** Vuelve a lanzar la simulación del paso 7: debe decir `ningún cambio: ya aplicado`. En la app, Ajustes, Productos: 72 activos.
10. **Cerrar.** Borra la variable y cierra la ventana:
    ```powershell
    Remove-Item Env:DATABASE_URL
    ```

Si algo falla:
- `DATABASE_URL es obligatorio`: la variable no está en esta ventana; repite el paso 6.
- Errores de SSL o de certificado: falta `sslmode=require` en la URL.
- `ECONNREFUSED`, `ENOTFOUND` o tiempo de espera: es la URL Internal o la base está suspendida; usa la External y revisa en Render que la base esté activa.
- `Cannot find module 'pg'`: no estás en `solana-stock-pro` o falta el paso 4.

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
| `INITIAL_ADMIN_EMAIL` | backend | Email del admin inicial. Sin valor por defecto; en Render, secreto (`sync: false`) |
| `INITIAL_ADMIN_PASSWORD` | backend | Contraseña temporal del admin inicial (≥10; ≥4 en modo prueba). Sin valor por defecto; en Render, secreto (`sync: false`) |
| `AUTH_TEST_MODE` | backend | `true` habilita modo prueba (prohibido con `NODE_ENV=production`) |
| `PROXY_SHARED_SECRET` | backend + Pages | Secreto compartido del proxy `/api` (mismo valor en ambos) |
| `CRON_SHARED_SECRET` | backend + Worker | Secreto solo del cron (`X-Cron-Secret`); distinto del proxy |
| `API_ORIGIN` | Pages Function | Origen del API Render, sin path (`https://….onrender.com`) |
| `VITE_API_BASE` | frontend | Solo si no hay proxy same-origin; **vacío en staging Pages** |
| `RESEND_API_KEY` | backend | Clave Resend (solo se usa si `EMAIL_SENDING_ENABLED=true`) |
| `MAIL_FROM` | backend | Remitente verificado en Resend (dominio en hold → dejar envío desactivado) |
| `MAIL_PROVIDER` | backend | `mock` (tests) o `resend` |
| `EMAIL_SENDING_ENABLED` | backend | **`true` para enviar de verdad.** Default / ausente = `false`: el cron construye el email, lo guarda y **no llama al proveedor**; log `Email no enviado (envío desactivado)` |
| `APP_URL` | backend | Opcional. Dirección de la app para el botón "Abrir Control de stock" del email; por defecto, el primer valor de `CORS_ORIGIN` |

`INITIAL_SUPER_ADMIN_EMAIL` / `INITIAL_SUPER_ADMIN_PASSWORD` siguen admitidos como alias deprecados (aviso en consola).

## Email diario

Se configura en **Ajustes, Email diario** (solo admins): interruptor "Enviar el email diario", destinatarios (hasta 10, se guardan en `app_settings.notify_emails`) y hora de envío por día de la semana (pasos de 15 minutos, hora de Madrid, o "Sin email"). Por defecto, 22:00 todos los días.

- Un conteo enviado antes de la hora del día sale a esa hora, con el último conteo enviado.
- Un conteo enviado después de la hora sale 15 minutos después.
- Una corrección de un conteo ya enviado sale 15 minutos después de la corrección.
- Si a la hora no hay ningún conteo enviado, sale un aviso corto: "Hoy no se ha enviado el conteo" (uno al día), con el conteo abierto si lo hay.
- Días "Sin email" o interruptor apagado: no se envía nada.

Cada email construido (enviado, solo registrado con el envío apagado, o fallido) guarda una copia completa en `email_log.snapshot`. Se ve en **Ajustes, Email diario, Últimos envíos** con "Ver".

El cron llama a `POST /api/internal/process-emails` (header `X-Cron-Secret` = `CRON_SHARED_SECRET`) cada 5 minutos, todo el día; el backend decide qué toca según los ajustes. El proxy de Pages **no** reenvía `/api/internal/*` (404). El botón "Abrir Control de stock" y el logo usan `APP_URL` (si no está, el primer valor de `CORS_ORIGIN`).

Con `EMAIL_SENDING_ENABLED` sin definir o en `false`, el backend construye y guarda cada email (`email_log.status = skipped`) y **no llama a Resend**; en el log aparece `Email no enviado (envío desactivado)`.

## Activar el envío de emails

Pasos para Marc, en este orden. Ningún secreto va en el repositorio.

1. **Resend.** Crea una cuenta en resend.com, añade el dominio remitente (por ejemplo `solana.cafe`) y copia en tu DNS los registros que te da Resend. Espera a que el dominio salga como verificado. Crea una API key con permiso de envío.
2. **Render**, servicio `solana-stock-api`, **Environment**:
   - `RESEND_API_KEY`: la clave del paso 1.
   - `MAIL_FROM`: el remitente, en el dominio verificado, por ejemplo `Solana tienda <avisos@solana.cafe>`.
   - `CRON_SHARED_SECRET`: un valor largo y aleatorio (32 caracteres o más), distinto de `PROXY_SHARED_SECRET`. Guárdalo; lo necesitas en el paso 3.
   - `APP_URL` (opcional): la dirección de la app, por ejemplo `https://solana-stock.pages.dev`.
   - Deja `EMAIL_SENDING_ENABLED` para el paso 5.
   Guarda; Render reinicia el servicio.
3. **Worker del cron** (Cloudflare), desde tu ordenador:
   ```bash
   cd solana-stock-pro/workers/email-cron
   npx wrangler login
   npx wrangler secret put API_ORIGIN          # https://<api>.onrender.com
   npx wrangler secret put CRON_SHARED_SECRET  # el mismo valor que en Render
   npx wrangler deploy
   ```
   Desde ahora el Worker llama al API cada 5 minutos. Con el envío todavía apagado, los emails solo quedan registrados.
4. **Comprobar sin enviar.** En **Ajustes, Email diario**, pon tu email como único destinatario y una hora cercana, y guarda. Envía un conteo antes de esa hora. Unos minutos después de la hora, en **Últimos envíos** aparece una fila "Solo registrado, envío desactivado"; ábrela con "Ver" y revisa el contenido. En Cloudflare, **Workers, solana-stock-email-cron, Logs**, cada llamada debe devolver `ok: true`.
5. **Primer envío real.** En Render añade `EMAIL_SENDING_ENABLED=true` y guarda. Repite la prueba del paso 4: la fila debe decir "Enviado a 1 destinatario" y el email debe llegar (revisa también la carpeta de spam). Si dice "No se pudo enviar", el error está en Render, **Logs** (`No se pudo enviar el correo`) y en el panel de Resend.
6. Cuando el email llegue bien, añade el resto de destinatarios y deja las horas definitivas.

Para pararlo en cualquier momento: el interruptor de Ajustes (no se envía nada), o `EMAIL_SENDING_ENABLED=false` en Render (solo se registra).

## Modo prueba

Para pruebas manuales locales, en `backend/.env`:

```bash
AUTH_TEST_MODE=true
NODE_ENV=development
```

Luego `npm run migrate && npm run bootstrap-admin && npm run seed`. Con `AUTH_TEST_MODE=true`, `bootstrap-admin` crea el admin con `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` de tu `backend/.env` (y puedes crear la cuenta Tienda a mano). Cuentas habituales de prueba:

| Rol | Email | Contraseña |
|-----|--------|------------|
| admin | `INITIAL_ADMIN_EMAIL` de tu `backend/.env` | `INITIAL_ADMIN_PASSWORD` de tu `backend/.env` |
| user | `usuario@solana.test` | `0000` |

El frontend muestra un banner ámbar fijo y `GET /api/auth/policy` responde `{ testMode: true, minLength: 4 }`. Crear o resetear una cuenta de **tablet tienda** (rol `user`) con la contraseña vacía pone `0000` y obliga a cambiarla en el primer acceso. Los **administradores** siempre necesitan una contraseña de al menos 10 caracteres, también en modo prueba.

**No uses modo prueba con datos reales.** Con `AUTH_TEST_MODE=true` y `NODE_ENV=production` el servidor **no arranca**.

## Arquitectura

- **Sesión**: `express-session` + `connect-pg-simple` → tabla `session`, cookie `solana.sid` (HttpOnly, SameSite=Lax, **rolling**). Duración por rol: cuenta **Tienda** (`user`) **90 días**; login directo **admin** **14 días**. Se fija en el login (y al regenerar sesión).
- **Modo encargado**: en Ajustes, una cuenta `user` (Tienda) puede elevarse con email+contraseña de un `admin`. La sesión **mantiene** el `userId` de Tienda, **regenera** el id de sesión al elevar y guarda `elevatedAdminId` + `elevatedAt`. Tras **10 minutos** sin peticiones elevadas, o si el encargado deja de ser admin activo, la elevación caduca; la sesión Tienda no se cierra. `POST /api/auth/elevate` y `POST /api/auth/deelevate`. Las escrituras atribuyen `created_by` / `updated_by` / auditoría al admin elevado (`actorUserId`), no a Tienda. Desde elevación no se puede cambiar rol, contraseña ni estado activo de la cuenta Tienda de la sesión.
- **Autorización**: cada ruta protegida carga el usuario desde PostgreSQL (`requireAuth`); `requireAdmin` acepta rol `admin` o elevación activa (revalida que el encargado siga activo y con rol admin).
- **Contraseñas**: Argon2id; primer acceso con `password_reset_required` fuerza pantalla de cambio.
- **Auditoría**: tabla `audit_logs` con acciones de login, usuarios, contraseñas y roles.
- **Usuarios (API)**: `GET/POST/PATCH /api/users`, `POST /api/users/:id/reset-password` — solo admin o Modo encargado (`requireAdmin`). Invariante: siempre ≥1 admin activo; desactivar/degradar el último admin o a uno mismo → 409.
- **Frontend**: pestañas de tienda **Conteo** (`/`), **Historial** (`/historial`), **Recetas** (`/recetas`); engranaje **Ajustes** (`/ajustes`). Oficina bajo `/admin/*` vía Ajustes / Modo encargado.
- **Pedidos**: `GET /api/orders/plan` arma el sugerido hasta el **mínimo** (pack del proveedor preferido). `POST /api/orders` guarda el pedido. `POST /api/orders/:id/receive` escribe movimientos `entrada`. Cancelar no toca el stock. Solo admin / Modo encargado.
- **Productos / Empleados**: Ajustes → Productos (`count_frequency`, `count_weekday`, `count_order`, mínimo, unidad). Ajustes → Empleados (alta / renombrar / desactivar). Fotos: `CLOUDINARY_URL`, carpeta `solana-stock/products`, `POST /api/products/photo` (solo JPG/PNG/WebP/HEIC). `target_stock` exists in DB but is unused (not shown in UI/API/email/exports).
- **Cambio de unidad**: si el producto ya tiene `stock_movements` y `AUTH_TEST_MODE` está off → 400. En modo prueba se permite con aviso. En producción: crear producto nuevo con la unidad correcta y desactivar el antiguo (no reescribir el libro).

## Roles

- `admin`: gestión total y oficina (también vía Modo encargado sobre una sesión Tienda).
- `user`: cuenta compartida de la tablet (Conteo / Historial / Recetas); la API de usuarios sin elevación devuelve 403.
