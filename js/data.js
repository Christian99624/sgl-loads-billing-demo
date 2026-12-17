// Demo data generator. All data is fictional and lives in the browser (localStorage).
// In production this module is replaced by a TMFF / Dataverse data source (see docs/DATA-MODEL.md).
(function () {
  'use strict';

  // Deterministic pseudo-random so every visitor sees the same demo data.
  let seed = 20261217;
  function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }
  function pick(arr) { return arr[Math.floor(rnd() * arr.length)]; }
  function int(min, max) { return Math.floor(rnd() * (max - min + 1)) + min; }
  function pad(n, l) { return String(n).padStart(l, '0'); }

  const CUSTOMERS = [
    { id: 'SONY', name: 'SONY EUROPE BV', city: 'Schiphol', address: 'Taurusavenue 16', post: '2132 LS', country: 'NL' },
    { id: 'SES', name: 'SONY EUROPE BV (SES) - SEMICONDUCTOR', city: 'Schiphol', address: 'Taurusavenue 16', post: '2132 LS', country: 'NL' },
    { id: 'MURATA', name: 'Murata Electronics Europe B.V.', city: 'Hoofddorp', address: 'Daalmeerpad 25', post: '2131 HL', country: 'NL' },
    { id: 'ARVATO', name: 'Arvato Benelux B.V. - Arvato SCM Solutions', city: 'Heijen', address: 'Kraaivenstraat 21', post: '6598 BA', country: 'NL' },
    { id: 'KARCHER', name: 'Alfred Karcher SE & CO. KG', city: 'Winnenden', address: 'Alfred-Karcher-Str. 28', post: '71364', country: 'DE' },
  ];

  const SHIPPERS = [
    ['GOERTEK INC', 'CNPVG'], ['SONY SEMICONDUCTOR SOLUTIONS CORPORATION', 'JPFUK'],
    ['SONY CORPORATION', 'JPNRT'], ['CRESYN HANOI COMPANY LIMITED', 'VNHAN'],
    ['GOERTEK TECHNOLOGY VINA CO.,LTD', 'VNHAN'], ['SONY ELECTRONICS OPERATIONS (CHINA) LTD', 'HKHKG'],
    ['MURATA MANUFACTURING CO LTD', 'JPKIX'], ['FOXCONN PRECISION', 'CNSZX'],
  ];
  const FLIGHTS = ['CK205', 'CX271', 'KL862', 'SQ0324', 'EK9903', 'AY100', 'KL878', 'CV7342'];
  const EXPORT_DEST = ['GBLHR', 'GBPND', 'JPTYO', 'ILTLV', 'IETUA', 'DEREG', 'USJFK', 'CHBSL', 'FRCDG'];
  const EXPORT_CONSIGNEES = ['SONY UK CPCE', 'Isfar Consumer Products Ltd.', 'JHT JAPAN COMPANY', 'LIT - Leibniz-Institut', 'Sanofi', 'SONY ISRAEL'];

  const IMPORT_TRUCKS = ['EX1', 'EX2', 'EX3', 'EX4', 'EX5', 'EX6', 'TA2', 'TB2', 'TC2', 'TD2', 'TF2', 'NTR', 'RIX', 'INS', 'NHR'];
  const EXPORT_TRUCKS = ['EXP1', 'EXP2', 'EXP3'];

  const HAULIERS = ['JAN DE RIJK B.V.', 'KOOPMAN LOGISTICS', 'VAN DER HELM', 'SGL OWN FLEET'];
  const PICKUPS = [
    { id: 'NLHICAMS', name: 'Schiphol Express C/O Horizon International Cargo', address: 'Prestickweg 50', city: 'Schiphol', post: '1118 LB', country: 'NL' },
    { id: 'NLSWISS', name: 'Swissport Cargo Services', address: 'Pelikaanweg 1', city: 'Schiphol', post: '1118 DS', country: 'NL' },
    { id: 'NLKLM', name: 'KLM Cargo Freight Building 5', address: 'Pelikaanweg 3', city: 'Schiphol', post: '1118 DS', country: 'NL' },
  ];

  const MANIFEST_TYPES = ['CustomerCollection', 'PortDelivery', 'PortCollection', 'CustomerDelivery', 'SonyPencoedPickup', 'SonyPencoedDelivery', 'HICUK_HICNL'];
  const VEHICLE_TYPES = [
    { id: 'T53', name: '53ft Trailer', maxKg: 24000, cost: 340 },
    { id: 'BAK', name: 'Bakwagen', maxKg: 7000, cost: 165 },
    { id: 'BOB', name: 'Bobtail', maxKg: 9000, cost: 190 },
    { id: 'FLAT', name: 'Flatbed', maxKg: 20000, cost: 280 },
    { id: 'MEGA', name: 'MEGA Trailer', maxKg: 25000, cost: 360 },
    { id: 'ROLL', name: 'Roller-Bed', maxKg: 18000, cost: 260 },
    { id: 'VAN', name: 'Van', maxKg: 1200, cost: 95 },
  ];
  // Address book: parties with one or more addresses (pickup / delivery choices).
  const DEMO_PARTIES = [
    { id: 'NLHICAMS', name: 'NLHICAMS - HORIZON INTERNATIONAL CARGO B.V.', addresses: [
      { id: 'A1', name: 'Schiphol Express C/O Horizon International Cargo', address: 'Prestickweg 50', city: 'Schiphol', post: '1118 LB', country: 'NL' },
      { id: 'A2', name: 'Horizon International Cargo - Warehouse 2', address: 'Anchoragelaan 40', city: 'Schiphol', post: '1118 LD', country: 'NL' }] },
    { id: 'NLSWISS', name: 'SWISSPORT CARGO SERVICES', addresses: [{ id: 'A3', name: 'Swissport Cargo Services', address: 'Pelikaanweg 1', city: 'Schiphol', post: '1118 DS', country: 'NL' }] },
    { id: 'NLKLM', name: 'KLM CARGO', addresses: [{ id: 'A4', name: 'KLM Cargo Freight Building 5', address: 'Pelikaanweg 3', city: 'Schiphol', post: '1118 DS', country: 'NL' }] },
    { id: 'SGLAMS', name: 'SGL WAREHOUSE AMSTERDAM', addresses: [{ id: 'A5', name: 'SGL Warehouse Amsterdam', address: 'Fokkerweg 300', city: 'Oude Meer', post: '1438 AN', country: 'NL' }] },
    { id: 'SONY', name: 'SONY EUROPE B.V.', addresses: [
      { id: 'A6', name: 'Sony Europe B.V. - DC Tilburg', address: 'Hesperenweg 2', city: 'Tilburg', post: '5048 CH', country: 'NL' },
      { id: 'A7', name: 'Sony Europe B.V. - Schiphol office', address: 'Taurusavenue 16', city: 'Hoofddorp', post: '2132 LS', country: 'NL' }] },
    { id: 'SONYUK', name: 'SONY UK TEC - PENCOED', addresses: [{ id: 'A8', name: 'Sony UK Technology Centre', address: 'Pencoed Technology Park', city: 'Pencoed', post: 'CF35 5HZ', country: 'GB' }] },
    { id: 'MURATA', name: 'MURATA ELECTRONICS EUROPE B.V.', addresses: [{ id: 'A9', name: 'Murata Electronics Europe B.V.', address: 'Daalmeerpad 25', city: 'Hoofddorp', post: '2131 HL', country: 'NL' }] },
    { id: 'ARVATO', name: 'ARVATO BENELUX B.V.', addresses: [{ id: 'A10', name: 'Arvato SCM Solutions', address: 'Kraaivenstraat 21', city: 'Heijen', post: '6598 BA', country: 'NL' }] },
    { id: 'TNT', name: 'TNT EXPRESS NEDERLAND BV (NLTNT026)', addresses: [{ id: 'A11', name: 'TNT Express Hub', address: 'Hoeksteen 1', city: 'Hoofddorp', post: '2132 MS', country: 'NL' }] },
    { id: 'UPS', name: 'UPS SCS (NEDERLAND) BV (USB031)', addresses: [{ id: 'A12', name: 'UPS SCS Roermond', address: 'Mijnheerkensweg 33', city: 'Roermond', post: '6041 TA', country: 'NL' }] },
  ];
  // Demo party ids -> real hiCloud codes from the address book.
  const PARTY_ALIAS = { SGLAMS: 'NLSGLAMS', SONY: 'NLSLEAMS', SONYUK: 'GBSONPND', MURATA: 'NLMURHFD', TNT: 'NLTNT026', UPS: 'USB031' };
  function buildParties() {
    const list = (window.PARTY_LIST || []).map(([id, name]) => ({ id, name, addresses: [] }));
    DEMO_PARTIES.forEach((p) => {
      const id = PARTY_ALIAS[p.id] || p.id;
      const hit = list.find((x) => x.id === id);
      if (hit) hit.addresses = p.addresses; else list.push({ ...p, id });
    });
    // Parties without a known address get one entry with the company name, to be completed later (TMFF).
    list.forEach((p) => { if (!p.addresses.length) p.addresses = [{ id: p.id + '-1', name: p.name, address: '', city: '', post: '', country: /^[A-Z]{2}/.test(p.id) ? p.id.slice(0, 2) : '' }]; });
    return list;
  }
  const PARTIES = buildParties();
  // Full hiCloud trucker list (names); demo manifests use a handful of them.
  const TRUCKERS = [...new Set((window.TRUCKER_LIST || []).map((t) => t[1]))];
  const HAULIERS2 = ['JAN DE RIJK B.V.', 'Neele Transport Amsterdam', 'Dobbe Transport B.V.', 'NLSGLHFD - SGL Hoofddorp Schiphol', 'FedEx Express', 'UPS - United Parcel Service Nederland B.V.'];
  const HAULIER_ALIAS = { 'KOOPMAN LOGISTICS': 'Neele Transport Amsterdam', 'VAN DER HELM': 'Dobbe Transport B.V.', 'SGL OWN FLEET': 'NLSGLHFD - SGL Hoofddorp Schiphol', 'UPS - United Parcel Service Nederland': 'UPS - United Parcel Service Nederland B.V.' };
  const CARRIERS = ['KLM Cargo', 'Cargolux', 'Emirates SkyCargo', 'DSV Road', 'DHL Freight'];

  // Week of 14-20 Dec 2026 (Mon-Sun)
  const WEEK = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];

  function makeImportJob(i) {
    const [shipper, origin] = pick(SHIPPERS);
    const cust = pick(CUSTOMERS.slice(0, 4));
    const pcs = int(1, 24);
    const wgt = Math.round((pcs * (5 + rnd() * 70)) * 10) / 10;
    const prefix = pick(['MCN', 'SAC', 'MVN', 'MHK', 'HKGA']);
    const hbl = prefix + pad(int(20000000, 69999999), 8);
    return {
      id: 'II' + (366700 + i), type: 'import', status: 'Fully Available',
      hbl, mbl: pad(int(100, 999), 3) + '-' + pad(int(10000000, 99999999), 8),
      shipper, consignee: cust.name, customerId: cust.id, custRef: hbl,
      eta: WEEK[int(1, 5)], pcs, wgt, cube: Math.round(wgt / 167 * 1000) / 1000,
      origin, destination: 'NLAMS', flight: pick(FLIGHTS),
      itNumber: rnd() > 0.5 ? 'IT' + pad(int(1000000, 9999999), 7) : '',
      allocated: { pcs: 0, wgt: 0, cube: 0 },
    };
  }

  function makeExportJob(i) {
    const cust = pick(CUSTOMERS);
    const pcs = int(1, 12);
    const wgt = Math.round((pcs * (3 + rnd() * 40)) * 10) / 10;
    return {
      id: 'DE' + (366800 + i), type: 'export', status: 'Fully Available',
      hbl: rnd() > 0.4 ? 'FRA' + pad(int(10000, 99999), 8) : '',
      mbl: rnd() > 0.4 ? pad(int(100, 999), 3) + '-' + pad(int(10000000, 99999999), 8) : '',
      shipper: cust.name, consignee: pick(EXPORT_CONSIGNEES), customerId: cust.id, custRef: '',
      eta: WEEK[int(2, 6)], pcs, wgt, cube: Math.round(wgt / 167 * 100) / 100,
      origin: pick(['NLAMS', 'NLTLB', 'NLRTM']), destination: pick(EXPORT_DEST), flight: 'Road',
      itNumber: rnd() > 0.6 ? 'IT' + pad(int(1000000, 9999999), 7) : '',
      allocated: { pcs: 0, wgt: 0, cube: 0 },
    };
  }

  // Rate card: four rate types requested by the business.
  //   per_shipment: EUR per job (house) on a manifest
  //   per_truck:    EUR per manifest (truck run)
  //   per_kg:       EUR per kg, with optional minimum
  //   fixed:        fixed EUR amount per invoice (e.g. handling, admin)
  const RATES = [
    { id: 'R1', customerId: 'SONY', type: 'per_truck', description: 'Truck run Schiphol - Sony DC', amount: 185, min: 0 },
    { id: 'R2', customerId: 'SONY', type: 'per_kg', description: 'Airfreight handling per kg', amount: 0.045, min: 25 },
    { id: 'R3', customerId: 'SONY', type: 'fixed', description: 'Customs documentation', amount: 35, min: 0 },
    { id: 'R4', customerId: 'SES', type: 'per_shipment', description: 'Delivery per house (SES)', amount: 42.5, min: 0 },
    { id: 'R5', customerId: 'SES', type: 'per_kg', description: 'Fuel surcharge per kg', amount: 0.02, min: 0 },
    { id: 'R6', customerId: 'MURATA', type: 'per_truck', description: 'Dedicated truck Hoofddorp', amount: 145, min: 0 },
    { id: 'R7', customerId: 'MURATA', type: 'per_shipment', description: 'Handling per house', amount: 18, min: 0 },
    { id: 'R8', customerId: 'ARVATO', type: 'per_kg', description: 'Road transport per kg', amount: 0.11, min: 60 },
    { id: 'R9', customerId: 'ARVATO', type: 'fixed', description: 'Admin fee', amount: 15, min: 0 },
    { id: 'R10', customerId: 'KARCHER', type: 'per_shipment', description: 'Export handling per house', amount: 27.5, min: 0 },
  ];

  function build() {
    seed = 20261217;
    const jobs = [];
    for (let i = 0; i < 53; i++) jobs.push(makeImportJob(i));
    for (let i = 0; i < 41; i++) jobs.push(makeExportJob(i));

    // A few pre-built manifests so the demo is not empty.
    const manifests = [];
    let mNo = 4120;
    function addManifest(type, truck, date, jobIds, status) {
      const imp = type === 'import';
      const m = {
        id: 'CD' + pad(++mNo, 8), type, truck, date, status,
        manifestType: imp ? pick(['PortCollection', 'CustomerDelivery']) : pick(['CustomerCollection', 'PortDelivery', 'SonyPencoedDelivery']),
        pickupParty: imp ? 'NLHICAMS' : 'NLSGLAMS', pickupAddr: imp ? 'A1' : 'A5',
        deliverParty: imp ? 'NLSGLAMS' : pick(['NLTNT026', 'USB031', 'GBSONPND']), deliverAddr: '',
        pickup: imp ? PICKUPS[0].id : '', haulier: pick(HAULIERS2), vehicleType: pick(['BAK', 'BOB', 'VAN', 'ROLL']),
        pickupTime: date + 'T07:00', deliveryTime: date + 'T10:30',
        driver: pick(['P. de Vries', 'M. Jansen', 'K. Bakker', '']), vehicle: pick(['72-BLK-3', 'VX-881-N', '']),
        pickupBy: '', deliveredBy: '', refs: { acc: '', ops: '', confirmed: false },
        notes: '', lines: [], milestones: [{ code: 'CREATED', at: date + 'T06:15' }], invoiceId: null, pod: null, docs: [],
      };
      m.deliverAddr = PARTIES.find((x) => x.id === m.deliverParty).addresses[0].id;
      jobIds.forEach((jid) => {
        const j = jobs.find((x) => x.id === jid);
        m.lines.push({ jobId: jid, pcs: j.pcs, wgt: j.wgt, cube: j.cube, pallets: int(0, 3), customsRef: rnd() > 0.5 ? 'MRN26NL' + pad(int(100000, 999999), 6) : '', customsStatus: pick(['T1', 'Cleared', '']), isDG: false, security: rnd() > 0.3 ? 'SPX' : '',
          slac: j.pcs, dims: rnd() > 0.5 ? `${j.pcs} @ ${int(30, 120)} x ${int(20, 80)} x ${int(20, 90)} cms` : '', refText: 'EXPCD' + int(9000, 9999) + ' ' + pick(['STD AVC DS', 'STD B6427', 'STD ECM W5/W5T', 'EXP OCCELLUS PL']), goods: pick(['Electronics', 'Spare parts', 'Consumer goods', '']) });
        j.allocated = { pcs: j.pcs, wgt: j.wgt, cube: j.cube };
        j.status = 'Allocated';
      });
      if (status !== 'Planned') m.milestones.push({ code: 'PICKED UP', at: date + 'T07:10' });
      if (status !== 'Planned') m.pickupBy = m.driver || 'Driver';
      if (status === 'Delivered') { m.milestones.push({ code: 'DELIVERED', at: date + 'T10:20' }); m.deliveredBy = 'Warehouse'; }
      manifests.push(m);
      return m;
    }
    const imp = jobs.filter((j) => j.type === 'import');
    const exp = jobs.filter((j) => j.type === 'export');
    addManifest('import', 'EX2', WEEK[1], imp.slice(0, 4).map((j) => j.id), 'Delivered');
    addManifest('import', 'TC2', WEEK[2], imp.slice(4, 9).map((j) => j.id), 'Delivered');
    addManifest('import', 'INS', WEEK[3], imp.slice(9, 13).map((j) => j.id), 'In transit');
    addManifest('import', 'EX5', WEEK[3], imp.slice(13, 15).map((j) => j.id), 'Planned');
    addManifest('export', 'EXP1', WEEK[2], exp.slice(0, 3).map((j) => j.id), 'Delivered');
    addManifest('export', 'EXP2', WEEK[3], exp.slice(3, 5).map((j) => j.id), 'Planned');

    // POD for the first delivered truck
    manifests[0].pod = { signedBy: 'R. Visser', at: manifests[0].date + 'T10:22', file: 'POD_' + manifests[0].id + '.pdf' };
    // Export bookings (SLE Shipping)
    exp.forEach((j, i) => { j.booking = i % 3 === 2 ? null : { carrier: pick(CARRIERS), ref: 'BK' + pad(int(100000, 999999), 6), etd: WEEK[int(2, 6)], status: pick(['Booked', 'Booked', 'Loaded', 'Departed']) }; });

    // Simulate a few data-quality issues for the billing check board.
    imp[20].mbl = ''; imp[21].hbl = imp[22].hbl; exp[10].destination = '';

    return {
      version: 5, jobs, manifests, rates: RATES.map((r) => ({ ...r })), invoices: [],
      customers: CUSTOMERS, pickups: PICKUPS, hauliers: TRUCKERS, parties: PARTIES, manifestTypes: MANIFEST_TYPES, vehicleTypes: VEHICLE_TYPES, carriers: CARRIERS,
      trucks: { import: IMPORT_TRUCKS, export: EXPORT_TRUCKS }, week: WEEK,
      nextInvoice: 1,
    };
  }

  const KEY = 'sgl-demo-state';
  window.Store = {
    load() {
      try {
        const s = JSON.parse(localStorage.getItem(KEY));
        if (s && s.version === 5) {
          // Migrate saved demo data to the full hiCloud address book without resetting it.
          if (!s.parties || s.parties.length < 100) {
            s.parties = PARTIES;
            (s.manifests || []).forEach((m) => { ['pickupParty', 'deliverParty'].forEach((k) => { if (PARTY_ALIAS[m[k]]) m[k] = PARTY_ALIAS[m[k]]; }); });
            this.save(s);
          }
          if (!s.hauliers || s.hauliers.length < 50) {
            s.hauliers = TRUCKERS;
            (s.manifests || []).forEach((m) => { if (HAULIER_ALIAS[m.haulier]) m.haulier = HAULIER_ALIAS[m.haulier]; if (m.pickupBy && HAULIER_ALIAS[m.pickupBy]) m.pickupBy = HAULIER_ALIAS[m.pickupBy]; });
            this.save(s);
          }
          return s;
        }
      } catch (e) { /* ignore */ }
      const s = build(); this.save(s); return s;
    },
    save(s) { localStorage.setItem(KEY, JSON.stringify(s)); },
    reset() { localStorage.removeItem(KEY); return this.load(); },
  };
})();

// Demo announcements for the home page (fictional).
window.ANNOUNCEMENTS = [
  { cat: 'System', title: 'Planned downtime: Sunday 20th December 06:00–08:00 CET', by: 'IT Support', on: '2026-12-15T09:12', pin: true, body: 'The planning and billing system will be unavailable during maintenance. Please print manifests for Sunday trucks in advance.' },
  { cat: 'Project', title: 'Transition to TMFF: NL planning update', by: 'Project team', on: '2026-12-10T14:30', pin: true, body: 'Import and export jobs will be read from TMFF after go-live. Until then this demo uses fictional data.' },
  { cat: 'Billing', title: 'New rate card for Sony Europe from 1 January 2027', by: 'Finance', on: '2026-12-08T11:05', pin: true, body: 'Per-truck and per-kg rates are updated in the rate card. Draft invoices created before 1 January keep the old rates.' },
  { cat: 'Warehouse', title: 'Fiscal year-end stocktaking 28–29 December', by: 'Warehouse', on: '2026-12-04T08:40', pin: false, body: 'No inbound trucks after 14:00 on 28 December. Please plan EX trucks accordingly.' },
  { cat: 'Trucking', title: 'New haulier added: Koopman Logistics', by: 'Import team', on: '2026-11-27T16:20', pin: false, body: 'Koopman Logistics is now available in the Trucking co list for import and export manifests.' },
  { cat: 'System', title: 'CMR print now includes MAWB / HAWB per line', by: 'IT Support', on: '2026-11-20T10:02', pin: false, body: 'The consolidated CMR shows every house on the truck with pcs, kg and cbm.' },
  { cat: 'Billing', title: 'Reminder: fix red billing checks before month-end', by: 'Finance', on: '2026-11-18T09:00', pin: false, body: 'Duplicate houses and missing MBL block invoice generation.' },
  { cat: 'Export', title: 'EXP3 truck runs Tuesday and Thursday only', by: 'Export team', on: '2026-11-12T13:45', pin: false, body: 'Allocate export jobs for Belgium and France to EXP3 on those days.' },
  { cat: 'System', title: 'Server upgrade completed', by: 'IT Support', on: '2026-11-02T07:38', pin: false, body: 'Pages load faster now. Report any issue to IT Support.' },
  { cat: 'Import', title: 'Schiphol pickup addresses updated', by: 'Import team', on: '2026-10-28T15:10', pin: false, body: 'Swissport and KLM Cargo addresses were added to the pickup list.' },
  { cat: 'Warehouse', title: 'Dock 3 closed for repairs this week', by: 'Warehouse', on: '2026-10-21T08:15', pin: false, body: 'Use docks 1, 2 and 4.' },
  { cat: 'System', title: 'Welcome to the new SGL Loads & Billing demo', by: 'Project team', on: '2026-10-15T12:00', pin: false, body: 'Explore import and export planning, manifests and invoicing with demo data.' },
];
