# Design review screenshots — 2026-12-12

Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.
Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.
Viewports filtered to: phone, laptop.
Filtered to screens starting with: 05-, 19-, 20-, 21-.

| File | State |
| --- | --- |
| `05-historial--list--phone.png` | Historial: grid table on laptop (Día, Hora, Contado por, Productos, En rotura), one card per count on phone |
| `05-historial--list--laptop.png` | Historial: grid table on laptop (Día, Hora, Contado por, Productos, En rotura), one card per count on phone |
| `05-historial--detail-abandonado--phone.png` | Historial overview of an abandoned count: only the saved products |
| `05-historial--detail-abandonado--laptop.png` | Historial overview of an abandoned count: only the saved products |
| `05-historial--detail--phone.png` | Historial overview (shop view): Producto, Valor, Estado as a tinted cell, compulsory first; no Corregir or Excel |
| `05-historial--detail--laptop.png` | Historial overview (shop view): Producto, Valor, Estado as a tinted cell, compulsory first; no Corregir or Excel |
| `05-historial--detail-admin--phone.png` | Historial overview (admin): Corregir, Descargar Excel, Correcciones no enviadas with Aplicar corrección |
| `05-historial--detail-admin--laptop.png` | Historial overview (admin): Corregir, Descargar Excel, Correcciones no enviadas with Aplicar corrección |
| `05-historial--empty--phone.png` | Historial empty state |
| `05-historial--empty--laptop.png` | Historial empty state |
| `19-conteos-y-email--pagina--phone.png` | Conteos y email: Conteos on top; Email below with the switch, Destinatarios, Horas de envío (lunes with three times, domingo Sin email) and Últimos envíos |
| `19-conteos-y-email--pagina--laptop.png` | Conteos y email: Conteos on top; Email below with the switch, Destinatarios, Horas de envío (lunes with three times, domingo Sin email) and Últimos envíos |
| `19-conteos-y-email--ver-copia--phone.png` | Ver: the stored copy of the email, exactly as built |
| `19-conteos-y-email--ver-copia--laptop.png` | Ver: the stored copy of the email, exactly as built |
| `19-conteos-y-email--email--phone.png` | Email diario as built (sample data from the screenshot run). Subject: Conteo del sábado 12 de diciembre: 3 en rotura, 1 pedido pendiente |
| `19-conteos-y-email--email--laptop.png` | Email diario as built (sample data from the screenshot run). Subject: Conteo del sábado 12 de diciembre: 3 en rotura, 1 pedido pendiente |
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
| `21-tendencias--completo--phone.png` | Tendencias: Uso, Recepción, Productos más veces en rotura, Uso por día de la semana |
| `21-tendencias--completo--laptop.png` | Tendencias: Uso, Recepción, Productos más veces en rotura, Uso por día de la semana |
| `21-tendencias--arriba--phone.png` | Tendencias top: the title and the Uso table |
| `21-tendencias--arriba--laptop.png` | Tendencias top: the title and the Uso table |
| `21-tendencias--recepcion--phone.png` | Recepción: one row per delivery; Productos que han subido (de X a Y, or +N when long); Estado: Pedido marcado (green), Sin pedido marcado (accent), No ha llegado (red, Nada ha subido) |
| `21-tendencias--recepcion--laptop.png` | Recepción: one row per delivery; Productos que han subido (de X a Y, or +N when long); Estado: Pedido marcado (green), Sin pedido marcado (accent), No ha llegado (red, Nada ha subido) |
| `21-tendencias--rotura--phone.png` | Productos más veces en rotura, últimas 4 semanas: bars on the rotura tint, "N de M días" next to each |
| `21-tendencias--rotura--laptop.png` | Productos más veces en rotura, últimas 4 semanas: bars on the rotura tint, "N de M días" next to each |
| `21-tendencias--uso-semana--phone.png` | Uso por día de la semana: ranked by how much the busiest day stands out; tinted only at 15 % above the weekly average, never on ties |
| `21-tendencias--uso-semana--laptop.png` | Uso por día de la semana: ranked by how much the busiest day stands out; tinted only at 15 % above the weekly average, never on ties |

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

