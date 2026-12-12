# Design review screenshots — 2026-12-12

Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.
Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.
Viewports filtered to: phone, laptop.
Filtered to screens starting with: 19-.

| File | State |
| --- | --- |
| `19-conteos-y-email--pagina--phone.png` | Conteos y email: Conteos on top; Email below with the switch, Destinatarios, Horas de envío (lunes with three times, domingo Sin email) and Últimos envíos |
| `19-conteos-y-email--pagina--laptop.png` | Conteos y email: Conteos on top; Email below with the switch, Destinatarios, Horas de envío (lunes with three times, domingo Sin email) and Últimos envíos |
| `19-conteos-y-email--ver-copia--phone.png` | Ver: the stored copy of the email, exactly as built |
| `19-conteos-y-email--ver-copia--laptop.png` | Ver: the stored copy of the email, exactly as built |
| `19-conteos-y-email--email--phone.png` | Email diario as built (sample data from the screenshot run). Subject: Conteo del sábado 12 de diciembre: 3 en rotura, 1 pedido pendiente |
| `19-conteos-y-email--email--laptop.png` | Email diario as built (sample data from the screenshot run). Subject: Conteo del sábado 12 de diciembre: 3 en rotura, 1 pedido pendiente |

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

