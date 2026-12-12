# Design review screenshots — 2026-12-12

Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.
Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.
Viewports filtered to: phone, laptop.
Filtered to screens starting with: 02-, 16-, 22-.

| File | State |
| --- | --- |
| `02-conteo--top-empty--phone.png` | Conteo top: no title, the pending notice "El conteo de hoy está pendiente. X de Y guardados.", OBLIGATORIOS between lines, family labels at 18px, bottom bar |
| `02-conteo--top-empty--laptop.png` | Conteo top: no title, the pending notice "El conteo de hoy está pendiente. X de Y guardados.", OBLIGATORIOS between lines, family labels at 18px, bottom bar |
| `02-conteo--mid-scroll-sticky--phone.png` | Conteo mid-scroll: the family label sticks under the app header while its cards scroll |
| `02-conteo--mid-scroll-sticky--laptop.png` | Conteo mid-scroll: the family label sticks under the app header while its cards scroll |
| `02-conteo--opcionales--phone.png` | Opcionales divider with its line, then the optional products on white cards |
| `02-conteo--opcionales--laptop.png` | Opcionales divider with its line, then the optional products on white cards |
| `02-conteo--nombre-largo-pan--phone.png` | Card with a long name (Pan de masa madre): Antes top right, the name wraps under itself, supplier below |
| `02-conteo--nombre-largo-pan--laptop.png` | Card with a long name (Pan de masa madre): Antes top right, the name wraps under itself, supplier below |
| `02-conteo--nombre-largo-tomaquet--phone.png` | Card with a long name (Tomàquet de penjar): Antes top right, the name wraps under itself, supplier below |
| `02-conteo--nombre-largo-tomaquet--laptop.png` | Card with a long name (Tomàquet de penjar): Antes top right, the name wraps under itself, supplier below |
| `02-conteo--pending-ultimo-bar--phone.png` | Card v3, nothing typed: the field starts at Antes, the bar follows it, Valor inusual only when it applies |
| `02-conteo--pending-ultimo-bar--laptop.png` | Card v3, nothing typed: the field starts at Antes, the bar follows it, Valor inusual only when it applies |
| `02-conteo--tarjeta-v2--phone.png` | Card v3 with a typed value: Antes beside the name, 96px field, 52 by 48 tinted − and +, bar with Mín. and Máx., no status text |
| `02-conteo--tarjeta-v2--laptop.png` | Card v3 with a typed value: Antes beside the name, 96px field, 52 by 48 tinted − and +, bar with Mín. and Máx., no status text |
| `02-conteo--tarjeta-v2--tablet-p.png` | Card v2 at 768px (tablet portrait) |
| `02-conteo--top--tablet-p.png` | Conteo at 768px (tablet portrait), first screen |
| `02-conteo--pending-sin-registro--phone.png` | Card with Antes "Sin dato" and no Mínimo (Aceite para freír) |
| `02-conteo--pending-sin-registro--laptop.png` | Card with Antes "Sin dato" and no Mínimo (Aceite para freír) |
| `02-conteo--invalid-input--phone.png` | Field invalid input error on Guardar |
| `02-conteo--invalid-input--laptop.png` | Field invalid input error on Guardar |
| `02-conteo--saved-card--phone.png` | Saved line: photo, name, supplier, Guardado 4 kg and Cambiar |
| `02-conteo--saved-card--laptop.png` | Saved line: photo, name, supplier, Guardado 4 kg and Cambiar |
| `02-conteo--saved-line-in-list--phone.png` | A saved line among the open cards |
| `02-conteo--saved-line-in-list--laptop.png` | A saved line among the open cards |
| `02-conteo--offline-banner-2-pending--phone.png` | Offline line inside the bottom bar (2 pending saves) |
| `02-conteo--offline-banner-2-pending--laptop.png` | Offline line inside the bottom bar (2 pending saves) |
| `02-conteo--offline-pendiente-card--phone.png` | Offline collapsed card with Pendiente de enviar |
| `02-conteo--offline-pendiente-card--laptop.png` | Offline collapsed card with Pendiente de enviar |
| `02-conteo--unsaved-changes-dialog--phone.png` | Leave dialog: Tienes 1 producto sin guardar, the list, Guardar y salir, Seguir contando, Salir sin guardar |
| `02-conteo--unsaved-changes-dialog--laptop.png` | Leave dialog: Tienes 1 producto sin guardar, the list, Guardar y salir, Seguir contando, Salir sin guardar |
| `02-conteo--all-saved--phone.png` | All compulsory saved: Obligatorios completos in green, Revisar y enviar |
| `02-conteo--all-saved--laptop.png` | All compulsory saved: Obligatorios completos in green, Revisar y enviar |
| `02-conteo--all-saved-barra--phone.png` | Bottom bar at Obligatorios completos (viewport) |
| `02-conteo--all-saved-barra--laptop.png` | Bottom bar at Obligatorios completos (viewport) |
| `16-cabecera-textos--revisar-antes--phone.png` | Revisar row: "Valor inusual, antes ..." as plain text |
| `16-cabecera-textos--revisar-antes--laptop.png` | Revisar row: "Valor inusual, antes ..." as plain text |
| `02-conteo--aviso-sesion-anterior--phone.png` | Open count from a previous day: full-page notice (Empezar el conteo de hoy / Enviar el del …) |
| `02-conteo--aviso-sesion-anterior--laptop.png` | Open count from a previous day: full-page notice (Empezar el conteo de hoy / Enviar el del …) |
| `02-conteo--sesion-anterior--phone.png` | Inside an old session: the notice "El conteo del <día> está pendiente. X de Y guardados." |
| `02-conteo--sesion-anterior--laptop.png` | Inside an old session: the notice "El conteo del <día> está pendiente. X de Y guardados." |
| `02-conteo--dialog-descartar-correcciones--phone.png` | Reopened count from a previous day: confirm discarding unsent corrections |
| `02-conteo--dialog-descartar-correcciones--laptop.png` | Reopened count from a previous day: confirm discarding unsent corrections |
| `22-dos-conteos--admin-conteos--phone.png` | Admin, Conteos: the switch, the two times, the days with two counts, Productos obligatorios, Guardar |
| `22-dos-conteos--admin-conteos--laptop.png` | Admin, Conteos: the switch, the two times, the days with two counts, Productos obligatorios, Guardar |
| `22-dos-conteos--conteo-un-turno-enviado--phone.png` | Conteo with the midday count sent (Por …, hoy a las HH:MM, Corregir) and the night card (A partir de las 20:00, Empezar conteo de noche) |
| `22-dos-conteos--conteo-un-turno-enviado--laptop.png` | Conteo with the midday count sent (Por …, hoy a las HH:MM, Corregir) and the night card (A partir de las 20:00, Empezar conteo de noche) |
| `16-cabecera-textos--conteo-cabecera--phone.png` | Header: logo 36px (32px on phone), tabs Conteo | Historial | Admin at 15px semibold, the date ("11 dic" below 420px), no gear |
| `16-cabecera-textos--conteo-cabecera--laptop.png` | Header: logo 36px (32px on phone), tabs Conteo | Historial | Admin at 15px semibold, the date ("11 dic" below 420px), no gear |
| `16-cabecera-textos--admin-modo-encargado--phone.png` | Admin in Modo encargado: Admin tab highlighted, "Modo encargado: {nombre}, N min" above the menu, Panel first |
| `16-cabecera-textos--admin-modo-encargado--laptop.png` | Admin in Modo encargado: Admin tab highlighted, "Modo encargado: {nombre}, N min" above the menu, Panel first |
| `16-cabecera-textos--menu-sesion-abierto--phone.png` | Admin menu open (phone): Panel first, last item "Cerrar sesión" |
| `16-cabecera-textos--dialogo-cerrar-sesion--phone.png` | Cerrar sesión dialog opened from the phone menu |
| `16-cabecera-textos--admin-menu--phone.png` | Admin menu for an admin account at 15px semibold: name, then Control de stock, Tendencias, Productos ... Contraseña, Cerrar sesión |
| `16-cabecera-textos--admin-menu--laptop.png` | Admin menu for an admin account at 15px semibold: name, then Control de stock, Tendencias, Productos ... Contraseña, Cerrar sesión |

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

