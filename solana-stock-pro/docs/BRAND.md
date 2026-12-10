# Solana brand — shared spec

Source of truth for Solana apps (stock, auth). Component metrics match solana-auth.

## Palette

| Token | Hex | Role |
|-------|-----|------|
| oliva | #A6B57E | Positive brand accent (never alone for meaning; pair with text/icon) |
| azulejo | #6974B7 | Secondary / info accent (hover #5662A3) |
| teja | #BC575D | Primary action fills (hover #A34A50). Not for body text on harina. |
| link | #9A474C | Text links only (4.5:1 on harina and white) |
| sol | #FFE380 | Highlight / notice |
| harina | #F3F2EC | Page background |
| sal | #FFFFFF | Cards / surfaces |

Logo colour #455371 — logo artwork only, never a UI token.

## Text and neutrals

Stock app ink:

- Text: #1F1F1F (never #000 / #000000)
- text-muted: #5C5A55
- text-faint: #706C65 (was #8C877E; darkened for 4.5:1 on white and harina)
- border: #D8D4CB
- border-light: #E5E0D8
- surface-warm: #EDEAE2

## Functional status (not brand)

- approved: bg #D1FAE5 / text #065F46
- rejected: bg #FEE2E2 / text #991B1B
- pending: bg #FEF3C7 / text #92400E
- danger: #DC2626

## Stock statuses

Three statuses, the same words and colours on every screen (`frontend/src/lib/stockLevel.ts`; API, emails and the order summary use `backend/src/services/stockLevel.js`). Plain coloured text, never a pill.

| Status | When | Token |
|---|---|---|
| En rotura | below the minimum (0 included) | `status-rotura` #B42318 |
| Casi en el mínimo | at the minimum or up to 20 % above it (`CASI_MINIMO_MARGIN`) | `status-casi` #876A00 (asked #8A6D00, darkened 2 % for 4.5:1 on harina) |
| Por encima del máximo | above the maximum, only when one is set | `status-maximo` #C2410C |

No minimum: the first two never apply. No maximum: the third never applies. "Valor inusual" is a flag, not a status, in the accent colour `flag` #4E5596.

## Logo

Use `logo.png` only. Place on **sal**, **sol**, or **oliva** backgrounds only. Never on dark, teja, azulejo, or harina. Never recolour (white only if explicitly approved).

## Type

- **Body:** proportional system stack (`--font-body`), minimum 16px. Secondary 14px. Caption 12px for non-essential metadata only. Nothing below 12px.
- **Mono:** JetBrains Mono self-hosted (`frontend/public/fonts/`), weights 400/500/600/700 — quantities, codes, and the logo only. No Google Fonts CDN.

## Name and voice

- Always **Solana**. Never "SOLANA".
- Spanish only in UI. Short, direct. No English words.
- Never: "exclusivo", "auténtico", "honesto", "cercano". Explain, don't impress.

## Reglas de texto

These apply to every UI string, API error message, email, export file content and `backend/src/content/menu-v4.json`.

- **No em dash or en dash.** Rewrite with a comma, a colon or "de ... a ...". Examples: "Stock: acceso interno", "del 7 nov 2026 al 6 dic 2026", "Conteo bajo mínimo, 6 dic".
- **No arrow characters** (left, right, up and down arrows, small triangles, guillemets, or `->`). A back button says only "Volver al conteo" or "Volver a la lista". Direction and disclosure use Lucide icons (`ArrowLeft`, `ArrowUp`, `ArrowDown`, `ChevronDown`, `ChevronRight`, `ChevronUp`) with `aria-hidden="true"`. Quote names with “…”.
- **Changes read "de X a Y unidad":** "de 12 a 2 kg". A previous value is the pair "Antes 8 kg".
- **No dot separators.** The middle dot (U+00B7) is never used to separate items. Use layout (separate elements with a gap, columns, or one item per line), or a comma where it reads as a sentence ("Harina de fuerza, de 4 a 8 kg").
- **No pill labels for status; plain coloured text.** "Bajo mínimo", "Sin stock", "OK", "Valor inusual", "Abandonado" and the like are plain text in their tone colour (`Badge`, `.badge--*`): no background, no border, no rounded shape, no bullet dot.
- **No hoy or ayer next to counted values.** A count shows its value ("Antes 8 kg"), never "(hoy)" or "(ayer)".
- **Counted values are label and value pairs:** "Antes" (the last counted value, or "Sin dato"), "Ahora" (the value being entered or saved) and "Mínimo" (only when there is one). Labels 13px muted in sentence case, values 15px with tabular figures.
- **Empty values are words, not a dash:** "Sin dato", "Sin nombre", "Sin fecha", "Ninguno".
- **Cerrar sesión** is the label for ending the tablet session, in the menu, the dialog title and the confirm button.
- **Enforced in CI:** `npm run check` runs `scripts/check-copy.mjs` (dashes, arrows and the middle dot). It scans string literals and JSX text in `frontend/src/**/*.{ts,tsx}`, `backend/src/**/*.js` and `menu-v4.json`, prints `file:line` for every hit and fails. Comments, tests and `console.*` lines are exempt; a line can opt out with a `copy-check: allow` comment only when the text never reaches a person.

## App header

- Conteo, Historial and Ajustes headers use the same inner container as the page content (`max-w-*` and `px-4`). The logo's left edge lines up with the page title; the gear's right edge lines up with the cards' right edge.
- Logo 36px tall on tablet and desktop, 32px below 640px, aspect ratio kept, no padding around the image (`SolanaLogo variant="header"`).
- Logo, segmented control and gear sit on one line, vertically centred. The gear is a 44×44 icon button with a 24px icon.
- Ajustes header: line 1 is the plain title "Ajustes" (not a link, nothing after it). Line 2, muted 14px, is the person's name, or "Modo encargado: {nombre}, 10 min" with the time left. No "·" in this header. "Volver al conteo" (with `ArrowLeft`) sits at the right edge of the same container.

## Component metrics (solana-auth)

- Card: radius 11px, pad 14px, shadow `0 1px 4px rgba(0,0,0,.06)`
- Input: radius 7px, border 1.5px, bg harina; min height `--target-min` (44px)
- Buttons: radius 7px; primary = teja; secondary = teja outline; ghost; danger
- Modal: radius 12px, max-width 420px
- Toast: radius 11px
- Motion: 150ms / 200ms, `cubic-bezier(0.22,1,0.36,1)`; respect `prefers-reduced-motion`

## Shell

Shop tabs in the header's segmented control: **Panel** (admins and Modo encargado only; admins land on it), **Conteo** and **Historial**. The Tienda account sees only Conteo and Historial. Recetas is no longer in the app (removed from navigation and routes). Ajustes (gear) is for admin work and Modo encargado on the Tienda tablet. Office destinations (Productos, Empleados, Proveedores, Usuarios, Email diario, Exportar) open from Ajustes. The suggested order is in the Panel. There is no clock-in.
