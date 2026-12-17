# SGL Loads & Billing (demo)

Clickable demo of a load-planning and invoicing tool for the SGL Amsterdam import, export and warehouse teams.
All data is **fictional** and lives only in your browser (localStorage). "Reset demo data" in the sidebar restores it.

## Run it
No build step. Open `index.html` in a browser, or serve the folder:

```
python3 -m http.server 8000   # then open http://localhost:8000
```

## What is in the demo
| Section | What it does |
|---|---|
| Notifications | Home: processed counters, announcements board, today summary |
| Shipment → Dashboard / Tracking | Shipment data tiles, statuses, team overview; field-based shipment search with AND/OR and bulk milestone update |
| SLE Import / SLE Export | Week tabs (Mon–Sun), truck slots (EX1…NHR / EXP1…3), available jobs table with search, sort, paging. Select jobs → "Allocate to truck" or click a truck |
| Trucking Manifest | Search by up to N fields, Manifest Type filter, Download to Excel, Truck Types (cost per run), Add New Manifest, print / edit / documents / delete |
| Manifest (step by step) | Allocation → References (accounting/ops ref, customs ref & status, DG, security) → Addresses (address book, trucking co, dates, times, vehicle) → Print; also Houses / allocation (edit pcs, kg, cube, pallets per house, partial allocation), addresses & truck, print manifest, print CMR, documents upload, milestones, billing preview |
| Billing checks | Data-quality tiles (missing MBL, duplicate house, invalid destination, unbilled, manual billing…) and "Generate billing" for all delivered trucks |
| Invoices | One invoice per customer per truck; manual lines, recalculate, Draft → Sent → Paid, print/PDF, CSV export |
| Rate card | Four price types per customer: per shipment (house), per truck run (split by weight), per kg (with minimum), fixed |
| SLE Shipping / POD / Cost/Sale | Export bookings (carrier, booking ref, ETD, status); proof of delivery per truck; truck cost vs sale and margin |
| Report / Shipment Maps / Stats | Reports with Excel download; lane map; stats by mode and account |
| Inventory | Pieces received from delivered import trucks |

## Structure
```
index.html      layout + sidebar
css/style.css   SGL style (white sidebar, dark hero, red accents)
js/data.js      demo data generator + localStorage store  ← replace with TMFF / Dataverse later
js/app.js       views, routing, allocation and billing logic
docs/DATA-MODEL.md  entities and fields, mapping notes for TMFF and Microsoft Copilot / Power Platform
```
