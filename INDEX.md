# Design review screenshots — 2026-12-12

Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.
Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.
Viewports filtered to: phone, laptop.
Filtered to screens starting with: 20-.

| File | State |
| --- | --- |
| `20-control-de-stock--arriba--phone.png` | Control de stock top: "Conteo sin enviar. Último conteo: …", three tinted figure cards in one row, Estado de los productos right under them |
| `20-control-de-stock--arriba--laptop.png` | Control de stock top: "Conteo sin enviar. Último conteo: …", three tinted figure cards in one row, Estado de los productos right under them |
| `20-control-de-stock--completo--phone.png` | Control de stock: tinted figures, Estado (tinted rows), Pedidos por proveedor, Calendario de pedidos, Registro de conteos |
| `20-control-de-stock--completo--laptop.png` | Control de stock: tinted figures, Estado (tinted rows), Pedidos por proveedor, Calendario de pedidos, Registro de conteos |
| `20-control-de-stock--pedidos-nombre-largo--phone.png` | Pedidos por proveedor: a long supplier name and long Otras condiciones wrap under, never push the name |
| `20-control-de-stock--pedidos-nombre-largo--laptop.png` | Pedidos por proveedor: a long supplier name and long Otras condiciones wrap under, never push the name |
| `20-control-de-stock--calendario--phone.png` | Calendario de pedidos, now in Control de stock, unchanged |
| `20-control-de-stock--calendario--laptop.png` | Calendario de pedidos, now in Control de stock, unchanged |
| `20-control-de-stock--filtro-en-rotura--phone.png` | Control de stock: the En rotura card pressed filters Estado de los productos |
| `20-control-de-stock--filtro-en-rotura--laptop.png` | Control de stock: the En rotura card pressed filters Estado de los productos |
| `20-control-de-stock--pedidos-por-proveedor--phone.png` | Pedidos por proveedor with an open order: name and Último Hecho, the weekday rule and the conditions, Hecho; on a phone one row per product (Sugerido on grey), the grid table with a tinted Stock cell from 640px |
| `20-control-de-stock--pedidos-por-proveedor--laptop.png` | Pedidos por proveedor with an open order: name and Último Hecho, the weekday rule and the conditions, Hecho; on a phone one row per product (Sugerido on grey), the grid table with a tinted Stock cell from 640px |
| `20-control-de-stock--pedidos-tras-hecho--phone.png` | Pedidos por proveedor after Hecho: one line, the name, "Marcado hecho por … a las …" and Deshacer |
| `20-control-de-stock--pedidos-tras-hecho--laptop.png` | Pedidos por proveedor after Hecho: one line, the name, "Marcado hecho por … a las …" and Deshacer |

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

