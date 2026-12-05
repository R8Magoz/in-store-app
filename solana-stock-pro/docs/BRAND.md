# Solana brand — shared spec

Source of truth for Solana apps (stock, auth). Component metrics match solana-auth.

## Palette

| Token | Hex | Role |
|-------|-----|------|
| oliva | #A6B57E | Positive brand accent |
| azulejo | #6974B7 | Secondary / info accent (hover #5662A3) |
| teja | #BC575D | Primary action (hover #A34A50) |
| sol | #FFE380 | Highlight / notice |
| harina | #F3F2EC | Page background |
| sal | #FFFFFF | Cards / surfaces |

Logo colour #455371 — logo artwork only, never a UI token.

## Text and neutrals

Stock app ink:

- Text: #1F1F1F (never #000 / #000000)
- text-muted: #5C5A55
- text-faint: #8C877E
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

JetBrains Mono for all functional UI text (400/500/600/700). The hand-made Solana typeface is for logo/titles/highlighted words only — not used in-app until a font file is supplied.

## Name and voice

- Always **Solana**. Never "SOLANA".
- Spanish only in UI. Short, direct. No English words.
- Never: "exclusivo", "auténtico", "honesto", "cercano". Explain, don't impress.

## Component metrics (solana-auth)

- Card: radius 11px, pad 14px, shadow `0 1px 4px rgba(0,0,0,.06)`
- Input: radius 7px, border 1.5px, bg harina
- Buttons: radius 7px (sm 6px); primary = teja; secondary = teja outline; accent = azulejo
- Modal: radius 12px, max-width 420px
- Toast: radius 11px
- Motion: 150ms / 200ms, `cubic-bezier(0.22,1,0.36,1)`

## Shell

Two destinations: Conteo and Historial. Ajustes is a gear at the top right. On a phone the two tabs sit in a fixed bottom bar, each target at least 48px, with an icon and a label. On a laptop the same two tabs sit in the left column. The active tab is filled in teja. Recipes are not part of the shop app.
