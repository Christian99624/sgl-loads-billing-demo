# Data model and migration notes

The demo keeps everything in one JSON object (see `js/data.js`). These are the entities to recreate
in the production platform (Microsoft Dataverse / SharePoint lists for Copilot Studio / Power Apps)
and the fields that will later come from TMFF.

## Entities

### Job (house shipment) — source: TMFF
| Field | Example | Notes |
|---|---|---|
| id | II366715 / DE366800 | TMFF job number. II = import, DE = export |
| type | import / export | |
| hbl, mbl | MHK40263762 / 126-74139845 | house and master bill |
| shipper, consignee, customerId | | customerId links to Customer and Rate |
| custRef | | customer reference |
| eta | 2026-12-19 | |
| pcs, wgt, cube | 17 / 993.6 / 5.95 | kg and m³ |
| origin, destination, flight | JPKIX / NLAMS / KL862 | UN/LOCODE |
| allocated {pcs,wgt,cube} | | calculated: sum of manifest lines |
| status | Fully Available / Partly Allocated / Allocated | calculated |

### Manifest (truck run) — created in this app
id (CD00004121), type (import/export), manifestType (PortCollection, CustomerDelivery, CustomerCollection, PortDelivery,
SonyPencoedPickup, SonyPencoedDelivery, HICUK_HICNL), truck (EX2…), date, status (Planned / In transit / Delivered),
pickupParty + pickupAddr, deliverParty + deliverAddr (address book), haulier, vehicleType, pickupTime, deliveryTime,
driver, vehicle, pickupBy, deliveredBy, refs {acc, ops, confirmed}, notes, milestones[{code, at}], docs[], pod {signedBy, at, file}.

### Party / Address (address book)
Party id + name, addresses[{id, name, address, city, post, country}].

### VehicleType
id, name, maxKg, cost (EUR per run, used for Cost/Sale).

### Booking (export job, SLE Shipping)
carrier, ref, etd, status (Not booked / Booked / Loaded / Departed).

### ManifestLine
jobId, pcs, wgt, cube, pallets, customsRef, customsStatus, isDG, security — allows partial allocation of a job over several trucks.

### Rate — maintained by billing team
customerId, type (`per_shipment` | `per_truck` | `per_kg` | `fixed`), description, amount (EUR), min (EUR).

### Invoice
id (INV-2026-00001), manifestId, customerId, date, due, status (Draft / Sent / Paid),
lines[{rateId|manual, description, qty, unit, total}], net, vat (21 %), total.

## Billing rules (demo)
- One invoice per customer per truck manifest.
- per_shipment: amount × number of that customer's houses on the truck.
- per_truck: amount × customer's share of the truck weight.
- per_kg: amount × customer kg, but at least `min`.
- fixed: amount once per invoice.
- Manual lines can be added to draft invoices.

## TMFF integration (later)
Replace `Store.load()` in `js/data.js` with a call that reads jobs from TMFF (API or scheduled export).
Only Job fields come from TMFF; manifests, rates and invoices are owned by this app.
Open questions: TMFF API access and auth, which job statuses to import, how often to sync,
whether invoices must be pushed back to TMFF or to the finance system.
