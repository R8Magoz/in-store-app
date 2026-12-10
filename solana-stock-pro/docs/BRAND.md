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

## Logo

Use `logo.png` only. Place on **sal**, **sol**, or **oliva** backgrounds only. Never on dark, teja, azulejo, or harina. Never recolour (white only if explicitly approved).

## Type

- **Body:** proportional system stack (`--font-body`), minimum 16px. Secondary 14px. Caption 12px for non-essential metadata only. Nothing below 12px.
- **Mono:** JetBrains Mono self-hosted (`frontend/public/fonts/`), weights 400/500/600/700 — quantities, codes, and the logo only. No Google Fonts CDN.

## Name and voice

- Always **Solana**. Never "SOLANA".
- Spanish only in UI. Short, direct. No English words.
- Never: "exclusivo", "auténtico", "honesto", "cercano". Explain, don't impress.

## Component metrics (solana-auth)

- Card: radius 11px, pad 14px, shadow `0 1px 4px rgba(0,0,0,.06)`
- Input: radius 7px, border 1.5px, bg harina; min height `--target-min` (44px)
- Buttons: radius 7px; primary = teja; secondary = teja outline; ghost; danger
- Modal: radius 12px, max-width 420px
- Toast: radius 11px
- Motion: 150ms / 200ms, `cubic-bezier(0.22,1,0.36,1)`; respect `prefers-reduced-motion`

## Shell

Two shop tabs: **Conteo** and **Historial** (segmented control in the header). Recetas is no longer in the app (removed from navigation and routes). Ajustes (gear) is for admin work and Modo encargado on the Tienda tablet. Office destinations (Productos, Empleados, Usuarios, Notificaciones, Resumen, Export) open from Ajustes. There is no clock-in.
