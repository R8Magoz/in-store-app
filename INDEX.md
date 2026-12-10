# Design review screenshots — 2026-12-11

Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.
Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.
Viewports filtered to: phone, laptop.
Filtered to screens starting with: 19-.

| File | State |
| --- | --- |
| `19-email-diario--ajustes--phone.png` | Ajustes, Email diario: switch, Destinatarios, Hora de envío (domingo Sin email), Últimos envíos |
| `19-email-diario--ajustes--laptop.png` | Ajustes, Email diario: switch, Destinatarios, Hora de envío (domingo Sin email), Últimos envíos |
| `19-email-diario--ver-copia--phone.png` | Ver: the stored copy of the email, exactly as built |
| `19-email-diario--ver-copia--laptop.png` | Ver: the stored copy of the email, exactly as built |
| `19-email-diario--email--phone.png` | Email diario as built (sample data from the screenshot run). Subject: Conteo del jueves 10 de diciembre: 3 en rotura, 1 pedido pendiente |
| `19-email-diario--email--laptop.png` | Email diario as built (sample data from the screenshot run). Subject: Conteo del jueves 10 de diciembre: 3 en rotura, 1 pedido pendiente |

## Copiar lista (sample)

```
Hola, pedido de Solana (Vilanova): • 1 caja de 30 croissant • 1 saco de 25 kg de harina de fuerza • 10 tarrinas de 500 g de stracciatella. Gracias.
```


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

## Gaps / not captured

- None.

## Zip

`/home/runner/work/in-store-app/in-store-app/solana-stock-pro/screenshots-review-2026-12-11.zip`

