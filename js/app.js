// SGL Loads & Billing demo. Vanilla JS single-page app with hash routing.
(function () {
  'use strict';

  let S = Store.load();
  const ui = { day: { import: 3, export: 3 }, page: {}, search: {}, sort: {}, sel: new Set(), onlyDay: { import: false, export: false }, check: null };
  const app = document.getElementById('app');

  // ---------- helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n1 = (v) => (Math.round(v * 10) / 10).toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const n3 = (v) => (+v).toFixed(3);
  const eur = (v) => '€ ' + (+v).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtDate = (d) => { if (!d) return ''; const [y, m, dd] = d.slice(0, 10).split('-'); return `${dd}/${m}/${y}`; };
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const job = (id) => S.jobs.find((j) => j.id === id);
  const manifest = (id) => S.manifests.find((m) => m.id === id);
  const customer = (id) => S.customers.find((c) => c.id === id) || { name: id };
  const save = () => Store.save(S);
  const remaining = (j) => ({ pcs: j.pcs - j.allocated.pcs, wgt: Math.round((j.wgt - j.allocated.wgt) * 10) / 10, cube: Math.round((j.cube - j.allocated.cube) * 1000) / 1000 });
  const mTotals = (m) => m.lines.reduce((t, l) => ({ pcs: t.pcs + +l.pcs, wgt: t.wgt + +l.wgt, cube: t.cube + +l.cube, pallets: t.pallets + (+l.pallets || 0) }), { pcs: 0, wgt: 0, cube: 0, pallets: 0 });
  const statusPill = (s) => `<span class="pill ${{ Planned: 'blue', 'In transit': 'amber', Delivered: 'green', Draft: 'amber', Sent: 'blue', Paid: 'green', Allocated: 'blue', 'Partly Allocated': 'amber', 'Fully Available': '' }[s] || ''}">${esc(s)}</span>`;

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 2200);
  }
  function modal(html, onMount) {
    const m = $('#modal'); m.innerHTML = `<div class="box">${html}</div>`; m.classList.remove('hidden');
    m.onclick = (e) => { if (e.target === m || e.target.closest('[data-close]')) closeModal(); };
    if (onMount) onMount(m);
  }
  function closeModal() { $('#modal').classList.add('hidden'); $('#modal').innerHTML = ''; }

  function refreshJobStatus(j) {
    if (j.allocated.pcs <= 0) j.status = 'Fully Available';
    else if (j.allocated.pcs >= j.pcs) j.status = 'Allocated';
    else j.status = 'Partly Allocated';
  }

  // Generic sortable / searchable / paged table
  function dataTable(key, cols, rows, opts = {}) {
    const q = (ui.search[key] || '').toLowerCase();
    let list = q ? rows.filter((r) => cols.some((c) => String(c.v(r)).toLowerCase().includes(q))) : rows.slice();
    const sort = ui.sort[key];
    if (sort) {
      const c = cols.find((x) => x.k === sort.k);
      if (c) list.sort((a, b) => { const x = c.v(a), y = c.v(b); return (x > y ? 1 : x < y ? -1 : 0) * sort.dir; });
    }
    const per = opts.per || 10;
    const pages = Math.max(1, Math.ceil(list.length / per));
    const page = Math.min(ui.page[key] || 1, pages);
    const slice = list.slice((page - 1) * per, page * per);
    const selectable = !!opts.select;
    const head = (selectable ? `<th style="width:30px"><input type="checkbox" data-selall="${key}"></th>` : '') +
      cols.map((c) => `<th class="${c.num ? 'num' : ''}" data-sort="${key}:${c.k}">${esc(c.t)}${sort && sort.k === c.k ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('');
    const body = slice.length ? slice.map((r) => {
      const id = opts.rowId ? opts.rowId(r) : '';
      const sel = selectable && ui.sel.has(id);
      return `<tr class="${sel ? 'selected' : ''} ${opts.rowClass ? opts.rowClass(r) : ''}" ${opts.href ? `data-href="${opts.href(r)}" style="cursor:pointer"` : ''}>` +
        (selectable ? `<td><input type="checkbox" data-sel="${esc(id)}" ${sel ? 'checked' : ''} ${opts.selectable && !opts.selectable(r) ? 'disabled' : ''}></td>` : '') +
        cols.map((c) => `<td class="${c.num ? 'num' : ''} ${c.wrap ? 'wrap' : ''}">${c.h ? c.h(r) : esc(c.v(r))}</td>`).join('') + '</tr>';
    }).join('') : `<tr><td colspan="${cols.length + (selectable ? 1 : 0)}" class="empty">No records</td></tr>`;
    let btns = '';
    for (let p = 1; p <= pages; p++) btns += `<button data-page="${key}:${p}" class="${p === page ? 'active' : ''}">${p}</button>`;
    return `<div class="table-scroll"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${opts.foot || ''}</table></div>
      <div class="pager"><span>Showing ${list.length ? (page - 1) * per + 1 : 0} to ${Math.min(page * per, list.length)} of ${list.length} entries</span><div class="btns">${pages > 1 ? btns : ''}</div></div>`;
  }
  function searchBox(key, ph = 'Search…') { return `<input class="input" data-search="${key}" placeholder="${ph}" value="${esc(ui.search[key] || '')}">`; }

  // ---------- billing engine ----------
  const RATE_TYPES = { per_shipment: 'Per shipment (house)', per_truck: 'Per truck run', per_kg: 'Per kg', fixed: 'Fixed amount' };

  function invoiceLinesFor(m, customerId) {
    const lines = m.lines.filter((l) => job(l.jobId).customerId === customerId);
    const custKg = lines.reduce((s, l) => s + +l.wgt, 0);
    const truckKg = mTotals(m).wgt || 1;
    const share = custKg / truckKg;
    const out = [];
    S.rates.filter((r) => r.customerId === customerId).forEach((r) => {
      let qty, unit = +r.amount, total, label = r.description;
      if (r.type === 'per_shipment') { qty = lines.length; total = qty * unit; label += ` (${qty} houses)`; }
      else if (r.type === 'per_kg') { qty = Math.round(custKg * 10) / 10; total = Math.max(qty * unit, +r.min || 0); if (+r.min && qty * unit < +r.min) label += ' (minimum applied)'; }
      else if (r.type === 'per_truck') { qty = Math.round(share * 100) / 100; total = unit * share; if (share < 1) label += ` (${Math.round(share * 100)}% of truck by weight)`; }
      else { qty = 1; total = unit; }
      out.push({ rateId: r.id, type: r.type, description: label, qty, unit, total: Math.round(total * 100) / 100 });
    });
    return out;
  }

  function createInvoices(m) {
    const custs = [...new Set(m.lines.map((l) => job(l.jobId).customerId))];
    const created = [];
    custs.forEach((cid) => {
      if (S.invoices.some((i) => i.manifestId === m.id && i.customerId === cid)) return;
      const lines = invoiceLinesFor(m, cid);
      const net = lines.reduce((s, l) => s + l.total, 0);
      const inv = {
        id: 'INV-2026-' + String(S.nextInvoice++).padStart(5, '0'), manifestId: m.id, customerId: cid,
        date: '2026-12-17', due: '2027-01-16', status: lines.length ? 'Draft' : 'Draft', lines,
        jobs: m.lines.filter((l) => job(l.jobId).customerId === cid).map((l) => l.jobId),
        net: Math.round(net * 100) / 100, vat: Math.round(net * 0.21 * 100) / 100, manual: lines.length === 0,
      };
      inv.total = Math.round((inv.net + inv.vat) * 100) / 100;
      S.invoices.push(inv); created.push(inv);
    });
    m.invoiceId = 'yes';
    return created;
  }

  function checks() {
    const all = S.jobs;
    const hblCount = {};
    all.forEach((j) => { if (j.hbl) hblCount[j.hbl] = (hblCount[j.hbl] || 0) + 1; });
    const invoicedManifests = new Set(S.invoices.map((i) => i.manifestId));
    const rateCustomers = new Set(S.rates.map((r) => r.customerId));
    return [
      { k: 'total', t: 'Total jobs', items: all, ok: true },
      { k: 'mbl', t: 'Missing MBL', items: all.filter((j) => j.type === 'import' && !j.mbl) },
      { k: 'hbl', t: 'Missing house', items: all.filter((j) => j.type === 'import' && !j.hbl) },
      { k: 'dup', t: 'Duplicate house', items: all.filter((j) => j.hbl && hblCount[j.hbl] > 1) },
      { k: 'dest', t: 'Invalid final destination', items: all.filter((j) => !j.destination) },
      { k: 'wgt', t: 'Weight check (0 kg)', items: all.filter((j) => !j.wgt) },
      { k: 'unbilled', t: 'Unbilled manifests', items: S.manifests.filter((m) => m.status === 'Delivered' && !invoicedManifests.has(m.id)), manifests: true },
      { k: 'manual', t: 'Manual billing (no rates)', items: all.filter((j) => !rateCustomers.has(j.customerId)) },
      { k: 'trucks', t: 'Truck manifests', items: S.manifests, manifests: true, ok: true },
      { k: 'draft', t: 'Draft invoices', items: S.invoices, invoices: true, ok: true, filter: (i) => i.status === 'Draft' },
    ].map((c) => { if (c.filter) c.items = c.items.filter(c.filter); return c; });
  }

  // ---------- views ----------
  function viewOverview() {
    const today = S.week[3];
    const imp = S.jobs.filter((j) => j.type === 'import'), exp = S.jobs.filter((j) => j.type === 'export');
    const avail = (arr) => arr.filter((j) => j.status !== 'Allocated');
    const todayM = S.manifests.filter((m) => m.date === today);
    const unbilled = checks().find((c) => c.k === 'unbilled').items;
    const draft = S.invoices.filter((i) => i.status === 'Draft');
    const counters = [
      ['Shipments Processed', 1681582 + S.manifests.reduce((a, m) => a + m.lines.length, 0)],
      ['Trucks Processed', 48210 + S.manifests.length],
      ['Invoices Created', 244422 + S.invoices.length],
      ['Documents Published', 907704 + S.manifests.reduce((a, m) => a + (m.docs ? m.docs.length : 0), 0)],
    ];
    const annCols = [
      { k: 'cat', t: 'Category', v: (a) => a.cat, h: (a) => `${a.pin ? '✔ ' : ''}<b>${esc(a.cat)}</b>` },
      { k: 'title', t: 'Title', v: (a) => a.title, h: (a) => `<a class="ann" data-ann="${esc(a.title)}">${esc(a.title)}</a>`, wrap: true },
      { k: 'by', t: 'Posted By', v: (a) => a.by, h: (a) => `<b>${esc(a.by)}</b>` },
      { k: 'on', t: 'Posted On', v: (a) => a.on, h: (a) => `<b>${fmtDate(a.on)} ${a.on.slice(11, 16)}</b>` },
    ];
    const ann = window.ANNOUNCEMENTS.slice().sort((a, b) => (b.pin - a.pin) || b.on.localeCompare(a.on));
    const attention = [
      ...unbilled.map((m) => ({ pill: '<span class="pill red">unbilled</span>', t: `Manifest ${m.id} · ${m.truck} delivered, no invoice yet`, href: `#/manifest/${m.id}/billing`, d: fmtDate(m.date) })),
      ...todayM.filter((m) => m.status === 'Planned').map((m) => ({ pill: '<span class="pill blue">planned</span>', t: `${m.truck} · ${m.type} · ${m.lines.length} houses · ${m.haulier}`, href: `#/manifest/${m.id}/houses`, d: 'today' })),
      ...draft.map((i) => ({ pill: '<span class="pill amber">draft</span>', t: `Invoice ${i.id} · ${customer(i.customerId).name} · ${eur(i.total)}`, href: `#/invoice/${i.id}`, d: fmtDate(i.date) })),
    ];
    return `<div class="page-head"><div><h1>Notifications</h1><div class="sub">Thursday 17 December 2026 · SGL Warehouse Amsterdam</div></div></div>
    <div class="counters">${counters.map(([t, v]) => `<div><span>${t}</span><b>${v.toLocaleString('en-GB')}</b></div>`).join('')}</div>
    <div class="card table-card"><div class="table-head"><span>Display 10 records</span>${searchBox('ann')}</div>${dataTable('ann', annCols, ann, { rowClass: (a) => a.pin ? 'pinned' : '' })}</div>
    <div class="section-label">Today</div>
    <div class="stats">
      ${stat('⇩', avail(imp).length, 'Import available', `${imp.length} jobs this week`)}
      ${stat('⇧', avail(exp).length, 'Export available', `${exp.length} jobs this week`)}
      ${stat('⛟', todayM.length, 'Trucks today', `${S.manifests.length} manifests this week`)}
      ${stat('!', unbilled.length, 'Unbilled', 'delivered, not invoiced', unbilled.length ? 'color:var(--red)' : '')}
      ${stat('€', eur(S.invoices.reduce((s, i) => s + i.net, 0)), 'Invoiced (net)', `${S.invoices.length} invoices`)}
    </div>
    <div class="grid-2">
      <div class="card"><h2>Needs attention <a class="btn link" href="#/manifests">All manifests →</a></h2>
        ${attention.length ? attention.slice(0, 8).map((a) => `<a class="list-row" href="${a.href}">${a.pill}<span class="grow">${esc(a.t)}</span><span class="muted">${a.d}</span></a>`).join('') : '<div class="empty">All clear</div>'}
      </div>
      <div class="card"><h2>Today's trucks</h2>
        ${todayM.map((m) => `<a class="list-row" href="#/manifest/${m.id}/houses"><b style="width:48px">${m.truck}</b><span class="grow">${esc(m.haulier)}<br><span class="muted">${m.lines.length} houses · ${n1(mTotals(m).wgt)} kg</span></span>${statusPill(m.status)}</a>`).join('') || '<div class="empty">No trucks planned</div>'}
      </div>
    </div>`;
  }
  function stat(ic, v, t, s, style = '') { return `<div class="card stat"><div class="ico">${ic}</div><div><b style="${style}">${v}</b><span>${t}</span><small>${s}</small></div></div>`; }

  function viewPlanning(type) {
    const di = ui.day[type];
    const day = S.week[di];
    const trucks = S.trucks[type];
    const jobs = S.jobs.filter((j) => j.type === type && j.status !== 'Allocated' && (!ui.onlyDay[type] || j.eta === day));
    const key = 'plan-' + type;
    const tabs = S.week.map((d, i) => {
      const n = S.manifests.filter((m) => m.type === type && m.date === d).length;
      return `<button data-day="${type}:${i}" class="${i === di ? 'active' : ''}">${DAYS[i]}${n ? `<span class="n">(${n})</span>` : ''}</button>`;
    }).join('');
    const truckTiles = trucks.map((t) => {
      const m = S.manifests.find((x) => x.type === type && x.truck === t && x.date === day);
      const tt = m ? mTotals(m) : { pcs: 0, wgt: 0 };
      return `<div class="truck ${m ? 'has' : ''}" data-truck="${t}" title="${m ? m.id + ' · ' + m.status : 'Click to open a new manifest'}">
        <span class="bl" title="Houses">🛒 ${m ? m.lines.length : 0}</span><span class="br" title="Kg">⬢ ${m ? n1(tt.wgt) : 0}</span>
        <div class="code">⛟ ${t}</div>${m ? `<span class="badge">${statusPill(m.status)}</span>` : '<div class="meta">empty</div>'}</div>`;
    }).join('');
    const cols = [
      { k: 'status', t: 'Status', v: (j) => j.status },
      { k: 'id', t: 'Job', v: (j) => j.id },
      { k: 'hbl', t: 'HBL', v: (j) => j.hbl },
      { k: 'mbl', t: 'BL Number', v: (j) => j.mbl },
      { k: 'shipper', t: 'Shipper', v: (j) => j.shipper, wrap: true },
      { k: 'consignee', t: 'Consignee', v: (j) => j.consignee, wrap: true },
      { k: 'custRef', t: 'CustRef', v: (j) => j.custRef },
      { k: 'eta', t: 'ETA', v: (j) => j.eta, h: (j) => fmtDate(j.eta) },
      { k: 'pcs', t: 'PCs', v: (j) => remaining(j).pcs, num: true },
      { k: 'wgt', t: 'Wgt', v: (j) => remaining(j).wgt, h: (j) => n1(remaining(j).wgt), num: true },
      { k: 'cube', t: 'Cube', v: (j) => remaining(j).cube, h: (j) => n3(remaining(j).cube), num: true },
      { k: 'origin', t: 'Origin', v: (j) => j.origin },
      { k: 'dest', t: 'Destination', v: (j) => j.destination },
      { k: 'flight', t: 'Flight No', v: (j) => j.flight },
    ];
    const selCount = [...ui.sel].filter((id) => jobs.some((j) => j.id === id)).length;
    return `
    <div class="page-head"><div><h1>SLE ${type === 'import' ? 'Import' : 'Export'}</h1><div class="sub">Pick a day, then click a truck, or tick jobs below and press "Allocate to truck"</div></div>
      <a class="btn light" href="#/manifests">Trucking Manifest →</a></div>
    <div class="datebar"><b>Date :</b> ${fmtDate(S.week[0])} <b>To</b> ${fmtDate(S.week[6])}</div>
    <div class="tabs">${tabs}</div>
    <div class="tab-body"><div class="trucks">${truckTiles}</div></div>
    <div class="card table-card">
      <div class="table-head"><h2>☰ Available Jobs <span class="muted" style="font-size:12.5px">${DAYS[di]} ${fmtDate(day)}</span></h2>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <label class="muted" style="font-size:12.5px"><input type="checkbox" data-onlyday="${type}" ${ui.onlyDay[type] ? 'checked' : ''}> Only ETA this day</label>
          <span>Search:</span>${searchBox(key, '')}
          <button class="btn primary" data-allocate="${type}" ${selCount ? '' : 'disabled'}>Allocate ${selCount || ''} to truck →</button>
        </div></div>
      ${dataTable(key, cols, jobs, { select: true, rowId: (j) => j.id })}
    </div>`;
  }
  function openOrCreateManifest(type, truck, date, jobIds) {
    let m = S.manifests.find((x) => x.type === type && x.truck === truck && x.date === date);
    if (!m) {
      const last = S.manifests.map((x) => +x.id.slice(2)).reduce((a, b) => Math.max(a, b), 4120);
      m = { id: 'CD' + String(last + 1).padStart(8, '0'), type, truck, date, status: 'Planned', pickup: type === 'import' ? S.pickups[0].id : '',
        haulier: S.hauliers[0], pickupTime: date + 'T07:00', deliveryTime: date + 'T10:30', driver: '', vehicle: '', notes: '', lines: [],
        milestones: [{ code: 'CREATED', at: date + 'T' + new Date().toTimeString().slice(0, 5) }], invoiceId: null };
      S.manifests.push(m);
    }
    (jobIds || []).forEach((id) => allocate(m, job(id)));
    save();
    return m;
  }
  function allocate(m, j) {
    const r = remaining(j);
    if (r.pcs <= 0) return;
    const ex = m.lines.find((l) => l.jobId === j.id);
    if (ex) { ex.pcs += r.pcs; ex.wgt = Math.round((+ex.wgt + r.wgt) * 10) / 10; ex.cube = Math.round((+ex.cube + r.cube) * 1000) / 1000; }
    else m.lines.push({ jobId: j.id, pcs: r.pcs, wgt: r.wgt, cube: r.cube, pallets: 0 });
    j.allocated = { pcs: j.pcs, wgt: j.wgt, cube: j.cube };
    refreshJobStatus(j);
  }
  function unallocate(m, jobId) {
    const l = m.lines.find((x) => x.jobId === jobId); if (!l) return;
    const j = job(jobId);
    j.allocated = { pcs: Math.max(0, j.allocated.pcs - l.pcs), wgt: Math.max(0, Math.round((j.allocated.wgt - l.wgt) * 10) / 10), cube: Math.max(0, Math.round((j.allocated.cube - l.cube) * 1000) / 1000) };
    refreshJobStatus(j);
    m.lines = m.lines.filter((x) => x.jobId !== jobId);
  }

  function viewManifests() {
    const cols = [
      { k: 'id', t: 'Manifest', v: (m) => m.id, h: (m) => `<b>${m.id}</b>` },
      { k: 'type', t: 'Type', v: (m) => m.type },
      { k: 'date', t: 'Date', v: (m) => m.date, h: (m) => fmtDate(m.date) },
      { k: 'truck', t: 'Truck', v: (m) => m.truck },
      { k: 'haulier', t: 'Trucking co', v: (m) => m.haulier },
      { k: 'houses', t: 'Houses', v: (m) => m.lines.length, num: true },
      { k: 'pcs', t: 'Pcs', v: (m) => mTotals(m).pcs, num: true },
      { k: 'wgt', t: 'Kg', v: (m) => mTotals(m).wgt, h: (m) => n1(mTotals(m).wgt), num: true },
      { k: 'status', t: 'Status', v: (m) => m.status, h: (m) => statusPill(m.status) },
      { k: 'inv', t: 'Billing', v: (m) => S.invoices.some((i) => i.manifestId === m.id) ? 1 : 0, h: (m) => S.invoices.some((i) => i.manifestId === m.id) ? '<span class="pill green">invoiced</span>' : (m.status === 'Delivered' ? '<span class="pill red">unbilled</span>' : '<span class="pill">–</span>') },
    ];
    return `<div class="page-head"><div><h1>Truck manifests</h1><div class="sub">All truck runs this week, import and export</div></div></div>
      <div class="card table-card"><div class="table-head"><h2>${S.manifests.length} manifests</h2>${searchBox('manifests')}</div>
      ${dataTable('manifests', cols, S.manifests.slice().sort((a, b) => b.date.localeCompare(a.date)), { href: (m) => `#/manifest/${m.id}/houses`, per: 15 })}</div>`;
  }

  function viewManifest(id, tab) {
    const m = manifest(id);
    if (!m) return `<div class="empty">Manifest not found</div>`;
    const tabs = [['houses', 'Houses / allocation'], ['addresses', 'Addresses & truck'], ['print', 'Print manifest'], ['cmr', 'Print CMR'], ['docs', 'Documents'], ['milestones', 'Milestones'], ['billing', 'Billing']];
    const t = mTotals(m);
    let body = '';
    if (tab === 'houses') body = manifestHouses(m);
    else if (tab === 'addresses') body = manifestAddresses(m);
    else if (tab === 'print') body = manifestPrint(m);
    else if (tab === 'cmr') body = manifestCmr(m);
    else if (tab === 'docs') body = manifestDocs(m);
    else if (tab === 'milestones') body = manifestMilestones(m);
    else body = manifestBilling(m);
    return `<div class="page-head"><div><h1>Manifest ${m.id} · ${m.truck}</h1>
        <div class="sub">${m.type === 'import' ? 'SLE Import' : 'SLE Export'} · ${DAYS[S.week.indexOf(m.date)] || ''} ${fmtDate(m.date)} · ${m.lines.length} houses · ${t.pcs} pcs · ${n1(t.wgt)} kg · ${statusPill(m.status)}</div></div>
        <a class="btn light" href="#/${m.type}">← Back to SLE ${m.type === 'import' ? 'Import' : 'Export'}</a></div>
      <div class="subtabs no-print">${tabs.map(([k, l]) => `<a href="#/manifest/${m.id}/${k}" class="${k === tab ? 'active' : ''}">${l}</a>`).join('')}</div><div class="tab-body">${body}</div>`;
  }

  function manifestHouses(m) {
    const avail = S.jobs.filter((j) => j.type === m.type && remaining(j).pcs > 0);
    const key = 'alloc-' + m.id;
    const cols = [
      { k: 'ok', t: '', v: () => '', h: (j) => `<button class="btn sm" data-add="${j.id}">+ Add</button>` },
      { k: 'id', t: 'Job number', v: (j) => j.id, h: (j) => `<b>${j.id}</b>` },
      { k: 'hbl', t: 'HBL', v: (j) => j.hbl },
      { k: 'mbl', t: 'MBL', v: (j) => j.mbl },
      { k: 'consignee', t: 'Consignee', v: (j) => j.consignee, wrap: true },
      { k: 'pcs', t: 'Pcs avail.', v: (j) => remaining(j).pcs, num: true },
      { k: 'wgt', t: 'Wgt avail.', v: (j) => remaining(j).wgt, h: (j) => n1(remaining(j).wgt), num: true },
      { k: 'cube', t: 'Cube avail.', v: (j) => remaining(j).cube, h: (j) => n3(remaining(j).cube), num: true },
    ];
    const t = mTotals(m);
    const rows = m.lines.map((l) => { const j = job(l.jobId); return `<tr>
      <td><b>${j.id}</b></td><td>${esc(j.hbl)}</td><td>${esc(j.mbl)}</td><td class="wrap">${esc(j.consignee)}</td>
      <td class="num">${j.pcs}</td><td class="num"><input class="cell" type="number" min="0" max="${j.pcs}" data-line="${j.id}:pcs" value="${l.pcs}"></td>
      <td class="num">${n1(j.wgt)}</td><td class="num"><input class="cell" type="number" step="0.1" data-line="${j.id}:wgt" value="${l.wgt}"></td>
      <td class="num">${n3(j.cube)}</td><td class="num"><input class="cell" type="number" step="0.001" data-line="${j.id}:cube" value="${l.cube}"></td>
      <td class="num"><input class="cell" type="number" min="0" data-line="${j.id}:pallets" value="${l.pallets || 0}" style="width:60px"></td>
      <td><button class="btn sm" data-remove="${j.id}" title="Remove from truck">✕</button></td></tr>`; }).join('');
    return `<div class="card table-card" style="margin-bottom:14px"><div class="table-head"><h2>Allocated jobs on ${m.truck}</h2>
        <div style="display:flex;gap:8px"><select class="input" data-status="${m.id}">${['Planned', 'In transit', 'Delivered'].map((s) => `<option ${s === m.status ? 'selected' : ''}>${s}</option>`).join('')}</select></div></div>
      <div class="table-scroll"><table><thead><tr><th>Job</th><th>HBL</th><th>MBL</th><th>Consignee</th><th class="num">Pcs avail.</th><th class="num">Pcs selected</th><th class="num">Wgt avail.</th><th class="num">Wgt selected</th><th class="num">Cube avail.</th><th class="num">Cube selected</th><th class="num">Pallets</th><th></th></tr></thead>
      <tbody>${rows || '<tr><td colspan="12" class="empty">No jobs on this truck yet. Add them from the list below.</td></tr>'}</tbody>
      <tfoot><tr><td colspan="5">Total · ${m.lines.length} houses</td><td class="num">${t.pcs}</td><td></td><td class="num">${n1(t.wgt)}</td><td></td><td class="num">${n3(t.cube)}</td><td class="num">${t.pallets}</td><td></td></tr></tfoot></table></div></div>
      <div class="card table-card"><div class="table-head"><h2>Available ${m.type} jobs</h2>${searchBox(key)}</div>${dataTable(key, cols, avail)}</div>`;
  }

  function addrBlock(a) { return a ? `<div class="addr"><b>${esc(a.name)}</b>${esc(a.address)}<br>${esc(a.post)} ${esc(a.city)}<br>${esc(a.country)}</div>` : '<div class="addr muted">—</div>'; }
  function manifestParties(m) {
    const custIds = [...new Set(m.lines.map((l) => job(l.jobId).customerId))];
    const sgl = { name: 'SGL Warehouse Amsterdam', address: 'Fokkerweg 300', post: '1438 AN', city: 'Oude Meer', country: 'NL' };
    const pickup = m.type === 'import' ? S.pickups.find((p) => p.id === m.pickup) : sgl;
    const deliver = m.type === 'import' ? (custIds.length === 1 ? customer(custIds[0]) : sgl) : { name: m.lines.length ? job(m.lines[0].jobId).consignee : '—', address: '', post: '', city: m.lines.length ? job(m.lines[0].jobId).destination : '', country: '' };
    return { pickup, deliver, custIds };
  }

  function manifestAddresses(m) {
    const { pickup, deliver } = manifestParties(m);
    return `<div class="card"><div class="form-grid">
      <div class="field"><label>Pickup from</label>${m.type === 'import' ? `<select class="input" data-mf="pickup">${S.pickups.map((p) => `<option value="${p.id}" ${p.id === m.pickup ? 'selected' : ''}>${p.id} – ${esc(p.name)}</option>`).join('')}</select>` : '<input class="input" disabled value="SGL Warehouse Amsterdam">'}</div>
      <div class="field"><label>Deliver to</label><input class="input" disabled value="${esc(deliver.name)}"></div>
      <div class="field"><label>Trucking co</label><select class="input" data-mf="haulier">${S.hauliers.map((h) => `<option ${h === m.haulier ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></div>
      <div>${addrBlock(pickup)}</div><div>${addrBlock(deliver)}</div><div></div>
      <div class="field"><label>Pickup date</label><input class="input" type="datetime-local" data-mf="pickupTime" value="${m.pickupTime}"></div>
      <div class="field"><label>Delivery date</label><input class="input" type="datetime-local" data-mf="deliveryTime" value="${m.deliveryTime}"></div>
      <div class="field"><label>Vehicle registration</label><input class="input" data-mf="vehicle" value="${esc(m.vehicle)}"></div>
      <div class="field"><label>Driver</label><input class="input" data-mf="driver" value="${esc(m.driver)}"></div>
      <div class="field"><label>Truck</label><select class="input" data-mf="truck">${S.trucks[m.type].map((t) => `<option ${t === m.truck ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="field"><label>Status</label><select class="input" data-mf="status">${['Planned', 'In transit', 'Delivered'].map((s) => `<option ${s === m.status ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="field" style="grid-column:1/-1"><label>Notes</label><textarea class="input" rows="3" data-mf="notes">${esc(m.notes)}</textarea></div>
    </div><div style="margin-top:14px"><button class="btn primary" data-savemf="${m.id}">Update</button></div></div>`;
  }

  function manifestPrint(m) {
    const { pickup, deliver } = manifestParties(m);
    const t = mTotals(m);
    return `<div class="no-print" style="margin-bottom:12px"><button class="btn primary" onclick="window.print()">🖨 Print</button></div>
    <div class="doc"><div class="doc-head"><img src="assets/logo.webp" alt=""><div style="text-align:right"><h2>Truck manifest</h2><div class="muted">${m.id} · Page 1</div></div></div>
      <div class="cols"><div><b>Collect from</b><br>${esc(pickup.name)}<br>${esc(pickup.address)}<br>${esc(pickup.post)} ${esc(pickup.city)}</div>
        <div><b>Deliver to</b><br>${esc(deliver.name)}<br>${esc(deliver.address)}<br>${esc(deliver.post)} ${esc(deliver.city)}</div>
        <div><b>Pickup on:</b> ${m.pickupTime.replace('T', ' ')}<br><b>Deliver on:</b> ${m.deliveryTime.replace('T', ' ')}<br><b>Ops ref:</b> ${m.id}<br><b>Truck:</b> ${m.truck}</div></div>
      <div style="margin-bottom:12px"><b>Trucking:</b> ${esc(m.haulier)} ${m.vehicle ? '· ' + esc(m.vehicle) : ''} ${m.driver ? '· ' + esc(m.driver) : ''}<br><b>Notes:</b> ${esc(m.notes)}</div>
      <table><thead><tr><th>Job</th><th>MBL</th><th>HBL</th><th>Consignee</th><th class="num">Pcs</th><th class="num">Wgt</th><th class="num">Cube</th></tr></thead>
      <tbody>${m.lines.map((l) => { const j = job(l.jobId); return `<tr><td>${j.id}</td><td>${esc(j.mbl)}</td><td>${esc(j.hbl)}</td><td>${esc(j.consignee)}</td><td class="num">${l.pcs}</td><td class="num">${n1(l.wgt)}</td><td class="num">${n3(l.cube)}</td></tr>`; }).join('')}</tbody>
      <tfoot><tr><td colspan="4">Total no of shipments: ${m.lines.length}</td><td class="num">${t.pcs}</td><td class="num">${n1(t.wgt)}</td><td class="num">${n3(t.cube)}</td></tr></tfoot></table>
      <div class="sign"><div>Pickup driver – print name</div><div>Trailer number</div><div>Seal number</div><div>Total pcs</div><div>Date</div><div>Time in</div><div>Time out</div><div>Signature</div></div>
      <div class="sign"><div>Warehouse employee – print name</div><div>Signature</div><div>Time</div><div>Pcs</div></div>
      <div class="foot">Printed from SGL Loads &amp; Billing demo on Thursday 17 December 2026</div></div>`;
  }

  function manifestCmr(m) {
    const { pickup, deliver } = manifestParties(m);
    const t = mTotals(m);
    const box = (n, l, v) => `<div class="box"><small>${n}. ${l}</small>${v}</div>`;
    return `<div class="no-print" style="margin-bottom:12px"><button class="btn primary" onclick="window.print()">🖨 Print</button></div>
    <div class="doc cmr"><div class="doc-head"><div><b style="color:var(--red);font-size:20px">CMR</b><div class="muted">Vrachtbrief – Vervoerdocument / International consignment note</div></div><div style="text-align:right"><b>${m.id}</b><br><span class="muted">NL</span></div></div>
      <div class="grid">
        ${box(1, 'Sender (name, address, country)', `${esc(pickup.name)}<br>${esc(pickup.address)}, ${esc(pickup.post)} ${esc(pickup.city)}`)}
        ${box(16, 'Carrier', esc(m.haulier) + (m.vehicle ? '<br>' + esc(m.vehicle) : ''))}
        ${box(2, 'Consignee', `${esc(deliver.name)}<br>${esc(deliver.address)} ${esc(deliver.post)} ${esc(deliver.city)}`)}
        ${box(17, 'Successive carriers', 'SGL REF: ' + m.id)}
        ${box(3, 'Place of delivery', esc(deliver.city))}
        ${box(18, 'Carrier reservations and observations', '')}
        ${box(4, 'Place and date of taking over', `${esc(pickup.city)} · ${m.pickupTime.replace('T', ' ')}`)}
        ${box(5, 'Documents attached', 'Manifest ' + m.id)}
      </div>
      <div class="box" style="min-height:160px"><small>6–12. Marks, packages, goods, gross weight, volume</small>
        <table><thead><tr><th>MAWB</th><th>HAWB</th><th class="num">Pcs</th><th class="num">Kgs</th><th class="num">cbm</th></tr></thead>
        <tbody>${m.lines.map((l) => { const j = job(l.jobId); return `<tr><td>${esc(j.mbl)}</td><td>${esc(j.hbl)}</td><td class="num">${l.pcs}</td><td class="num">${n1(l.wgt)}</td><td class="num">${n3(l.cube)}</td></tr>`; }).join('')}</tbody>
        <tfoot><tr><td colspan="2">Total</td><td class="num">${t.pcs}</td><td class="num">${n1(t.wgt)}</td><td class="num">${n3(t.cube)}</td></tr></tfoot></table></div>
      <div class="grid">${box(13, 'Sender instructions', '')}${box(19, 'Special agreements', '')}${box(21, 'Established in', 'Schiphol · ' + fmtDate(m.date))}${box(14, 'Payment instructions', '☒ Franco')}</div>
      <div class="grid" style="grid-template-columns:1fr 1fr 1fr">${box(22, 'Signature sender', '')}${box(23, 'Signature carrier', '')}${box(24, 'Goods received – signature consignee', '')}</div></div>`;
  }

  function manifestDocs(m) {
    m.docs = m.docs || [];
    return `<div class="card"><div class="dropzone" id="drop"><b style="font-size:26px;color:var(--ink)"><span style="color:var(--red)">▸</span> Drop files</b> <span style="font-size:18px">to upload</span> (or click)<div class="cloud">☁</div><br><small>Demo: files are only listed, not stored</small><input type="file" id="fileIn" multiple hidden></div>
      ${m.docs.length ? `<div style="margin-top:14px">${m.docs.map((d) => `<div class="list-row"><span class="pill">${esc(d.ext)}</span><span class="grow">${esc(d.name)}</span><span class="muted">${esc(d.size)}</span></div>`).join('')}</div>` : ''}</div>`;
  }

  function manifestMilestones(m) {
    const codes = ['CREATED', 'TRUCK ORDERED', 'ARRIVED AT PICKUP', 'PICKED UP', 'ARRIVED AT DELIVERY', 'DELIVERED', 'POD RECEIVED'];
    return `<div class="card"><div class="toolbar"><select class="input" id="msCode">${codes.map((c) => `<option>${c}</option>`).join('')}</select><input class="input" type="datetime-local" id="msAt" value="${m.date}T12:00"><button class="btn primary" data-addms="${m.id}">Add milestone</button></div>
      <ul class="timeline">${m.milestones.slice().sort((a, b) => a.at.localeCompare(b.at)).map((x) => `<li><b>${esc(x.code)}</b> <span class="muted">${x.at.replace('T', ' ')}</span></li>`).join('')}</ul></div>`;
  }

  function manifestBilling(m) {
    const { custIds } = manifestParties(m);
    const invs = S.invoices.filter((i) => i.manifestId === m.id);
    const preview = custIds.map((cid) => {
      const lines = invoiceLinesFor(m, cid);
      const net = lines.reduce((s, l) => s + l.total, 0);
      const inv = invs.find((i) => i.customerId === cid);
      return `<div class="card" style="margin-bottom:12px"><h2>${esc(customer(cid).name)} ${inv ? `<a class="btn sm" href="#/invoice/${inv.id}">${inv.id} →</a>` : '<span class="pill amber">not invoiced</span>'}</h2>
        ${lines.length ? `<table><thead><tr><th>Charge</th><th>Type</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead><tbody>${lines.map((l) => `<tr><td>${esc(l.description)}</td><td>${RATE_TYPES[l.type]}</td><td class="num">${l.qty}</td><td class="num">${eur(l.unit)}</td><td class="num">${eur(l.total)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="4">Net</td><td class="num">${eur(net)}</td></tr></tfoot></table>` : `<div class="empty">No rates for this customer. <a class="btn link" href="#/rates">Add rates →</a></div>`}</div>`;
    }).join('');
    return `<div class="toolbar"><button class="btn primary" data-invoice="${m.id}" ${m.lines.length ? '' : 'disabled'}>Create invoice(s) for this truck</button><span class="muted">One invoice per customer on the truck. Truck price is split by weight.</span></div>${preview || '<div class="empty">No jobs on this truck.</div>'}`;
  }

  function viewChecks() {
    const list = checks();
    const sel = list.find((c) => c.k === ui.check);
    let detail = '';
    if (sel) {
      if (sel.manifests) detail = dataTable('chk', [
        { k: 'id', t: 'Manifest', v: (m) => m.id, h: (m) => `<b>${m.id}</b>` }, { k: 'truck', t: 'Truck', v: (m) => m.truck },
        { k: 'date', t: 'Date', v: (m) => m.date, h: (m) => fmtDate(m.date) }, { k: 'st', t: 'Status', v: (m) => m.status, h: (m) => statusPill(m.status) }], sel.items, { href: (m) => `#/manifest/${m.id}/billing` });
      else if (sel.invoices) detail = dataTable('chk', [
        { k: 'id', t: 'Invoice', v: (i) => i.id, h: (i) => `<b>${i.id}</b>` }, { k: 'c', t: 'Customer', v: (i) => customer(i.customerId).name }, { k: 't', t: 'Total', v: (i) => i.total, h: (i) => eur(i.total), num: true }], sel.items, { href: (i) => `#/invoice/${i.id}` });
      else detail = dataTable('chk', [
        { k: 'id', t: 'Job', v: (j) => j.id, h: (j) => `<b>${j.id}</b>` }, { k: 'type', t: 'Type', v: (j) => j.type }, { k: 'hbl', t: 'HBL', v: (j) => j.hbl }, { k: 'mbl', t: 'MBL', v: (j) => j.mbl },
        { k: 'c', t: 'Consignee', v: (j) => j.consignee, wrap: true }, { k: 'd', t: 'Destination', v: (j) => j.destination }, { k: 's', t: 'Status', v: (j) => j.status, h: (j) => statusPill(j.status) }], sel.items);
    }
    const unbilled = list.find((c) => c.k === 'unbilled').items;
    return `<div class="page-head"><div><h1>Billing Checks</h1><div class="sub">Fix red tiles before generating invoices. Click a tile to see the records.</div></div></div>
      ${searchPanel()}
      <div class="tabs"><button class="active">Status</button></div>
      <div class="tab-body">
        <div class="checks">${list.map((c) => `<div class="check ${!c.ok && c.items.length ? 'bad' : ''}" data-check="${c.k}" style="${ui.check === c.k ? 'outline:3px solid var(--ink);outline-offset:1px' : ''}"><span>${c.t}</span><b>${c.items.length}</b></div>`).join('')}</div>
        <div class="refresh-line" style="justify-content:space-between;flex-wrap:wrap"><div class="refresh-line" style="margin:0"><button class="btn" data-refresh>REFRESH</button><span>Last refreshed by Demo user at ${ui.refreshed || '17/12/2026 10:15:03'} (CET)</span></div>
          <button class="btn primary" data-genall ${unbilled.length ? '' : 'disabled'}>Generate Billing Instructions (${unbilled.length} trucks)</button></div>
      </div>
      ${sel ? `<div class="card table-card"><div class="table-head"><h2>${sel.t}</h2></div>${detail}</div>` : ''}`;
  }

  function searchPanel() {
    return `<div class="panel"><div class="ph">Search</div><div class="pb"><div class="daterange">
      <input class="input" type="date" value="${ui.from || '2026-11-01'}" data-from><input class="input" type="date" value="${ui.to || '2026-12-31'}" data-to>
      <button class="btn" data-refresh>⛉ Search</button></div></div></div>`;
  }

  function viewDashboard() {
    const tab = ui.dashTab || 'data';
    const shippers = new Set(S.jobs.map((j) => j.shipper)), consignees = new Set(S.jobs.map((j) => j.consignee));
    const modes = new Set(S.jobs.map((j) => (j.flight === 'Road' ? 'Road' : 'Air') + j.eta.slice(0, 7)));
    const routes = new Set(S.jobs.map((j) => j.origin + '-' + j.destination));
    let tiles = '';
    if (tab === 'data') tiles = [['green', 'Shippers', shippers.size], ['green', 'Consignees', consignees.size], ['amber', 'Mode Per Month', modes.size], ['amber', 'Route Per Month', routes.size]]
      .map(([c, t, v]) => `<div class="tile ${c}"><span>${t}</span><b>${v}</b></div>`).join('');
    else if (tab === 'status') {
      const by = {}; S.jobs.forEach((j) => { by[j.status] = (by[j.status] || 0) + 1; });
      const ms = {}; S.manifests.forEach((m) => { ms['Truck ' + m.status] = (ms['Truck ' + m.status] || 0) + 1; });
      tiles = Object.entries(by).concat(Object.entries(ms)).map(([t, v]) => `<div class="tile ${/Delivered|Fully/.test(t) ? 'green' : /transit|Partly/.test(t) ? 'amber' : 'blue'}"><span>${t}</span><b>${v}</b></div>`).join('');
    } else {
      const team = [['Import team', S.manifests.filter((m) => m.type === 'import').length + ' trucks'], ['Export team', S.manifests.filter((m) => m.type === 'export').length + ' trucks'], ['Warehouse', S.manifests.filter((m) => m.type === 'import' && m.status === 'Delivered').length + ' received'], ['Billing', S.invoices.length + ' invoices']];
      tiles = team.map(([t, v]) => `<div class="tile"><span>${t}</span><b>${v}</b></div>`).join('');
    }
    return `<div class="page-head"><div><h1>Dashboard</h1></div></div>${searchPanel()}
      <div class="tabs">${[['data', 'Shipment Data'], ['status', 'Statuses'], ['team', 'Team Overview']].map(([k, l]) => `<button data-dash="${k}" class="${k === tab ? 'active' : ''}">${l}</button>`).join('')}</div>
      <div class="tab-body"><div class="tiles">${tiles}</div>
        <div class="refresh-line"><button class="btn" data-refresh>REFRESH</button><span>Last refreshed by Demo user at ${ui.refreshed || '17/12/2026 10:15:03'} (CET)</span></div></div>`;
  }

  const TRACK_FIELDS = { id: 'Job', hbl: 'HBL', mbl: 'MBL', shipper: 'Shipper', consignee: 'Consignee', origin: 'Origin', destination: 'Destination', flight: 'Flight No', status: 'Status' };
  function viewTracking() {
    ui.track = ui.track || { rows: [{ f: 'consignee', v: '' }], logic: 'AND', days: 30, run: false };
    const t = ui.track;
    const rows = t.rows.map((r, i) => `<div style="display:grid;grid-template-columns:260px 1fr auto;gap:10px;margin-bottom:8px">
      <select class="input" data-tf="${i}"><option value="">Fields</option>${Object.entries(TRACK_FIELDS).map(([k, l]) => `<option value="${k}" ${k === r.f ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <input class="input" data-tv="${i}" placeholder="type to select" value="${esc(r.v)}">
      ${i === 0 ? '<button class="btn" data-tadd>✚ Add Item</button>' : `<button class="btn" data-tdel="${i}">✖</button>`}</div>`).join('');
    let results = '';
    if (t.run) {
      const active = t.rows.filter((r) => r.f && r.v);
      const match = (j) => { const tests = active.map((r) => String(j[r.f] || '').toLowerCase().includes(r.v.toLowerCase())); return !tests.length || (t.logic === 'AND' ? tests.every(Boolean) : tests.some(Boolean)); };
      const list = S.jobs.filter(match);
      const mOf = (j) => S.manifests.find((m) => m.lines.some((l) => l.jobId === j.id));
      results = `<div class="card table-card"><div class="table-head"><h2>${list.length} shipments</h2><button class="btn" data-bulkms>✎ Bulk Milestone Update</button></div>${dataTable('track', [
        { k: 'id', t: 'Job', v: (j) => j.id, h: (j) => `<b>${j.id}</b>` }, { k: 'type', t: 'Type', v: (j) => j.type }, { k: 'hbl', t: 'HBL', v: (j) => j.hbl }, { k: 'mbl', t: 'MBL', v: (j) => j.mbl },
        { k: 'c', t: 'Consignee', v: (j) => j.consignee, wrap: true }, { k: 'r', t: 'Route', v: (j) => j.origin + ' → ' + (j.destination || '?') }, { k: 'eta', t: 'ETA', v: (j) => j.eta, h: (j) => fmtDate(j.eta) },
        { k: 'm', t: 'Truck', v: (j) => (mOf(j) || {}).truck || '', h: (j) => { const m = mOf(j); return m ? `<a class="btn link" href="#/manifest/${m.id}/milestones">${m.truck} · ${m.id}</a>` : '<span class="muted">not planned</span>'; } },
        { k: 'ms', t: 'Last milestone', v: (j) => { const m = mOf(j); return m ? m.milestones[m.milestones.length - 1].code : ''; } },
        { k: 's', t: 'Status', v: (j) => j.status, h: (j) => statusPill(j.status) }], list)}</div>`;
    }
    return `<div class="panel" style="max-width:1400px;margin:18px auto"><div class="ph">Search Shipment <span>⌃</span></div><div class="pb">${rows}
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:6px"><button class="btn" data-refresh>Refresh Cache</button><span style="flex:1"></span>
        Logic <select class="input" data-tlogic><option ${t.logic === 'AND' ? 'selected' : ''}>AND</option><option ${t.logic === 'OR' ? 'selected' : ''}>OR</option></select>
        <button class="btn" data-tsearch>🔍 Search</button><button class="btn light" data-treset>↺ Reset</button>
        <input class="input" type="number" style="width:80px" data-tdays value="${t.days}"> Days</div>
      <div class="info">Default searches are limited to shipments in the last ${t.days} days. If you want to go back further please change the Search Days field.</div></div></div>${results}`;
  }

  function viewInvoices() {
    const cols = [
      { k: 'id', t: 'Invoice', v: (i) => i.id, h: (i) => `<b>${i.id}</b>` },
      { k: 'date', t: 'Date', v: (i) => i.date, h: (i) => fmtDate(i.date) },
      { k: 'c', t: 'Customer', v: (i) => customer(i.customerId).name, wrap: true },
      { k: 'm', t: 'Manifest', v: (i) => i.manifestId },
      { k: 'n', t: 'Net', v: (i) => i.net, h: (i) => eur(i.net), num: true },
      { k: 't', t: 'Total incl. VAT', v: (i) => i.total, h: (i) => eur(i.total), num: true },
      { k: 's', t: 'Status', v: (i) => i.status, h: (i) => statusPill(i.status) + (i.manual ? ' <span class="pill red">manual</span>' : '') },
    ];
    const sum = (s) => S.invoices.filter((i) => !s || i.status === s).reduce((a, i) => a + i.total, 0);
    return `<div class="page-head"><div><h1>Invoices</h1><div class="sub">Created from delivered truck manifests using the rate card</div></div>
      <div style="display:flex;gap:8px"><button class="btn" data-csv ${S.invoices.length ? '' : 'disabled'}>Export CSV</button><a class="btn primary" href="#/checks">Generate billing →</a></div></div>
      <div class="stats" style="margin-top:0;grid-template-columns:repeat(4,1fr)">${stat('€', eur(sum()), 'Total', `${S.invoices.length} invoices`)}${stat('✎', eur(sum('Draft')), 'Draft', 'not sent yet')}${stat('✉', eur(sum('Sent')), 'Sent', 'awaiting payment')}${stat('✓', eur(sum('Paid')), 'Paid', '')}</div>
      <div class="card table-card" style="margin-top:14px"><div class="table-head"><h2>All invoices</h2>${searchBox('invoices')}</div>
      ${S.invoices.length ? dataTable('invoices', cols, S.invoices.slice().reverse(), { href: (i) => `#/invoice/${i.id}` }) : '<div class="empty">No invoices yet. Go to <a class="btn link" href="#/checks">Billing checks</a> and press "Generate billing".</div>'}</div>`;
  }

  function viewInvoice(id) {
    const i = S.invoices.find((x) => x.id === id);
    if (!i) return '<div class="empty">Invoice not found</div>';
    const c = customer(i.customerId);
    const m = manifest(i.manifestId);
    return `<div class="page-head"><div><h1>Invoice ${i.id}</h1><div class="sub">${statusPill(i.status)} · manifest <a class="btn link" href="#/manifest/${i.manifestId}/billing">${i.manifestId}</a></div></div>
      <div style="display:flex;gap:8px" class="no-print">
        ${i.status === 'Draft' ? `<button class="btn" data-addline="${i.id}">+ Manual line</button><button class="btn" data-recalc="${i.id}">Recalculate</button><button class="btn primary" data-setinv="${i.id}:Sent">Mark as sent</button>` : ''}
        ${i.status === 'Sent' ? `<button class="btn primary" data-setinv="${i.id}:Paid">Mark as paid</button>` : ''}
        <button class="btn" onclick="window.print()">🖨 Print / PDF</button></div></div>
    <div class="doc"><div class="doc-head"><img src="assets/logo.webp" alt=""><div style="text-align:right"><h2>INVOICE</h2><div class="muted">${i.id}</div></div></div>
      <div class="cols"><div><b>Bill to</b><br>${esc(c.name)}<br>${esc(c.address || '')}<br>${esc(c.post || '')} ${esc(c.city || '')}<br>${esc(c.country || '')}</div>
        <div><b>From</b><br>SGL Warehouse Amsterdam<br>Fokkerweg 300<br>1438 AN Oude Meer, NL</div>
        <div><b>Invoice date:</b> ${fmtDate(i.date)}<br><b>Due date:</b> ${fmtDate(i.due)}<br><b>Truck:</b> ${m ? m.truck + ' · ' + fmtDate(m.date) : ''}<br><b>Jobs:</b> ${i.jobs.join(', ')}</div></div>
      <table><thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead>
      <tbody>${i.lines.map((l) => `<tr><td class="wrap">${esc(l.description)}</td><td class="num">${l.qty}</td><td class="num">${eur(l.unit)}</td><td class="num">${eur(l.total)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">No charges. Add a manual line or rates for this customer.</td></tr>'}</tbody></table>
      <div class="totals"><div><span>Net</span><span>${eur(i.net)}</span></div><div><span>VAT 21%</span><span>${eur(i.vat)}</span></div><div class="grand"><span>Total</span><span>${eur(i.total)}</span></div></div>
      <div class="foot">Demo invoice · fictional data</div></div>`;
  }
  function recomputeInvoice(i) {
    i.net = Math.round(i.lines.reduce((s, l) => s + l.total, 0) * 100) / 100;
    i.vat = Math.round(i.net * 0.21 * 100) / 100; i.total = Math.round((i.net + i.vat) * 100) / 100;
    i.manual = i.lines.some((l) => l.type === 'manual');
  }

  function viewRates() {
    const rows = S.rates.map((r) => `<tr>
      <td><select class="input" data-rate="${r.id}:customerId">${S.customers.map((c) => `<option value="${c.id}" ${c.id === r.customerId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></td>
      <td><select class="input" data-rate="${r.id}:type">${Object.entries(RATE_TYPES).map(([k, v]) => `<option value="${k}" ${k === r.type ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
      <td><input class="input" style="width:100%" data-rate="${r.id}:description" value="${esc(r.description)}"></td>
      <td class="num"><input class="input" type="number" step="0.001" style="width:100px;text-align:right" data-rate="${r.id}:amount" value="${r.amount}"></td>
      <td class="num"><input class="input" type="number" step="1" style="width:80px;text-align:right" data-rate="${r.id}:min" value="${r.min || 0}"></td>
      <td><button class="btn sm" data-delrate="${r.id}">✕</button></td></tr>`).join('');
    return `<div class="page-head"><div><h1>Rate card</h1><div class="sub">Four price types: per shipment (house), per truck run, per kg (with minimum) and fixed. Changes apply to new invoices.</div></div>
      <button class="btn primary" data-addrate>+ Add rate</button></div>
      <div class="card table-card"><div class="table-scroll"><table><thead><tr><th>Customer</th><th>Type</th><th>Description</th><th class="num">Rate (€)</th><th class="num">Minimum (€)</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  function viewWarehouse() {
    const stock = [];
    S.manifests.filter((m) => m.type === 'import' && m.status === 'Delivered').forEach((m, mi) => m.lines.forEach((l, li) => {
      const j = job(l.jobId); stock.push({ j, l, m, loc: `A${String(mi + 1).padStart(2, '0')}-${String(li + 1).padStart(2, '0')}` });
    }));
    const cols = [
      { k: 'loc', t: 'Location', v: (s) => s.loc, h: (s) => `<b>${s.loc}</b>` }, { k: 'job', t: 'Job', v: (s) => s.j.id }, { k: 'hbl', t: 'HBL', v: (s) => s.j.hbl },
      { k: 'c', t: 'Customer', v: (s) => s.j.consignee, wrap: true }, { k: 'pcs', t: 'Pcs', v: (s) => s.l.pcs, num: true },
      { k: 'wgt', t: 'Kg', v: (s) => s.l.wgt, h: (s) => n1(s.l.wgt), num: true }, { k: 'in', t: 'Received', v: (s) => s.m.date, h: (s) => fmtDate(s.m.date) },
      { k: 'tr', t: 'Truck', v: (s) => s.m.truck, h: (s) => `<a class="btn link" href="#/manifest/${s.m.id}/houses">${s.m.truck} · ${s.m.id}</a>` },
    ];
    return `<div class="page-head"><div><h1>Inventory · SGL AMS WH</h1><div class="sub">Pieces received from delivered import trucks</div></div></div>
      <div class="card table-card"><div class="table-head"><h2>${stock.reduce((s, x) => s + x.l.pcs, 0)} pcs in stock</h2>${searchBox('wh')}</div>${dataTable('wh', cols, stock)}</div>`;
  }

  // ---------- router ----------
  function render() {
    const parts = (location.hash.replace(/^#\/?/, '') || '').split('/');
    const r = parts[0] || 'overview';
    let html;
    switch (r) {
      case 'import': case 'export': html = viewPlanning(r); break;
      case 'manifests': html = viewManifests(); break;
      case 'manifest': html = viewManifest(parts[1], parts[2] || 'houses'); break;
      case 'checks': html = viewChecks(); break;
      case 'invoices': html = viewInvoices(); break;
      case 'invoice': html = viewInvoice(parts[1]); break;
      case 'rates': html = viewRates(); break;
      case 'warehouse': html = viewWarehouse(); break;
      case 'dashboard': html = viewDashboard(); break;
      case 'tracking': html = viewTracking(); break;
      default: html = viewOverview();
    }
    app.innerHTML = html;
    const navKey = { manifest: 'manifests', invoice: 'invoices' }[r] || r;
    $$('.sidebar nav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === navKey));
    const activeLink = $(`.sidebar nav a[data-nav="${navKey}"]`);
    const grp = activeLink && activeLink.closest('.group');
    if (grp && !grp.classList.contains('open')) { $$('.sidebar .group').forEach((g) => g.classList.remove('open')); grp.classList.add('open'); }
    const CR = { overview: ['Notifications'], checks: ['SCS Billing', 'Billing Checks'], invoices: ['SCS Billing', 'Invoices'], rates: ['SCS Billing', 'Rate Card'], dashboard: ['Shipment', 'Dashboard'], tracking: ['Shipment', 'Tracking'],
      manifests: ['Trucking', 'Trucking Manifest'], import: ['Trucking', 'SLE Import'], export: ['Trucking', 'SLE Export'], warehouse: ['Warehouse', 'Inventory'] };
    let crumbs = CR[navKey] ? CR[navKey].slice() : [];
    if (r === 'manifest') { const m = manifest(parts[1]); crumbs = ['Trucking', m ? `<a href="#/${m.type}">SLE ${m.type === 'import' ? 'Import' : 'Export'}</a>` : '', 'Manifest Details']; }
    if (r === 'invoice') crumbs = ['SCS Billing', '<a href="#/invoices">Invoices</a>', parts[1]];
    $('#crumbs').innerHTML = '<a href="#/">⌂ Home</a>' + crumbs.map((c) => `<span class="sep">›</span>${c}`).join('');
    bindDocs();
  }
  function rerender(keepFocus) {
    const f = document.activeElement; const sel = f && f.dataset && f.dataset.search;
    const pos = sel ? f.selectionStart : 0;
    render();
    if (keepFocus && sel) { const el = $(`[data-search="${sel}"]`); if (el) { el.focus(); el.setSelectionRange(pos, pos); } }
  }
  function route() { return (location.hash.replace(/^#\/?/, '') || '').split('/'); }

  function bindDocs() {
    const drop = $('#drop'); if (!drop) return;
    const m = manifest(route()[1]);
    const addFiles = (files) => { m.docs = m.docs || []; Array.from(files).forEach((f) => m.docs.push({ name: f.name, ext: (f.name.split('.').pop() || '').toUpperCase(), size: Math.round(f.size / 1024) + ' KB' })); save(); render(); toast('Files added'); };
    drop.onclick = () => $('#fileIn').click();
    $('#fileIn').onchange = (e) => addFiles(e.target.files);
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); addFiles(e.dataTransfer.files); };
  }

  // ---------- events ----------
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-sort],[data-page],[data-day],[data-truck],[data-allocate],[data-add],[data-remove],[data-savemf],[data-addms],[data-invoice],[data-check],[data-genall],[data-setinv],[data-recalc],[data-addline],[data-addrate],[data-delrate],[data-csv],[data-go],[data-ann],[data-refresh],[data-dash],[data-tadd],[data-tdel],[data-tsearch],[data-treset],[data-bulkms],[data-href]');
    if (!t || t.closest('#modal')) return;
    const d = t.dataset;
    if (e.target.matches('input[type=checkbox]')) return;
    if (d.sort) { const [k, c] = d.sort.split(':'); const s = ui.sort[k]; ui.sort[k] = { k: c, dir: s && s.k === c ? -s.dir : 1 }; render(); }
    else if (d.page) { const [k, p] = d.page.split(':'); ui.page[k] = +p; render(); }
    else if (d.day) { const [type, i] = d.day.split(':'); ui.day[type] = +i; render(); }
    else if (d.truck) {
      const type = route()[0]; const day = S.week[ui.day[type]];
      const ids = [...ui.sel].filter((id) => job(id) && job(id).type === type);
      const m = openOrCreateManifest(type, d.truck, day, ids);
      ids.forEach((id) => ui.sel.delete(id));
      if (ids.length) toast(`${ids.length} jobs allocated to ${d.truck}`);
      location.hash = `#/manifest/${m.id}/houses`;
    }
    else if (d.allocate) {
      const type = d.allocate; const day = S.week[ui.day[type]];
      modal(`<h3>Allocate ${[...ui.sel].length} jobs to a truck</h3><p class="muted">${DAYS[ui.day[type]]} ${fmtDate(day)}</p>
        <div class="trucks">${S.trucks[type].map((tr) => `<div class="truck" data-pick="${tr}"><div class="code">🚚 ${tr}</div><div class="meta">${S.manifests.some((m) => m.type === type && m.truck === tr && m.date === day) ? 'has manifest' : 'empty'}</div></div>`).join('')}</div>
        <div class="foot"><button class="btn light" data-close>Cancel</button></div>`, (mo) => {
        $$('[data-pick]', mo).forEach((el) => el.onclick = () => {
          const ids = [...ui.sel].filter((id) => job(id) && job(id).type === type);
          const m = openOrCreateManifest(type, el.dataset.pick, day, ids);
          ui.sel.clear(); closeModal(); toast(`${ids.length} jobs allocated to ${el.dataset.pick}`);
          location.hash = `#/manifest/${m.id}/houses`;
        });
      });
    }
    else if (d.add) { const m = manifest(route()[1]); allocate(m, job(d.add)); save(); render(); toast(`${d.add} added to ${m.truck}`); }
    else if (d.remove) { const m = manifest(route()[1]); unallocate(m, d.remove); save(); render(); toast(`${d.remove} removed`); }
    else if (d.savemf) {
      const m = manifest(d.savemf); const old = m.status;
      $$('[data-mf]').forEach((el) => { m[el.dataset.mf] = el.value; });
      if (old !== m.status) m.milestones.push({ code: m.status.toUpperCase(), at: m.date + 'T' + new Date().toTimeString().slice(0, 5) });
      save(); render(); toast('Manifest updated');
    }
    else if (d.addms) { const m = manifest(d.addms); m.milestones.push({ code: $('#msCode').value, at: $('#msAt').value }); save(); render(); }
    else if (d.invoice) { const m = manifest(d.invoice); const c = createInvoices(m); save(); render(); toast(c.length ? `${c.length} invoice(s) created` : 'Already invoiced'); }
    else if (d.check) { ui.check = ui.check === d.check ? null : d.check; ui.page.chk = 1; render(); }
    else if (d.genall !== undefined) {
      const ms = checks().find((c) => c.k === 'unbilled').items; let n = 0;
      ms.forEach((m) => { n += createInvoices(m).length; }); save(); toast(`${n} invoices generated`); location.hash = '#/invoices';
    }
    else if (d.setinv) { const [id, st] = d.setinv.split(':'); S.invoices.find((i) => i.id === id).status = st; save(); render(); toast('Invoice ' + st.toLowerCase()); }
    else if (d.recalc) {
      const i = S.invoices.find((x) => x.id === d.recalc); const manual = i.lines.filter((l) => l.type === 'manual');
      i.lines = invoiceLinesFor(manifest(i.manifestId), i.customerId).concat(manual); recomputeInvoice(i); save(); render(); toast('Recalculated with current rates');
    }
    else if (d.addline) {
      modal(`<h3>Manual invoice line</h3><div class="field"><label>Description</label><input class="input" id="mlD" style="width:100%" value="Waiting time"></div>
        <div class="form-grid" style="margin-top:10px"><div class="field"><label>Qty</label><input class="input" id="mlQ" type="number" value="1"></div><div class="field"><label>Rate €</label><input class="input" id="mlR" type="number" step="0.01" value="45"></div></div>
        <div class="foot"><button class="btn light" data-close>Cancel</button><button class="btn primary" id="mlOk">Add</button></div>`, (mo) => {
        $('#mlOk', mo).onclick = () => {
          const i = S.invoices.find((x) => x.id === d.addline); const q = +$('#mlQ').value, r = +$('#mlR').value;
          i.lines.push({ type: 'manual', description: $('#mlD').value, qty: q, unit: r, total: Math.round(q * r * 100) / 100 });
          recomputeInvoice(i); save(); closeModal(); render();
        };
      });
    }
    else if (d.addrate !== undefined) { S.rates.push({ id: 'R' + Date.now(), customerId: S.customers[0].id, type: 'fixed', description: 'New charge', amount: 0, min: 0 }); save(); render(); }
    else if (d.delrate) { S.rates = S.rates.filter((r) => r.id !== d.delrate); save(); render(); }
    else if (d.csv !== undefined) {
      const rows = [['Invoice', 'Date', 'Customer', 'Manifest', 'Net', 'VAT', 'Total', 'Status']].concat(S.invoices.map((i) => [i.id, i.date, customer(i.customerId).name, i.manifestId, i.net, i.vat, i.total, i.status]));
      const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = 'invoices.csv'; a.click();
    }
    else if (d.go) location.hash = d.go;
    else if (d.refresh !== undefined) { const n = new Date(); ui.refreshed = `17/12/2026 ${n.toTimeString().slice(0, 8)}`; render(); toast('Refreshed'); }
    else if (d.dash) { ui.dashTab = d.dash; render(); }
    else if (d.tadd !== undefined) { ui.track.rows.push({ f: '', v: '' }); render(); }
    else if (d.tdel) { ui.track.rows.splice(+d.tdel, 1); render(); }
    else if (d.tsearch !== undefined) { ui.track.run = true; ui.page.track = 1; render(); }
    else if (d.treset !== undefined) { ui.track = null; render(); }
    else if (d.bulkms !== undefined) {
      const codes = ['TRUCK ORDERED', 'ARRIVED AT PICKUP', 'PICKED UP', 'ARRIVED AT DELIVERY', 'DELIVERED', 'POD RECEIVED'];
      modal(`<h3>Bulk milestone update</h3><p class="muted">Adds the milestone to every truck that carries a shipment from the search result.</p><div class="field"><label>Milestone</label><select class="input" id="bmC">${codes.map((c) => `<option>${c}</option>`).join('')}</select></div>
        <div class="foot"><button class="btn light" data-close>Cancel</button><button class="btn primary" id="bmOk">Update</button></div>`, (mo) => {
        $('#bmOk', mo).onclick = () => {
          const t = ui.track; const active = t.rows.filter((r) => r.f && r.v);
          const ids = new Set(S.jobs.filter((j) => { const tests = active.map((r) => String(j[r.f] || '').toLowerCase().includes(r.v.toLowerCase())); return !tests.length || (t.logic === 'AND' ? tests.every(Boolean) : tests.some(Boolean)); }).map((j) => j.id));
          const ms = S.manifests.filter((m) => m.lines.some((l) => ids.has(l.jobId)));
          ms.forEach((m) => m.milestones.push({ code: $('#bmC').value, at: m.date + 'T' + new Date().toTimeString().slice(0, 5) }));
          save(); closeModal(); render(); toast(`Milestone added to ${ms.length} trucks`);
        };
      });
    }
    else if (d.ann) { const a = window.ANNOUNCEMENTS.find((x) => x.title === d.ann); modal(`<span class="pill">${esc(a.cat)}</span><h3 style="margin-top:10px">${esc(a.title)}</h3><p class="muted">${esc(a.by)} · ${fmtDate(a.on)} ${a.on.slice(11, 16)}</p><p>${esc(a.body)}</p><div class="foot"><button class="btn primary" data-close>Close</button></div>`); }
    else if (d.href && !e.target.closest('a,button,input,select')) location.hash = d.href;
  });

  document.addEventListener('input', (e) => {
    const d = e.target.dataset;
    if (d.search !== undefined) { ui.search[d.search] = e.target.value; ui.page[d.search] = 1; rerender(true); }
    else if (d.tv !== undefined) { ui.track.rows[+d.tv].v = e.target.value; }
  });
  document.addEventListener('change', (e) => {
    const d = e.target.dataset;
    if (d.sel !== undefined) { e.target.checked ? ui.sel.add(d.sel) : ui.sel.delete(d.sel); render(); }
    else if (d.selall !== undefined) { $$('[data-sel]').forEach((c) => { if (!c.disabled) (e.target.checked ? ui.sel.add(c.dataset.sel) : ui.sel.delete(c.dataset.sel)); }); render(); }
    else if (d.tf !== undefined) { ui.track.rows[+d.tf].f = e.target.value; }
    else if (d.tlogic !== undefined) { ui.track.logic = e.target.value; }
    else if (d.tdays !== undefined) { ui.track.days = +e.target.value || 30; render(); }
    else if (d.onlyday !== undefined) { ui.onlyDay[d.onlyday] = e.target.checked; ui.page['plan-' + d.onlyday] = 1; render(); }
    else if (d.status) { const m = manifest(d.status); m.status = e.target.value; m.milestones.push({ code: m.status.toUpperCase(), at: m.date + 'T' + new Date().toTimeString().slice(0, 5) }); save(); render(); toast('Status: ' + m.status); }
    else if (d.line) {
      const [jid, f] = d.line.split(':'); const m = manifest(route()[1]); const l = m.lines.find((x) => x.jobId === jid); const j = job(jid);
      const old = +l[f]; let v = Math.max(0, +e.target.value || 0);
      if (f !== 'pallets') { const max = j[f] - j.allocated[f] + old; v = Math.min(v, max); j.allocated[f] = Math.round((j.allocated[f] - old + v) * 1000) / 1000; }
      l[f] = v; refreshJobStatus(j); save(); render();
    }
    else if (d.rate) { const [id, f] = d.rate.split(':'); const r = S.rates.find((x) => x.id === id); r[f] = ['amount', 'min'].includes(f) ? +e.target.value : e.target.value; save(); toast('Rate saved'); }
  });

  $$('.sidebar .group > .top').forEach((b) => b.onclick = () => { document.body.classList.remove('mini'); b.parentElement.classList.toggle('open'); });
  $('#collapse').onclick = () => document.body.classList.toggle('mini');
  $('#resetDemo').onclick = () => { if (confirm('Restore the original demo data?')) { S = Store.reset(); ui.sel.clear(); render(); toast('Demo data restored'); } };
  window.addEventListener('hashchange', () => { window.scrollTo(0, 0); render(); });
  render();
})();
