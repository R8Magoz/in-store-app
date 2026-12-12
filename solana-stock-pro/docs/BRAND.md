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

Logo colour #455371: logo artwork, and the table header text (`table-head-text`, on `table-head-bg` #E9EBF5, azulejo at about 10 %). Nowhere else.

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
| Correcto | none of the above, with a minimum or a maximum set | `status-ok` #2F6B3F (6.37:1 on white, 5.68:1 on harina) |

In Control de stock the figure cards, the Estado rows and the Stock cell in Pedidos por proveedor use a soft tint of the status colour (`tint-rotura` #FBE4E1, `tint-casi` #FBF5DC, `tint-maximo` #FDEEE6; Correcto stays white) and keep their text; figure cards add a 1px border in the status colour (2px when pressed). No left colour edges.

No minimum: the first two never apply. No maximum: the third never applies. "Valor inusual" is a flag, not a status, in the accent colour `flag` #4E5596.

On the Conteo card there is no status text: the bar under the controls is full width, its fill is the value in the field (which starts at Antes) in the status colour and moves as the value changes. Ticks mark "Mín. 8" and "Máx. 25"; without a maximum the scale goes to 1,5 × the minimum and there is no Máx. tick; with neither, there is no bar. Tick labels never wrap. There is no text under the bar: no status and no "Valor inusual" (Revisar y enviar, Estado de los productos and the daily email keep the flag).

Compulsory cards use `obligatorio-bg` and `obligatorio-border` (azulejo at about 10 % and 30 %); optional cards stay white. The − and + buttons (`btn-step`, 52 by 48) are filled with `azulejo-soft` with an azulejo-strong glyph and border; Guardar is the only teja button on the card.

## Logo

Use `logo.png` only. Place on **sal**, **sol**, or **oliva** backgrounds only. Never on dark, teja, azulejo, or harina. Never recolour (white only if explicitly approved).

## Type

- **Six text styles, nothing else** (tokens `--text-*`, Tailwind `text-page`, `text-section`, `text-card`, `text-body`, `text-kpi`, `text-secondary`):

  | Style | Size and weight | Use |
  |---|---|---|
  | Page title | 24px semibold | the one h1 of a page |
  | Section title | 18px semibold | a section or a card section heading, dialog titles |
  | Card title | 16px semibold | the title of a card (a supplier, a product on Conteo, a count on a phone) |
  | Body and table | 15px regular | text, buttons and every table cell and header |
  | KPI figure | 28px bold, in the status colour | the Control de stock figure cards |
  | Secondary | 13px regular, `text-muted` | labels, notes, the header clock, metadata |

  Nothing below 13px. Inputs keep 16px (`--text-input`) so a phone never zooms in on focus. Every number uses tabular figures (set on `body`). Emphasis inside a row is semibold at 15px, never bigger. `scripts/check-type.mjs` (in `npm run check`) fails on Tailwind's own sizes (`text-sm`, `text-lg`...), arbitrary sizes, inline `fontSize`, any CSS `font-size` that is not a `--text-*` token, and a `<table>` outside `Table`.
- **Proportional system stack** (`--font-body`) for all of it.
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

## Conteo

- No visible page title (the Conteo tab says where you are; the h1 stays for screen readers).
- The first line, while a count is not sent, is one notice: "El conteo de hoy está pendiente. 3 de 12 guardados." ("El conteo de mediodía está pendiente." with two counts a day, "El conteo del jueves 10 está pendiente." for an open count from an earlier day; `lib/conteoAviso.ts`). It goes once the count is sent, and a reopened count being corrected has none.
- Group dividers: a line, OBLIGATORIOS (or OPCIONALES) in bold ink, a line. No "hoy".
- Family labels (Despensa seca, Café, Lácteos...) are section titles and stick under the header while their own cards scroll past.

## App header

- One header for every page (`AppHeader`), in the same inner container as the page content (`max-w-*` and `px-4`). The logo's left edge lines up with the page title (Conteo, Historial) or the Admin menu.
- Logo 36px tall on tablet and desktop, 32px below 640px, aspect ratio kept, no padding around the image (`SolanaLogo variant="header"`).
- Logo and the segmented control **Conteo | Historial | Admin** sit on one line, vertically centred. No gear.
- At the right edge of the header, in line with the right edge of the page content, the current day and time in Madrid, updated every minute, secondary (13px) muted: "Viernes 11 dic, 22:48". Below 640px it shows only "Vie 11 dic", below 420px only "11 dic", and below 360px it is hidden: the tabs never shrink for it. Page titles have no date line under them.
- Conteo and Historial share one content width and side padding (`StoreLayout`); Admin has its own wider layout.
- **Less text:** no grey subtitles or helper lines under page titles, section titles or fields. Labels, values, buttons and error messages only. Search fields are white with a `text-faint` border (`.inp--search`).
- Navigation text (the tabs, the Admin menu, `TabBar`) is body, 15px semibold, never secondary.
- Active tab: Conteo and Historial are azulejo-strong with white text. **Admin is sol** (`--color-sol`) with dark text and a slightly darker sol border (`--color-sol-border`), so Admin mode is obvious.
- Admin: the same header with Admin highlighted. The sidebar stretches to the content height; **Cerrar sesión** is a filled teja button (primary) at its very bottom, aligned with the end of the page content, and the last item of the phone menu. Above the menu, muted 14px, the person's name, or "Modo encargado: {nombre}, 10 min" with the time left. No "·". No "Volver al conteo": the Conteo tab goes back (and ends Modo encargado).

## Tables

Every table is the shared `Table` (`frontend/src/components/Table.tsx`; `Th`, `RowTh`, `Td`):

- Header: 15px semibold, `table-head-text` #455371 on `table-head-bg` #E9EBF5, a 1px bottom border, so it never matches the cream page or a white card.
- Rows 44px high; horizontal 1px dividers only, no vertical lines.
- Column kinds: `main`, the text column that takes the leftover width; `fit`, short text as narrow as its content, left-aligned; `num`, numbers and statuses (Stock, Mínimo, Uso al día, Sugerido, Productos, En rotura, weekday columns, Estado, Reglas), centred in header and value, as narrow as their content and never stretched. `wrap` lets a centred column wrap (the Estado of a count's detail on a phone, the Calendario weekday cells).
- The first column stays put when a table scrolls sideways on a phone. Tints (`panel-tint`, `panel-tint-cell`, `panel-calc`) keep working inside it.

## Component metrics (solana-auth)

- Card: radius 11px, pad 12px on phones and 16px from 640px, shadow `0 1px 4px rgba(0,0,0,.06)`
- Spacing: a 4px scale (4, 8, 12, 16, 24, 32; tokens `--space-*`). Inside a block 8 to 12; between sections of a page 24; no gap larger than the content needs.
- Input: radius 7px, border 1.5px, bg harina; min height `--target-min` (44px)
- Buttons: radius 7px; primary = teja; secondary = teja outline; ghost; danger
- Modal: radius 12px, max-width 420px
- Toast: radius 11px
- Motion: 150ms / 200ms, `cubic-bezier(0.22,1,0.36,1)`; respect `prefers-reduced-motion`

## Shell

Tabs in the header's segmented control, for every account: **Conteo**, **Historial** and **Admin**. Everyone lands on Conteo. Admin opens Control de stock (its first menu item); the Tienda account first gives an admin email and password (Modo encargado). Office destinations (Control de stock, Tendencias, Productos, Unidades y familias, Empleados, Proveedores, Usuarios, Conteos y email, Exportar a Excel, Contraseña) are in the Admin menu. The suggested order, the Calendario de pedidos and the Registro de conteos are in Control de stock; use trends and Recepción are in Tendencias. Recetas is no longer in the app. There is no clock-in.
