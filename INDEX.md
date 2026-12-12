# Design review screenshots — 2026-12-12

Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.
Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.
Viewports filtered to: laptop.
Filtered to screens starting with: 21-.

| File | State |
| --- | --- |
| `21-tendencias--completo--laptop.png` | Tendencias: Uso (no section title; Últimos 7 días, Media 4 semanas, Comparación, Cambio), Recepción (Día, Productos que han subido, Proveedor, Estado) |
| `21-tendencias--arriba--laptop.png` | Tendencias top: the title and the Uso table |
| `21-tendencias--recepcion--laptop.png` | Recepción: one row per delivery; Productos que han subido (de X a Y, or +N when long); Estado: Pedido marcado (green), Sin pedido marcado (accent), No ha llegado (red, Nada ha subido) |

## Seed

- Daily Conteo products: 12 real menu-v4 names.
- Employees: Ana García, Marc López, Clara Ruiz.
- Store name: Solana (Vilanova) for Copiar lista.
- Supplier contact: Almazara catalana / B-Grup (Laura Vidal, phone/WhatsApp/email).
- Absorber candidate: Asentador Mercabarna → Almazara catalana / B-Grup.
- Preferred packs on Harina/Stracciatella/Croissant → Almazara catalana / B-Grup.
- Three closed counts; one Corregido with count_corrections.
- Excluded “Aceite para freír” from history for Sin registro anterior.
- Inactive product for Inactivos tab: Aceituna negra
- Control de stock and Tendencias: 35 daily counts for 3 products, delivery days for every supplier but two, one Hecho received and one with nothing risen, an open count from 2 h 10 min ago, and a long-named supplier with long Otras condiciones
- Sample Excel: 13-ajustes-exportar--muestra-31-dias.xlsx ("Solana conteos 12 nov a 12 dic 2026.xlsx")
- Sample Excel: 13-ajustes-exportar--muestra-60-dias.xlsx ("Solana conteos 14 oct a 12 dic 2026.xlsx")

## Gaps / not captured

- None.

## Zip

`/home/runner/work/in-store-app/in-store-app/solana-stock-pro/screenshots-review-2026-12-12.zip`

