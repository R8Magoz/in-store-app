# Design review screenshots — 2026-12-12

Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.
Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.
Viewports filtered to: phone, laptop.
Filtered to screens starting with: 05-, 13-.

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
| `13-ajustes-exportar--default--phone.png` | Exportar: Un mes (the last complete month) with "El archivo tendrá" |
| `13-ajustes-exportar--default--laptop.png` | Exportar: Un mes (the last complete month) with "El archivo tendrá" |
| `13-ajustes-exportar--elegir-fechas--phone.png` | Exportar: Elegir fechas, 60 days, so one column per week |
| `13-ajustes-exportar--elegir-fechas--laptop.png` | Exportar: Elegir fechas, 60 days, so one column per week |
| `13-ajustes-exportar--after-download--phone.png` | Exportar after successful download toast |
| `13-ajustes-exportar--after-download--laptop.png` | Exportar after successful download toast |
| `13-ajustes-exportar--invalid-range--phone.png` | Exportar invalid range ErrorState |
| `13-ajustes-exportar--invalid-range--laptop.png` | Exportar invalid range ErrorState |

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

