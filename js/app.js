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
  function newManifest(type, truck, date, manifestType) {
    const last = S.manifests.map((x) => +x.id.slice(2)).reduce((a, b) => Math.max(a, b), 4120);
    const imp = type === 'import';
    const m = { id: 'CD' + String(last + 1).padStart(8, '0'), type, truck, date, status: 'Planned', manifestType,
      pickupParty: imp ? 'NLHICAMS' : 'NLSGLAMS', pickupAddr: imp ? 'A1' : 'A5', deliverParty: imp ? 'NLSGLAMS' : '', deliverAddr: imp ? 'A5' : '',
      pickup: imp ? S.pickups[0].id : '', haulier: 'JAN DE RIJK B.V.', vehicleType: 'BOX', pickupTime: date + 'T07:00', deliveryTime: date + 'T10:30',
      driver: '', vehicle: '', pickupBy: '', deliveredBy: '', refs: { acc: '', ops: '', confirmed: false }, notes: '', lines: [], docs: [], pod: null,
      milestones: [{ code: 'CREATED', at: date + 'T' + new Date().toTimeString().slice(0, 5) }], invoiceId: null };
    S.manifests.push(m);
    return m;
  }
  const party = (id) => S.parties.find((p) => p.id === id);
  const addrOf = (pid, aid) => { const p = party(pid); return p ? (p.addresses.find((a) => a.id === aid) || null) : null; };
  const vtype = (id) => S.vehicleTypes.find((v) => v.id === id) || { name: '', cost: 0 };

  function openTruckTypes() {
    const rows = S.vehicleTypes.map((v, i) => ui.ttEdit === i
      ? `<tr><td><input class="input" id="ttName" value="${esc(v.name)}" style="width:100%"></td><td class="num"><input class="input" id="ttCost" type="number" value="${v.cost}" style="width:90px"></td><td><button class="btn sm" data-ttsave="${i}">Save</button> <button class="btn sm light" data-ttcancel>Cancel</button></td></tr>`
      : `<tr><td>${esc(v.name)}</td><td class="num">${eur(v.cost)}</td><td><button class="btn sm" title="Edit" data-ttedit="${i}">✎</button> <button class="btn sm primary" title="Delete" data-ttdel="${i}">🗑</button></td></tr>`).join('');
    modal(`<h3 style="color:var(--red);font-weight:500">Truck Types</h3>
      <div style="display:flex;gap:8px;margin-bottom:10px"><input class="input" id="ttNew" placeholder="Enter truck type"><input class="input" id="ttNewCost" type="number" placeholder="Cost € per run" style="width:140px"><button class="btn" id="ttAdd">Save</button></div>
      <div class="card table-card"><table><thead><tr><th>Truck Type</th><th class="num">Cost per run</th><th style="width:110px"></th></tr></thead><tbody>${rows}</tbody></table>
      <div class="pager"><span>Showing 1 to ${S.vehicleTypes.length} of ${S.vehicleTypes.length} entries</span></div></div>
      <div class="foot"><button class="btn light" data-close>Close</button></div>`, (mo) => {
      $('#ttAdd', mo).onclick = () => { const n = $('#ttNew', mo).value.trim(); if (!n) return; S.vehicleTypes.push({ id: 'VT' + Date.now(), name: n, maxKg: 0, cost: +$('#ttNewCost', mo).value || 0 }); save(); openTruckTypes(); toast('Truck type added'); };
      $$('[data-ttedit]', mo).forEach((b) => b.onclick = () => { ui.ttEdit = +b.dataset.ttedit; openTruckTypes(); });
      $$('[data-ttcancel]', mo).forEach((b) => b.onclick = () => { ui.ttEdit = null; openTruckTypes(); });
      $$('[data-ttsave]', mo).forEach((b) => b.onclick = () => { const v = S.vehicleTypes[+b.dataset.ttsave]; v.name = $('#ttName', mo).value; v.cost = +$('#ttCost', mo).value || 0; ui.ttEdit = null; save(); openTruckTypes(); });
      $$('[data-ttdel]', mo).forEach((b) => b.onclick = () => { const v = S.vehicleTypes[+b.dataset.ttdel]; if (S.manifests.some((m) => m.vehicleType === v.id)) { toast('In use on a manifest, cannot delete'); return; } S.vehicleTypes.splice(+b.dataset.ttdel, 1); save(); openTruckTypes(); });
    });
    $('#modal').onclick = (e) => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) { closeModal(); render(); } };
  }

  function saveMfForm() {
    const r = route(); if (r[0] !== 'manifest') return; const m = manifest(r[1]); if (!m) return;
    $$('[data-mf]').forEach((el) => { m[el.dataset.mf] = el.value; });
    $$('[data-mfd]').forEach((el) => { const f = el.dataset.mfd; const t = $(`[data-mft="${f}"]`); m[f] = (el.value || m.date) + 'T' + ((t && t.value) || '00:00'); });
    if (m.status !== 'Planned' && !m.pickupBy) m.pickupBy = m.driver || m.haulier;
    save();
  }

  function openOrCreateManifest(type, truck, date, jobIds) {
    let m = S.manifests.find((x) => x.type === type && x.truck === truck && x.date === date);
    if (!m) {
      const last = S.manifests.map((x) => +x.id.slice(2)).reduce((a, b) => Math.max(a, b), 4120);
      m = newManifest(type, truck, date, type === 'import' ? 'PortCollection' : 'CustomerCollection');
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
    else m.lines.push({ jobId: j.id, pcs: r.pcs, wgt: r.wgt, cube: r.cube, pallets: 0, slac: r.pcs, customsRef: '', customsStatus: '', isDG: false, security: '', dims: '', refText: j.custRef || '', goods: '' });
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

  const MF_FIELDS = { deliverTo: 'Deliver To', deliveryDate: 'Delivery Date', hawb: 'HAWB', it: 'IT Number', job: 'Job Number', id: 'Manifest Number', mawb: 'MAWB', pickupDate: 'Pickup Date', pickupFrom: 'Pickup From', podDate: 'POD Date', trucker: 'Trucker' };
  // Each field returns the list of values a manifest has for it (line-level fields return one value per house).
  function mfValues(m, f) {
    const L = m.lines.map((l) => job(l.jobId));
    switch (f) {
      case 'deliverTo': return [(party(m.deliverParty) || {}).name || ''];
      case 'deliveryDate': return [fmtDate(m.deliveryTime)];
      case 'hawb': return L.map((j) => j.hbl);
      case 'it': return L.map((j) => j.itNumber);
      case 'job': return L.map((j) => j.id);
      case 'id': return [m.id];
      case 'mawb': return L.map((j) => j.mbl);
      case 'pickupDate': return [fmtDate(m.pickupTime)];
      case 'pickupFrom': return [(party(m.pickupParty) || {}).name || ''];
      case 'podDate': return [m.pod ? fmtDate(m.pod.at) : ''];
      case 'trucker': return [m.haulier];
      default: return [];
    }
  }
  function viewManifests() {
    ui.mf = ui.mf || { rows: [{ f: '', v: '' }, { f: '', v: '' }, { f: '', v: '' }], applied: [], mtype: '' };
    const F = ui.mf;
    let list = S.manifests.slice().sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    F.applied.forEach((r) => { list = list.filter((m) => mfValues(m, r.f).some((v) => String(v || '').toLowerCase() === r.v.toLowerCase())); });
    if (F.mtype) list = list.filter((m) => m.manifestType === F.mtype);
    const pName = (pid) => (party(pid) || { name: '' }).name;
    const cols = [
      { k: 'id', t: 'Manifest', v: (m) => m.id, h: (m) => `<a class="btn link" href="#/manifest/${m.id}/houses"><b>${m.id}</b></a>` },
      { k: 'mt', t: 'Type', v: (m) => m.manifestType, h: (m) => `<span class="pill ${m.type === 'import' ? 'blue' : 'amber'}">${esc(m.manifestType)}</span>` },
      { k: 'pf', t: 'Pickup From', v: (m) => pName(m.pickupParty), wrap: true },
      { k: 'dt', t: 'Deliver To', v: (m) => pName(m.deliverParty), wrap: true },
      { k: 'pd', t: 'Pickup Date', v: (m) => m.pickupTime, h: (m) => fmtDate(m.pickupTime) },
      { k: 'pb', t: 'Pickup By', v: (m) => m.pickupBy },
      { k: 'dd', t: 'Delivery Date', v: (m) => m.deliveryTime, h: (m) => fmtDate(m.deliveryTime) },
      { k: 'db', t: 'Delivered By', v: (m) => m.deliveredBy },
      { k: 'tr', t: 'Trucker', v: (m) => m.haulier },
      { k: 'vt', t: 'Vehicle Type', v: (m) => vtype(m.vehicleType).name },
      { k: 'st', t: 'Status', v: (m) => m.status, h: (m) => statusPill(m.status) },
      { k: 'act', t: '', v: () => '', h: (m) => `<span style="display:inline-flex;gap:4px"><a class="btn sm" title="Print" href="#/manifest/${m.id}/print">🖨</a><a class="btn sm" title="Edit" href="#/manifest/${m.id}/houses">✎</a><a class="btn sm" title="Documents" href="#/manifest/${m.id}/docs">📎</a><button class="btn sm" title="Delete" data-delmf="${m.id}">✕</button></span>` },
    ];
    const fieldRows = F.rows.map((r, i) => {
      const opts = r.f ? [...new Set(S.manifests.flatMap((m) => mfValues(m, r.f)).filter(Boolean))].sort() : [];
      return `<div style="display:grid;grid-template-columns:minmax(200px,1fr) minmax(260px,2fr) 40px;gap:10px;margin-bottom:8px">
        <select class="input" data-mff="${i}"><option value="">Select</option>${Object.entries(MF_FIELDS).sort((a, b) => a[1].localeCompare(b[1])).map(([k, l]) => `<option value="${k}" ${k === r.f ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <select class="input" data-mfv="${i}"><option value="">Select an Option</option>${opts.map((o) => `<option ${o === r.v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>
        ${i ? `<button class="btn" data-mfdel="${i}">✖</button>` : '<span></span>'}</div>`;
    }).join('');
    return `<div class="page-head"><div><h1>Trucking Manifests</h1><div class="sub">Search, create and print truck manifests</div></div></div>
      <div class="panel"><div class="ph">Trucking Manifests <span>⌃</span></div><div class="pb">${fieldRows}
        <div style="display:flex;gap:8px;justify-content:flex-end;align-items:center"><span class="muted" style="margin-right:auto">${F.applied.length ? 'Found ' + list.length + ' manifest(s)' : 'All conditions must match (AND)'}</span><button class="btn" data-mfsearch>🔍 Search</button><button class="btn light" data-mfreset>↺ Reset</button><button class="btn" data-mfadd>✚ Add Search Item</button></div></div></div>
      <div class="card table-card"><div class="table-head"><span>${F.applied.length ? 'Filtered: ' + F.applied.map((r) => MF_FIELDS[r.f] + ' = ' + esc(r.v)).join(' · ') : 'All manifests'}</span>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${searchBox('manifests', 'Search…')}
          <button class="btn light" data-mfxls>⇩ Download to Excel</button><button class="btn light" data-trucktypes>⛟ Truck Types</button>
          <select class="input" data-mftype><option value="">-Manifest Type-</option>${S.manifestTypes.map((t) => `<option ${t === F.mtype ? 'selected' : ''}>${t}</option>`).join('')}</select>
          <button class="btn primary" data-newmf>✚ Add New Manifest</button></div></div>
      ${dataTable('manifests', cols, list, { per: 10 })}</div>`;
  }

  function viewManifest(id, tab) {
    const m = manifest(id);
    if (!m) return `<div class="empty">Manifest not found</div>`;
    const tabs = [['houses', 'Allocation'], ['references', 'References'], ['addresses', 'Addresses'], ['print', 'Print Manifest'], ['cmr', 'Print CMR'], ['docs', 'Add Documents'], ['milestones', 'Milestones'], ['pod', 'POD'], ['billing', 'Billing']];
    const t = mTotals(m);
    let body = '';
    const step = { houses: ['', 'references'], references: ['houses', 'addresses'], addresses: ['references', 'print'] }[tab];
    if (tab === 'houses') body = manifestHouses(m);
    else if (tab === 'references') body = manifestRefs(m);
    else if (tab === 'pod') body = manifestPod(m);
    else if (tab === 'addresses') body = manifestAddresses(m);
    else if (tab === 'print') body = manifestPrint(m);
    else if (tab === 'cmr') body = manifestCmr(m);
    else if (tab === 'docs') body = manifestDocs(m);
    else if (tab === 'milestones') body = manifestMilestones(m);
    else body = manifestBilling(m);
    const titles = { houses: 'Manifest Allocation', references: 'Manifest References', addresses: 'Manifest Address' };
    return `<div class="page-head"><div><h1>${titles[tab] || 'Manifest'} - ${m.id} · ${m.truck}</h1>
        <div class="sub">${esc(m.manifestType || '')} · ${m.type === 'import' ? 'SLE Import' : 'SLE Export'} · ${DAYS[S.week.indexOf(m.date)] || ''} ${fmtDate(m.date)} · ${m.lines.length} houses · ${t.pcs} pcs · ${n1(t.wgt)} kg · ${statusPill(m.status)}</div></div>
        <a class="btn light" href="#/${m.type}">← Back to SLE ${m.type === 'import' ? 'Import' : 'Export'}</a></div>
      <div class="subtabs no-print">${tabs.map(([k, l]) => `<a href="#/manifest/${m.id}/${k}" class="${k === tab ? 'active' : ''}">${l}</a>`).join('')}</div><div class="tab-body">${body}
      ${step ? `<div class="no-print" style="display:flex;justify-content:flex-end;gap:4px;margin-top:16px"><button class="btn light" ${step[0] ? `data-step="${m.id}:${step[0]}"` : 'disabled'}>← Prev</button><button class="btn" data-step="${m.id}:${step[1]}">${tab === 'addresses' ? 'Finish → Print' : 'Next →'}</button></div>` : ''}</div>`;
  }

  function manifestHouses(m) {
    const avail = S.jobs.filter((j) => j.type === m.type && remaining(j).pcs > 0);
    const key = 'alloc-' + m.id;
    const cols = [
      { k: 'ok', t: '', v: () => '', h: (j) => `<button class="tick" title="Allocate to this manifest" data-add="${j.id}">✔</button>` },
      { k: 'id', t: 'JobNumber', v: (j) => j.id },
      { k: 'hbl', t: 'HBL', v: (j) => j.hbl },
      { k: 'mbl', t: 'MBL', v: (j) => j.mbl },
      { k: 'consignee', t: 'Consignee', v: (j) => j.consignee, wrap: true },
      { k: 'pcs', t: 'PcsAvailable', v: (j) => remaining(j).pcs },
      { k: 'wgt', t: 'WgtAvailable', v: (j) => remaining(j).wgt, h: (j) => remaining(j).wgt.toFixed(2) },
      { k: 'cube', t: 'CubeAvailable', v: (j) => remaining(j).cube, h: (j) => remaining(j).cube.toFixed(2) },
    ];
    const t = mTotals(m);
    const rows = m.lines.map((l) => { const j = job(l.jobId); return `<tr>
      <td>${j.id}</td><td>${esc(j.hbl)}</td><td>${esc(j.mbl)}</td><td class="wrap">${esc(j.consignee)}</td>
      <td>${j.pcs}</td><td class="y"><input class="cell" type="number" min="0" max="${j.pcs}" data-line="${j.id}:pcs" value="${l.pcs}"></td>
      <td>${j.wgt.toFixed(2)}</td><td class="y"><input class="cell" type="number" step="0.1" data-line="${j.id}:wgt" value="${l.wgt}"></td>
      <td>${j.cube.toFixed(2)}</td><td class="y"><input class="cell" type="number" step="0.001" data-line="${j.id}:cube" value="${l.cube}"></td>
      <td class="y"><input class="cell" type="number" min="0" data-line="${j.id}:pallets" value="${l.pallets || 0}" style="width:60px"></td>
      <td class="y"><input class="cell" type="number" min="0" data-line="${j.id}:slac" value="${l.slac != null ? l.slac : l.pcs}" style="width:60px"></td>
      <td style="white-space:nowrap"><button class="icon-btn" title="Dimensions, references, goods" data-dims="${j.id}">📦</button><button class="icon-btn red" title="Remove" data-remove="${j.id}">🗑</button></td></tr>`; }).join('');
    return `<div class="card table-card"><div class="table-head"><span>Display 10 records</span><span>Search: ${searchBox(key, '')}</span></div>${dataTable(key, cols, avail)}</div>
      <h2 class="section-title">☞ Allocated Jobs</h2>
      <div class="card table-card"><div class="table-scroll"><table class="blue-head"><thead><tr><th>JobNumber</th><th>HBL</th><th>MBL</th><th>Consignee</th><th>PcsAvailable</th><th>PcsSelected</th><th>WgtAvailable</th><th>WgtSelected</th><th>CubeAvailable</th><th>CubeSelected</th><th>Pallets</th><th>SLAC</th><th></th></tr></thead>
      <tbody>${rows || '<tr><td colspan="13" class="empty">No data available in table</td></tr>'}</tbody>
      ${m.lines.length ? `<tfoot><tr><td colspan="5">Total · ${m.lines.length} houses</td><td>${t.pcs}</td><td></td><td>${n1(t.wgt)}</td><td></td><td>${n3(t.cube)}</td><td>${t.pallets}</td><td>${m.lines.reduce((a, l) => a + (+l.slac || 0), 0)}</td><td></td></tr></tfoot>` : ''}</table></div></div>
      <div class="no-print" style="margin-top:10px"><label class="muted">Truck status <select class="input" data-status="${m.id}">${['Planned', 'In transit', 'Delivered'].map((x) => `<option ${x === m.status ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>`;
  }

  function addrBlock(a) { return a ? `<div class="addr"><b>${esc(a.name)}</b>${esc(a.address)}<br>${esc(a.post)} ${esc(a.city)}<br>${esc(a.country)}</div>` : '<div class="addr muted">—</div>'; }
  function manifestParties(m) {
    const custIds = [...new Set(m.lines.map((l) => job(l.jobId).customerId))];
    const sgl = { name: 'SGL Warehouse Amsterdam', address: 'Fokkerweg 300', post: '1438 AN', city: 'Oude Meer', country: 'NL' };
    const empty = { name: '—', address: '', post: '', city: '', country: '' };
    const pickup = addrOf(m.pickupParty, m.pickupAddr) || (m.type === 'import' ? empty : sgl);
    const deliver = addrOf(m.deliverParty, m.deliverAddr) || (m.type === 'import' ? sgl : empty);
    return { pickup, deliver, custIds };
  }

  function manifestAddresses(m) {
    const pp = party(m.pickupParty), dp = party(m.deliverParty);
    const box = (a) => `<div class="addr" style="display:grid;grid-template-columns:90px 1fr;gap:0 10px">${['Name', 'Address 1', 'Address 2', 'Address 3', 'City', 'Post Code', 'Country'].map((l, i) => `<b>${l}</b><span>${a ? esc([a.name, a.address, '', '', a.city, a.post, a.country][i]) : ''}</span>`).join('')}</div>`;
    // Searchable like hiCloud's chosen-select: type part of the name or code (828 parties).
    const partyLabel = (p) => p ? `${p.name} (${p.id})` : '';
    const partySel = (k, v) => `<input class="input" list="partyList" data-mfp="${k}" placeholder="Type name or code…" value="${esc(partyLabel(party(v)))}" autocomplete="off">`;
    const partyList = `<datalist id="partyList">${S.parties.map((p) => `<option value="${esc(partyLabel(p))}"></option>`).join('')}</datalist>`;
    const addrSel = (k, p, v) => `<select class="input" data-mfa="${k}"><option value="">Select</option>${(p ? p.addresses : []).map((a) => `<option value="${a.id}" ${a.id === v ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>`;
    const dt = (v) => (v || '').slice(0, 10), tm = (v) => (v || '').slice(11, 16);
    return `${partyList}<div class="form-grid" style="grid-template-columns:repeat(4,1fr)">
        <div class="field"><label>Pickup From</label>${partySel('pickupParty', m.pickupParty)}</div>
        <div class="field"><label>Select Pickup Address</label>${addrSel('pickupAddr', pp, m.pickupAddr)}</div>
        <div class="field"><label>Deliver To</label>${partySel('deliverParty', m.deliverParty)}</div>
        <div class="field"><label>Select Delivery Address</label>${addrSel('deliverAddr', dp, m.deliverAddr)}</div></div>
      <div class="form-grid" style="grid-template-columns:1fr 1fr;margin-top:14px">
        <div class="panel" style="margin:0"><div class="ph" style="font-size:14px">Pickup Address Details</div><div class="pb">${box(addrOf(m.pickupParty, m.pickupAddr))}</div></div>
        <div class="panel" style="margin:0"><div class="ph" style="font-size:14px">Delivery Address Details</div><div class="pb">${box(addrOf(m.deliverParty, m.deliverAddr))}</div></div></div>
      <div class="form-grid" style="grid-template-columns:1fr 1fr;margin-top:16px;gap:10px 40px">
        <div class="field"><label>Trucking Co</label><input class="input" list="truckerList" data-mfh placeholder="Type trucker name or code…" value="${esc(m.haulier || '')}" autocomplete="off"><datalist id="truckerList">${(window.TRUCKER_LIST || []).map(([c, n]) => `<option value="${esc(n)}">${esc(c)}</option>`).join('')}</datalist></div>
        <div class="field"><label>Pickup Time</label><input class="input" type="time" data-mft="pickupTime" value="${tm(m.pickupTime)}"></div>
        <div class="field"><label>Pickup Date</label><input class="input" type="date" data-mfd="pickupTime" value="${dt(m.pickupTime)}"></div>
        <div class="field"><label>Delivery Time</label><input class="input" type="time" data-mft="deliveryTime" value="${tm(m.deliveryTime)}"></div>
        <div class="field"><label>Delivery Date</label><input class="input" type="date" data-mfd="deliveryTime" value="${dt(m.deliveryTime)}"></div>
        <div class="field"><label>Vehicle Registration</label><input class="input" data-mf="vehicle" value="${esc(m.vehicle)}"></div>
        <div class="field"><label>Driver</label><input class="input" data-mf="driver" value="${esc(m.driver)}"></div>
        <div class="field"><label>Vehicle Type</label><select class="input" data-mf="vehicleType"><option value="">-Select-</option>${S.vehicleTypes.map((v) => `<option value="${v.id}" ${v.id === m.vehicleType ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Truck slot</label><select class="input" data-mf="truck">${S.trucks[m.type].map((t) => `<option ${t === m.truck ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="field"><label>Manifest Type</label><select class="input" data-mf="manifestType">${S.manifestTypes.map((t) => `<option ${t === m.manifestType ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="field"><label>Status</label><select class="input" data-mf="status">${['Planned', 'In transit', 'Delivered'].map((x) => `<option ${x === m.status ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div></div>
        <div class="field" style="grid-column:1/-1"><label>Notes</label><textarea class="input" rows="4" data-mf="notes">${esc(m.notes)}</textarea></div></div>
      <div style="margin-top:12px"><button class="btn primary" data-savemf="${m.id}">Update</button></div>`;
  }

  function manifestRefs(m) {
    m.refs = m.refs || { acc: '', ops: '', confirmed: false };
    const rows = m.lines.map((l) => { const j = job(l.jobId); return `<tr><td>${j.id}</td><td>${esc(j.hbl)}</td>
      <td><input class="cell" style="width:150px;text-align:left" data-ref="${j.id}:customsRef" value="${esc(l.customsRef || '')}"></td>
      <td><select class="cell" style="width:100px" data-ref="${j.id}:customsStatus">${['', 'T1', 'Cleared', 'Hold'].map((o) => `<option ${o === (l.customsStatus || '') ? 'selected' : ''}>${o}</option>`).join('')}</select></td>
      <td class="wrap">${esc(j.custRef || j.consignee)}</td>
      <td><select class="cell" style="width:70px" data-ref="${j.id}:isDG"><option value="">No</option><option value="1" ${l.isDG ? 'selected' : ''}>Yes</option></select></td>
      <td><select class="cell" style="width:90px" data-ref="${j.id}:security">${['', 'SPX', 'SCO', 'SHR'].map((o) => `<option ${o === (l.security || '') ? 'selected' : ''}>${o}</option>`).join('')}</select></td></tr>`; }).join('');
    return `<div style="display:flex;gap:30px;align-items:center;flex-wrap:wrap;margin-bottom:14px">
        <label>Accounting Reference <input class="input" data-mref="acc" value="${esc(m.refs.acc)}"></label>
        <label>Operations Reference <input class="input" data-mref="ops" value="${esc(m.refs.ops)}"></label>
        <label>Confirmed OK <input type="checkbox" data-mref="confirmed" ${m.refs.confirmed ? 'checked' : ''}></label></div>
      <div class="table-scroll"><table><thead><tr><th>Job</th><th>House</th><th>Customs Ref</th><th>Customs Status</th><th>Customer Reference</th><th>Is DG</th><th>Security Check</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" class="empty">No houses allocated yet. Go back to Allocation.</td></tr>'}</tbody></table></div>`;
  }

  function manifestPod(m) {
    const p = m.pod;
    return `<div class="form-grid">
      <div class="field"><label>POD status</label>${p ? '<span class="pill green">Received</span>' : (m.status === 'Delivered' ? '<span class="pill red">Missing</span>' : '<span class="pill">Not delivered yet</span>')}</div>
      <div class="field"><label>Signed by</label><input class="input" id="podBy" value="${esc(p ? p.signedBy : '')}"></div>
      <div class="field"><label>Signed at</label><input class="input" type="datetime-local" id="podAt" value="${p ? p.at : m.date + 'T10:30'}"></div>
      <div class="field" style="grid-column:1/-1"><label>POD file</label>${p && p.file ? `📄 ${esc(p.file)}` : '<span class="muted">none</span>'} <input type="file" id="podFile" style="margin-left:10px"></div></div>
      <div style="margin-top:12px;display:flex;gap:8px"><button class="btn primary" data-podsave="${m.id}">Save POD</button>${p ? `<button class="btn light" data-podclear="${m.id}">Remove POD</button>` : ''}</div>`;
  }

  // Code 39 barcode as inline SVG (same symbology as the hiCloud print).
  const C39 = { '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw', '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
    A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn', K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn',
    N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn', U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn', '-': 'nwnnnnwnw', '*': 'nwnnwnwnn' };
  function barcode39(text, h = 40) {
    let x = 0, bars = '';
    ('*' + text.toUpperCase() + '*').split('').forEach((ch) => { const pat = C39[ch] || C39['-'];
      pat.split('').forEach((w, i) => { const wd = w === 'w' ? 3 : 1; if (i % 2 === 0) bars += `<rect x="${x}" y="0" width="${wd}" height="${h}"/>`; x += wd; }); x += 1; });
    return `<svg class="barcode" viewBox="0 0 ${x} ${h}" width="${x * 1.1}" height="${h}" preserveAspectRatio="none">${bars}</svg>`;
  }
  function printedBy() { return `Printed by <i>Demo user on Thursday December 17th 2026</i>`; }
  function addrLines(a) { return a ? [a.name, a.address, a.city, a.post].filter(Boolean).map(esc).join('<br>') : ''; }

  function manifestPrint(m) {
    const { pickup, deliver } = manifestParties(m);
    const t = mTotals(m);
    const showRef = ui.showRef !== false, showDim = ui.showDim !== false;
    const dt = (v) => v ? v.replace('T', ' ') + ':00.000' : '';
    const st = (l) => l.customsStatus || '—';
    // Dims / References / Goods rows are printed only when they are filled in.
    const items = m.lines.map((l) => { const j = job(l.jobId); return `<tr><td>${j.id}</td><td>${esc(j.mbl)}</td><td>${esc(j.hbl)}</td><td class="r">${l.pcs}</td><td class="r">${n1(l.wgt)}</td><td class="r">${(+l.cube || 0).toFixed(1)}</td><td class="c">${esc(st(l))}</td></tr>
      ${showDim && l.dims ? `<tr class="dims"><td colspan="7"><strong>Dims:</strong> ${esc(l.dims)}</td></tr>` : ''}
      ${showRef && (l.refText || l.goods) ? `<tr class="dimsref"><td colspan="4">${l.refText ? `<strong>References:</strong> ${esc(l.refText)}` : ''}</td><td colspan="3">${l.goods ? `<strong>Goods:</strong> ${esc(l.goods)}` : ''}</td></tr>` : ''}`; }).join('');
    const byStatus = {};
    m.lines.forEach((l) => { const k = st(l); const g = byStatus[k] = byStatus[k] || { n: 0, pcs: 0, wgt: 0, cube: 0 }; g.n++; g.pcs += +l.pcs || 0; g.wgt += +l.wgt || 0; g.cube += +l.cube || 0; });
    const customsRef = (m.lines.find((l) => l.customsRef) || {}).customsRef || '';
    const line = (label, w = 1) => `<div class="sl" style="flex:${w}"><span>${label}</span><i></i></div>`;
    return `<div class="print-bar no-print"><span>Manifest A4</span><button class="btn primary big-print" onclick="window.print()">🖨 Print Manifest</button><button class="btn big-print ghost" onclick="window.print()" title="In the print dialog choose Save as PDF">⬇ Save as PDF</button><a class="btn big-print ghost" href="#/manifest/${m.id}/cmr">🖨 Print CMR</a></div><div class="page-a4 print-manifest">
      <table class="ph-head"><tr><td style="width:60%"><img src="assets/logo.webp" alt="" style="height:52px"></td>
        <td class="r"><div class="mf-no">${m.id}</div><div class="muted c" style="text-align:right;padding-right:40px">Page 1</div>
          <div class="no-print" style="text-align:right;margin-top:4px"><a class="print-ico" onclick="window.print()" title="Print">🖨 Print</a></div><div class="mf-bc">${barcode39('NL' + m.id)}</div></td></tr></table>
      <table class="ph-addr"><tr><td style="width:33%"><b>Collect From</b><br>${addrLines(pickup)}</td><td style="width:32%"><b>Deliver To</b><br>${addrLines(deliver)}</td>
        <td><b>Pickup on:</b> ${dt(m.pickupTime)}<br><b>Deliver on:</b> ${dt(m.deliveryTime)}<br><b>Acc Ref:</b> ${esc((m.refs || {}).acc || '')}<br><b>Ops Ref:</b> ${esc((m.refs || {}).ops || '')}<br><b>Customs Ref:</b> ${esc(customsRef)}</td></tr></table>
      <p><b>Trucking:</b> ${esc(m.haulier)}</p><p><b>Notes:</b> ${esc(m.notes || '')}</p>
      <div class="det-head"><b>Details</b><span class="no-print"><label><input type="checkbox" data-showref ${showRef ? 'checked' : ''}> Show Reference</label> <label><input type="checkbox" data-showdim ${showDim ? 'checked' : ''}> Show Dimensions</label></span></div>
      <table class="print_item_list"><thead><tr><th style="width:70px">JOB</th><th style="width:120px">MBL</th><th style="width:120px">HBL</th><th class="r" style="width:40px">PCS</th><th class="r" style="width:55px">WGT</th><th class="r" style="width:50px">CUBE</th><th class="c">Status</th></tr></thead>
        <tbody>${items}<tr class="tot"><td colspan="3"><b>TOTAL NO OF SHIPMENTS</b></td><td colspan="4" class="r"><b>${m.lines.length} Shipments &nbsp; ${t.pcs} Pcs &nbsp; ${n1(t.wgt)}Kg Wgt &nbsp; ${t.cube.toFixed(2)} Cube</b></td></tr></tbody></table>
      <table class="print_item_list mf-status"><thead><tr><th>Status</th><th>Total Shipments</th><th>Total Pcs</th><th>Total Wgt(KG)</th><th>Total Cube</th></tr></thead>
        <tbody>${Object.entries(byStatus).map(([k, g]) => `<tr><td>${esc(k)}</td><td>${g.n}</td><td>${g.pcs}</td><td>${n1(g.wgt)}</td><td>${g.cube.toFixed(2)}</td></tr>`).join('')}</tbody></table>
      <div class="sign-box"><b>Pickup Driver</b>
        <div class="sr">${line('Print Name:')}${line('Trailer Number:')}${line('Seal Number:')}</div>
        <div class="sr">${line('Total PCS:')}${line('Date:')}${line('Time In:')}${line('Time Out:')}</div><hr>
        <div class="sr"><div style="flex:1"><b>Warehouse Information</b><br>Warehouse Employee</div>${line('Time In:', 1.4)}${line('Time Out:', 1.4)}</div>
        <div class="sr">${line('Print Name:', 1.3)}${line('Signature:', 1.3)}${line('Time:', .7)}${line('PCS:', .7)}</div></div>
      <div class="printed-by">${printedBy()}</div></div>`;
  }

  function manifestCmr(m) {
    const { pickup, deliver } = manifestParties(m);
    const t = mTotals(m);
    const pos = (l, tp, w, extra = '') => `style="left:${(l / 794 * 100).toFixed(2)}%;top:${(tp / 1123 * 100).toFixed(2)}%;width:${(w / 794 * 100).toFixed(2)}%;${extra}"`;
    const one = (a) => a ? `${esc(a.address)} ${esc(a.post)} ${esc(a.city)}` : '';
    const loose = Math.max(0, m.lines.length - t.pallets);
    const MAXR = 9, shown = m.lines.slice(0, m.lines.length > MAXR ? MAXR - 1 : MAXR), more = m.lines.length - shown.length;
    return `<div class="print-bar no-print"><span>CMR A4<small>Form background is for preview only. Only the text is printed, onto your pre-printed CMR.</small></span><button class="btn primary big-print" onclick="window.print()">🖨 Print CMR</button><button class="btn big-print ghost" onclick="window.print()" title="In the print dialog choose Save as PDF">⬇ Save as PDF</button><a class="btn big-print ghost" href="#/manifest/${m.id}/print">🖨 Print Manifest</a></div><div class="page-a4 print-cmr"><img src="assets/cmr-blank.jpg" alt="" class="cmr-bg">
      <a class="no-print print-ico" style="position:absolute;right:1%;top:0.5%" onclick="window.print()" title="Print">🖨 Print</a>
      <div class="f big" ${pos(560, 8, 60)}>XXXX</div>
      <div class="f" ${pos(90, 58, 330)}><b>${esc(pickup.name)}</b><br>${esc(pickup.address)}<br>${esc(pickup.city)}<br>${esc(pickup.post)}</div>
      <div class="f" ${pos(90, 152, 330)}><b>${esc(deliver.name)}</b><br>${one(deliver)}</div>
      <div class="f" ${pos(90, 255, 330)}>${esc(deliver.city || '')}</div>
      <div class="f" ${pos(250, 318, 170)}>${esc(pickup.post || '')} ${esc(pickup.city || '')}</div>
      <div class="f" ${pos(90, 382, 330)}>As Per Attached Manifest <b>Documents</b><br><b>Customs Ref:</b> As Per Attached Manifest</div>
      <div class="f" ${pos(435, 152, 330)}><b>${esc(m.haulier)}</b>${m.vehicle ? '<br>' + esc(m.vehicle) : ''}<br>${esc(vtype(m.vehicleType).name)}</div>
      <div class="f" ${pos(435, 255, 330)}>HIC REF: ${m.id}</div>
      <div class="f" ${pos(90, 450, 680)}><table class="cmr-goods"><tr><th>JOB</th><th>MBL</th><th>HBL</th><th class="r">PCS</th><th class="r">WGT</th><th class="r">CUBE</th><th>STATUS</th></tr>
        ${shown.map((l) => { const j = job(l.jobId); return `<tr><td>${j.id}</td><td>${esc(j.mbl)}</td><td>${esc(j.hbl)}</td><td class="r">${l.pcs}</td><td class="r">${n1(l.wgt)}</td><td class="r">${(+l.cube || 0).toFixed(2)}</td><td>${esc(l.customsStatus || '')}</td></tr>`; }).join('')}
        ${more ? `<tr><td colspan="7">+ ${more} more house(s) – as per attached manifest</td></tr>` : ''}
        <tr class="tot"><td colspan="3"><b>Total ${m.lines.length} house(s)</b></td><td class="r"><b>${t.pcs}</b></td><td class="r"><b>${n1(t.wgt)} Kgs</b></td><td class="r"><b>${t.cube.toFixed(2)} cbm</b></td><td></td></tr></table>
        <div style="margin-top:6px">Delivery Ref: ${esc((m.refs || {}).ops || '')} &nbsp;&nbsp; <b>Dims:</b> as per attached manifest</div>
        <div style="text-align:center;margin:4px 0">Total of ${t.pcs} cartons Packed onto ${t.pallets} Pallets &amp; ${loose} Loose</div></div>
      <div class="f big" ${pos(90, 893, 20)}>X</div>
      <div class="f" ${pos(250, 938, 170)}>${new Date(m.pickupTime).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
      <div class="f small" ${pos(88, 980, 220)}><b>${esc(pickup.name)}</b><br>${esc(pickup.address)}<br><br>Demo user</div>
      <div class="f small" ${pos(318, 980, 220)}>${esc(m.haulier)}<br>Naam: ${esc(m.driver || '')}<br><br>Kenteken: ${esc(m.vehicle || '')}</div>
      <div class="f small" ${pos(548, 1010, 220)}>${esc(deliver.name)}</div></div>`;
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


  // ---------- SLE Shipping ----------
  function viewShipping() {
    const exp = S.jobs.filter((j) => j.type === 'export');
    const mOf = (j) => S.manifests.find((m) => m.lines.some((l) => l.jobId === j.id));
    const cnt = (st) => exp.filter((j) => (j.booking ? j.booking.status : 'Not booked') === st).length;
    const cols = [
      { k: 'id', t: 'Job', v: (j) => j.id, h: (j) => `<b>${j.id}</b>` }, { k: 'c', t: 'Consignee', v: (j) => j.consignee, wrap: true },
      { k: 'd', t: 'Destination', v: (j) => j.destination }, { k: 'p', t: 'PCs', v: (j) => j.pcs, num: true }, { k: 'w', t: 'Wgt', v: (j) => j.wgt, h: (j) => n1(j.wgt), num: true },
      { k: 'tr', t: 'Truck', v: (j) => (mOf(j) || {}).truck || '', h: (j) => { const m = mOf(j); return m ? `<a class="btn link" href="#/manifest/${m.id}/houses">${m.truck}</a>` : '<span class="muted">—</span>'; } },
      { k: 'ca', t: 'Carrier', v: (j) => j.booking ? j.booking.carrier : '', h: (j) => `<select class="cell" style="width:160px;text-align:left" data-bk="${j.id}:carrier"><option value=""></option>${S.carriers.map((c) => `<option ${j.booking && j.booking.carrier === c ? 'selected' : ''}>${c}</option>`).join('')}</select>` },
      { k: 'br', t: 'Booking Ref', v: (j) => j.booking ? j.booking.ref : '', h: (j) => `<input class="cell" style="width:110px;text-align:left" data-bk="${j.id}:ref" value="${esc(j.booking ? j.booking.ref : '')}">` },
      { k: 'etd', t: 'ETD', v: (j) => j.booking ? j.booking.etd : '', h: (j) => `<input class="cell" type="date" style="width:140px" data-bk="${j.id}:etd" value="${j.booking ? j.booking.etd : ''}">` },
      { k: 'st', t: 'Shipping Status', v: (j) => j.booking ? j.booking.status : 'Not booked', h: (j) => `<select class="cell" style="width:120px;text-align:left" data-bk="${j.id}:status">${['Not booked', 'Booked', 'Loaded', 'Departed'].map((o) => `<option ${(j.booking ? j.booking.status : 'Not booked') === o ? 'selected' : ''}>${o}</option>`).join('')}</select>` },
    ];
    return `<div class="page-head"><div><h1>SLE Shipping</h1><div class="sub">Bookings for export shipments: carrier, booking reference, ETD and status</div></div></div>
      <div class="tiles" style="margin-bottom:16px">${[['red', 'Not booked'], ['blue', 'Booked'], ['amber', 'Loaded'], ['green', 'Departed']].map(([c, t]) => `<div class="tile ${c}"><span>${t}</span><b>${cnt(t)}</b></div>`).join('')}</div>
      <div class="card table-card"><div class="table-head"><h2>☰ Export shipments</h2>${searchBox('ship')}</div>${dataTable('ship', cols, exp)}</div>`;
  }

  // ---------- POD ----------
  function viewPod() {
    const list = S.manifests.filter((m) => m.status !== 'Planned').sort((a, b) => b.date.localeCompare(a.date));
    const cols = [
      { k: 'id', t: 'Manifest', v: (m) => m.id, h: (m) => `<b>${m.id}</b>` }, { k: 'tr', t: 'Truck', v: (m) => m.truck }, { k: 'd', t: 'Date', v: (m) => m.date, h: (m) => fmtDate(m.date) },
      { k: 'to', t: 'Deliver To', v: (m) => (party(m.deliverParty) || { name: '' }).name, wrap: true }, { k: 'h', t: 'Trucker', v: (m) => m.haulier },
      { k: 'st', t: 'Status', v: (m) => m.status, h: (m) => statusPill(m.status) },
      { k: 'pod', t: 'POD', v: (m) => m.pod ? 1 : 0, h: (m) => m.pod ? `<span class="pill green">Received</span> <span class="muted">${esc(m.pod.signedBy)} · ${m.pod.at.replace('T', ' ')}</span>` : (m.status === 'Delivered' ? '<span class="pill red">Missing</span>' : '<span class="pill amber">Awaiting delivery</span>') },
      { k: 'a', t: '', v: () => '', h: (m) => `<a class="btn sm" href="#/manifest/${m.id}/pod">${m.pod ? 'View' : 'Upload POD'}</a>` },
    ];
    const missing = list.filter((m) => m.status === 'Delivered' && !m.pod).length;
    return `<div class="page-head"><div><h1>POD</h1><div class="sub">Proof of delivery per truck</div></div></div>
      <div class="tiles" style="margin-bottom:16px"><div class="tile green"><span>POD received</span><b>${list.filter((m) => m.pod).length}</b></div><div class="tile ${missing ? 'red' : ''}"><span>POD missing</span><b>${missing}</b></div><div class="tile amber"><span>In transit</span><b>${list.filter((m) => m.status === 'In transit').length}</b></div></div>
      <div class="card table-card"><div class="table-head"><h2>☰ Delivered / in transit trucks</h2>${searchBox('pod')}</div>${dataTable('pod', cols, list)}</div>`;
  }

  // ---------- Cost / Sale ----------
  function costSale(m) {
    const o = m.cs || {};
    const custs = [...new Set(m.lines.map((l) => job(l.jobId).customerId))];
    const inv = S.invoices.filter((i) => i.manifestId === m.id);
    const calcSale = inv.length ? inv.reduce((a, i) => a + i.net, 0) : custs.reduce((a, c) => a + invoiceLinesFor(m, c).reduce((x, l) => x + l.total, 0), 0);
    const cost = o.cost != null && o.cost !== '' ? +o.cost : (vtype(m.vehicleType).cost || 150);
    const sale = o.sale != null && o.sale !== '' ? +o.sale : Math.round(calcSale * 100) / 100;
    return { cost, sale, margin: Math.round((sale - cost) * 100) / 100, invoiced: inv.length > 0, manual: o.sale != null && o.sale !== '',
      billTo: o.billTo || (custs.length === 1 ? custs[0] : custs.length ? 'MULTI' : ''), taxCode: o.taxCode || 'NL21' };
  }
  function viewCostSale() {
    const list = S.manifests.slice().sort((a, b) => b.date.localeCompare(a.date));
    const tot = list.reduce((t, m) => { const c = costSale(m); return { cost: t.cost + c.cost, sale: t.sale + c.sale }; }, { cost: 0, sale: 0 });
    const delName = (m) => { const a = addrOf(m.deliverParty, m.deliverAddr); return a ? a.name : ((party(m.deliverParty) || {}).name || ''); };
    const cols = [
      { k: 'ty', t: 'Type', v: (m) => m.type === 'import' ? 'SLETrucking' : 'TruckManifest' },
      { k: 'id', t: 'Manifest No', v: (m) => m.id },
      { k: 'dn', t: 'Del Name', v: delName, wrap: true },
      { k: 'dd', t: 'Date Deliver', v: (m) => m.status === 'Delivered' ? m.deliveryTime : '', h: (m) => m.status === 'Delivered' ? fmtDate(m.deliveryTime) + ' ' + m.deliveryTime.slice(11, 16) : '' },
      { k: 'tr', t: 'Trucker', v: (m) => m.haulier, wrap: true },
      { k: 'pd', t: 'POD Date', v: (m) => m.pod ? m.pod.at : '', h: (m) => m.pod ? fmtDate(m.pod.at) : '' },
      { k: 'pn', t: 'POD Name', v: (m) => m.pod ? m.pod.signedBy : '' },
      { k: 'c', t: 'Cost', v: (m) => costSale(m).cost, h: (m) => costSale(m).cost.toFixed(2), num: true },
      { k: 's', t: 'Sale', v: (m) => costSale(m).sale, h: (m) => { const c = costSale(m); return c.sale.toFixed(2) + (c.invoiced || c.manual ? '' : '<span class="muted" title="estimate from rate card">*</span>'); }, num: true },
      { k: 'm', t: 'Margin', v: (m) => costSale(m).margin, h: (m) => { const c = costSale(m); return `<b style="color:${c.margin < 0 ? 'var(--red)' : 'var(--green)'}">${c.margin.toFixed(2)}</b>`; }, num: true },
      { k: 'b', t: 'Bill To Acc', v: (m) => costSale(m).billTo },
      { k: 'tc', t: 'Tax Code', v: (m) => costSale(m).taxCode },
      { k: 'a', t: '', v: () => '', h: (m) => `<span style="display:inline-flex;gap:4px"><button class="btn sm" title="Edit cost / sale" data-csedit="${m.id}">✎</button><a class="btn sm" style="background:var(--amber);border-color:var(--amber)" title="Details" href="#/manifest/${m.id}/billing">i</a></span>` },
    ];
    return `<div class="page-head"><div><h1>Cost/Sale</h1><div class="sub">Truck cost against sale per manifest. * = sale estimated from the rate card until invoiced.</div></div></div>
      <div class="tiles" style="margin-bottom:16px"><div class="tile"><span>Total cost</span><b>${eur(tot.cost)}</b></div><div class="tile blue"><span>Total sale</span><b>${eur(tot.sale)}</b></div><div class="tile ${tot.sale - tot.cost < 0 ? 'red' : 'green'}"><span>Margin</span><b>${eur(tot.sale - tot.cost)}</b></div></div>
      <div class="card table-card"><div class="table-head"><span>Display 10 records</span><span>Search: ${searchBox('cs', '')}</span></div>${dataTable('cs', cols, list, { per: 10 })}</div>`;
  }

  // ---------- Report ----------
  const REPORTS = {
    trucks: { t: 'Trucks per day', rows: () => S.week.map((d, i) => [DAYS[i] + ' ' + fmtDate(d), S.manifests.filter((m) => m.date === d).length]) },
    kg: { t: 'Kg per customer', rows: () => S.customers.map((c) => [c.name, Math.round(S.jobs.filter((j) => j.customerId === c.id).reduce((a, j) => a + j.wgt, 0))]) },
    inv: { t: 'Invoiced per customer (net €)', rows: () => S.customers.map((c) => [c.name, Math.round(S.invoices.filter((i) => i.customerId === c.id).reduce((a, i) => a + i.net, 0))]) },
    haul: { t: 'Trucks per trucker', rows: () => S.hauliers.map((h) => [h, S.manifests.filter((m) => m.haulier === h).length]).filter((r) => r[1] > 0) },
    origin: { t: 'Import shipments per origin', rows: () => { const o = {}; S.jobs.filter((j) => j.type === 'import').forEach((j) => { o[j.origin] = (o[j.origin] || 0) + 1; }); return Object.entries(o).sort((a, b) => b[1] - a[1]); } },
  };
  function viewReport() {
    const k = ui.report || 'trucks'; const R = REPORTS[k]; const rows = R.rows(); const max = Math.max(1, ...rows.map((r) => r[1]));
    return `<div class="page-head"><div><h1>Report</h1><div class="sub">Pick a report, view it and download it to Excel</div></div></div>
      <div class="panel"><div class="ph">Report</div><div class="pb daterange"><select class="input" data-report>${Object.entries(REPORTS).map(([id, r]) => `<option value="${id}" ${id === k ? 'selected' : ''}>${r.t}</option>`).join('')}</select>
        <button class="btn light" data-repxls>⇩ Download to Excel</button></div></div>
      <div class="card table-card"><div class="table-head"><h2>${R.t}</h2></div><table><thead><tr><th>Item</th><th class="num">Value</th><th style="width:45%"></th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${esc(r[0])}</td><td class="num">${r[1].toLocaleString('en-GB')}</td><td><div style="height:12px;border-radius:3px;background:var(--tab);width:${r[1] / max * 100}%"></div></td></tr>`).join('')}</tbody></table></div>`;
  }

  // ---------- Shipment Maps ----------
  const LOC = { CNPVG: [121.8, 31.1, 'Shanghai'], JPFUK: [130.4, 33.6, 'Fukuoka'], JPNRT: [140.4, 35.8, 'Tokyo Narita'], JPKIX: [135.2, 34.4, 'Osaka'], VNHAN: [105.8, 21.2, 'Hanoi'], HKHKG: [113.9, 22.3, 'Hong Kong'], CNSZX: [113.8, 22.6, 'Shenzhen'],
    NLAMS: [4.8, 52.3, 'Amsterdam'], NLTLB: [5.1, 51.6, 'Tilburg'], NLRTM: [4.5, 51.9, 'Rotterdam'], GBLHR: [-0.45, 51.5, 'London'], GBPND: [-3.6, 51.5, 'Pencoed'], JPTYO: [139.7, 35.7, 'Tokyo'], ILTLV: [34.9, 32.0, 'Tel Aviv'], IETUA: [-8.5, 52.7, 'Ireland'],
    DEREG: [12.1, 49.0, 'Regensburg'], USJFK: [-73.8, 40.6, 'New York'], CHBSL: [7.5, 47.6, 'Basel'], FRCDG: [2.5, 49.0, 'Paris'], FRPAR: [2.35, 48.85, 'Paris'], DEFRA: [8.6, 50.0, 'Frankfurt'] };
  function viewMaps() {
    const dir = ui.mapDir || 'import';
    const lanes = {}; S.jobs.filter((j) => j.type === dir).forEach((j) => { const k = j.origin + '>' + (j.destination || '?'); lanes[k] = lanes[k] || { n: 0, kg: 0 }; lanes[k].n++; lanes[k].kg += j.wgt; });
    const W = 1000, H = 500, x = (lon) => (lon + 180) / 360 * W, y = (lat) => (90 - lat) / 180 * H;
    let svg = '';
    for (let lo = -180; lo <= 180; lo += 30) svg += `<line x1="${x(lo)}" y1="0" x2="${x(lo)}" y2="${H}" stroke="#e5e8ec"/>`;
    for (let la = -60; la <= 90; la += 30) svg += `<line x1="0" y1="${y(la)}" x2="${W}" y2="${y(la)}" stroke="#e5e8ec"/>`;
    const pts = new Set();
    Object.entries(lanes).forEach(([k, v]) => { const [o, d] = k.split('>'); if (!LOC[o] || !LOC[d]) return; pts.add(o); pts.add(d);
      const [x1, y1, x2, y2] = [x(LOC[o][0]), y(LOC[o][1]), x(LOC[d][0]), y(LOC[d][1])]; const mx = (x1 + x2) / 2, my = Math.min(y1, y2) - 40;
      svg += `<path d="M${x1},${y1} Q${mx},${my} ${x2},${y2}" fill="none" stroke="var(--red)" stroke-opacity=".55" stroke-width="${0.6 + Math.min(4, v.n / 2)}"><title>${o} → ${d}: ${v.n} shipments, ${Math.round(v.kg)} kg</title></path>`; });
    let i = 0; const ps = [...pts]; const xs = ps.map((p) => x(LOC[p][0])), ys = ps.map((p) => y(LOC[p][1]));
    ps.forEach((p) => { const up = i++ % 2; svg += `<circle cx="${x(LOC[p][0])}" cy="${y(LOC[p][1])}" r="3.5" fill="var(--link)"><title>${p} ${LOC[p][2]}</title></circle><text x="${x(LOC[p][0]) + 5}" y="${y(LOC[p][1]) + (up ? -5 : 11)}" font-size="8" fill="#333">${LOC[p][2]}</text>`; });
    const pad = 30, vx = Math.min(...xs) - pad, vy = Math.min(...ys) - pad - 30, vw = Math.max(...xs) - Math.min(...xs) + pad * 2 + 40, vh = Math.max(...ys) - Math.min(...ys) + pad * 2 + 30;
    const rows = Object.entries(lanes).sort((a, b) => b[1].n - a[1].n);
    return `<div class="page-head"><div><h1>Maps</h1><div class="sub">Shipment lanes, line width = number of shipments</div></div></div>
      <div class="tabs">${['import', 'export'].map((d) => `<button data-mapdir="${d}" class="${d === dir ? 'active' : ''}">${d === 'import' ? 'Import lanes' : 'Export lanes'}</button>`).join('')}</div>
      <div class="tab-body"><svg viewBox="${vx} ${vy} ${vw} ${vh}" style="width:100%;max-height:520px;background:#f7fafd;border:1px solid var(--line);border-radius:4px">${svg}</svg></div>
      <div class="card table-card"><table><thead><tr><th>Lane</th><th class="num">Shipments</th><th class="num">Kg</th></tr></thead><tbody>${rows.map(([k, v]) => `<tr><td>${k.replace('>', ' → ')}</td><td class="num">${v.n}</td><td class="num">${n1(v.kg)}</td></tr>`).join('')}</tbody></table></div>`;
  }

  // ---------- Shipment Stats ----------
  function viewStats() {
    const mode = ui.statMode || 'All', acc = ui.statAcc || '';
    let jobs = S.jobs.filter((j) => mode === 'All' || (mode === 'Air' ? j.flight !== 'Road' : j.flight === 'Road'));
    if (acc) jobs = jobs.filter((j) => j.customerId === acc);
    const top = (f) => { const o = {}; jobs.forEach((j) => { o[j[f]] = o[j[f]] || { n: 0, kg: 0 }; o[j[f]].n++; o[j[f]].kg += j.wgt; }); return Object.entries(o).sort((a, b) => b[1].n - a[1].n).slice(0, 8); };
    const tbl = (t, rows) => `<div class="card table-card"><div class="table-head"><h2>${t}</h2></div><table><thead><tr><th>Name</th><th class="num">Shipments</th><th class="num">Kg</th></tr></thead><tbody>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${v.n}</td><td class="num">${n1(v.kg)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">No data</td></tr>'}</tbody></table></div>`;
    return `<div class="page-head"><div><h1>Stats</h1></div>
        <div class="daterange">Mode <select class="input" data-statmode>${['All', 'Air', 'Road'].map((m) => `<option ${m === mode ? 'selected' : ''}>${m}</option>`).join('')}</select>
        Account <select class="input" data-statacc><option value="">All</option>${S.customers.map((c) => `<option value="${c.id}" ${c.id === acc ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div></div>
      <div class="tiles" style="margin-bottom:16px"><div class="tile green"><span>Shipments</span><b>${jobs.length}</b></div><div class="tile green"><span>Pieces</span><b>${jobs.reduce((a, j) => a + j.pcs, 0)}</b></div><div class="tile amber"><span>Kg</span><b>${n1(jobs.reduce((a, j) => a + j.wgt, 0))}</b></div><div class="tile amber"><span>Cube</span><b>${n3(jobs.reduce((a, j) => a + j.cube, 0))}</b></div></div>
      <div class="grid-2" style="grid-template-columns:1fr 1fr">${tbl('Top shippers', top('shipper'))}${tbl('Top consignees', top('consignee'))}${tbl('By origin', top('origin'))}${tbl('By destination', top('destination'))}</div>`;
  }

  function downloadCsv(name, rows) {
    const csv = rows.map((r) => r.map((v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = name; a.click();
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
      case 'shipping': html = viewShipping(); break;
      case 'pod': html = viewPod(); break;
      case 'costsale': html = viewCostSale(); break;
      case 'report': html = viewReport(); break;
      case 'maps': html = viewMaps(); break;
      case 'stats': html = viewStats(); break;
      default: html = viewOverview();
    }
    app.innerHTML = html;
    const navKey = { manifest: 'manifests', invoice: 'invoices' }[r] || r;
    $$('.sidebar nav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === navKey));
    const activeLink = $(`.sidebar nav a[data-nav="${navKey}"]`);
    const grp = activeLink && activeLink.closest('.group');
    if (grp && !grp.classList.contains('open')) { $$('.sidebar .group').forEach((g) => g.classList.remove('open')); grp.classList.add('open'); }
    const CR = { overview: ['Notifications'], checks: ['SCS Billing', 'Billing Checks'], invoices: ['SCS Billing', 'Invoices'], rates: ['SCS Billing', 'Rate Card'], dashboard: ['Shipment', 'Dashboard'], tracking: ['Shipment', 'Tracking'],
      manifests: ['Trucking', 'Manifest'], shipping: ['Trucking', 'SLE Shipping'], pod: ['Trucking', 'POD'], costsale: ['Trucking', 'Cost/Sale'], report: ['Report'], maps: ['Shipment', 'Maps'], stats: ['Shipment', 'Stats'], import: ['Trucking', 'SLE Import'], export: ['Trucking', 'SLE Export'], warehouse: ['Warehouse', 'Inventory'] };
    let crumbs = CR[navKey] ? CR[navKey].slice() : [];
    if (r === 'manifest') { const m = manifest(parts[1]); crumbs = ['Trucking', '<a href="#/manifests">Manifest</a>', { houses: 'Shipment Allocation', references: 'References', addresses: 'Delivery Details' }[parts[2] || 'houses'] || 'Manifest Details']; }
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
    const t = e.target.closest('[data-sort],[data-page],[data-day],[data-truck],[data-allocate],[data-add],[data-remove],[data-savemf],[data-addms],[data-invoice],[data-check],[data-genall],[data-setinv],[data-recalc],[data-addline],[data-addrate],[data-delrate],[data-csv],[data-go],[data-ann],[data-refresh],[data-dash],[data-step],[data-newmf],[data-delmf],[data-mfsearch],[data-mfreset],[data-mfadd],[data-mfdel],[data-mfxls],[data-trucktypes],[data-podsave],[data-podclear],[data-repxls],[data-mapdir],[data-csedit],[data-dims],[data-tadd],[data-tdel],[data-tsearch],[data-treset],[data-bulkms],[data-href]');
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
      saveMfForm();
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
    else if (d.step) { saveMfForm(); const [id, st] = d.step.split(':'); location.hash = `#/manifest/${id}/${st}`; }
    else if (d.newmf !== undefined) {
      const day = S.week[3];
      modal(`<h3>Add New Manifest</h3><div class="form-grid" style="grid-template-columns:1fr 1fr">
        <div class="field"><label>Manifest Type</label><select class="input" id="nmT">${S.manifestTypes.map((t) => `<option>${t}</option>`).join('')}</select></div>
        <div class="field"><label>Direction</label><select class="input" id="nmD"><option value="import">SLE Import</option><option value="export">SLE Export</option></select></div>
        <div class="field"><label>Pickup Date</label><input class="input" type="date" id="nmDate" value="${day}"></div>
        <div class="field"><label>Truck slot</label><select class="input" id="nmTr"></select></div></div>
        <p class="muted">Next you will pick the jobs (Allocation), fill References and the Address, then print.</p>
        <div class="foot"><button class="btn light" data-close>Cancel</button><button class="btn primary" id="nmOk">Create →</button></div>`, (mo) => {
        const fill = () => { $('#nmTr', mo).innerHTML = S.trucks[$('#nmD', mo).value].map((t) => `<option>${t}</option>`).join(''); };
        const EXPORT_TYPES = ['CustomerCollection', 'PortDelivery', 'SonyPencoedDelivery'];
        $('#nmT', mo).onchange = () => { $('#nmD', mo).value = EXPORT_TYPES.includes($('#nmT', mo).value) ? 'export' : 'import'; fill(); };
        $('#nmD', mo).onchange = fill; fill();
        $('#nmOk', mo).onclick = () => { const m = newManifest($('#nmD', mo).value, $('#nmTr', mo).value, $('#nmDate', mo).value, $('#nmT', mo).value); save(); closeModal(); toast('Manifest ' + m.id + ' created'); location.hash = `#/manifest/${m.id}/houses`; };
      });
    }
    else if (d.delmf) {
      const m = manifest(d.delmf);
      modal(`<h3>Delete manifest ${m.id}?</h3><p>${m.lines.length} houses go back to the available jobs list.${S.invoices.some((i) => i.manifestId === m.id) ? ' <b style="color:var(--red)">This truck already has invoices; they are kept.</b>' : ''}</p><div class="foot"><button class="btn light" data-close>Cancel</button><button class="btn primary" id="dmOk">Delete</button></div>`, (mo) => {
        $('#dmOk', mo).onclick = () => { m.lines.slice().forEach((l) => unallocate(m, l.jobId)); S.manifests = S.manifests.filter((x) => x.id !== m.id); save(); closeModal(); render(); toast('Manifest deleted'); };
      });
    }
    else if (d.mfsearch !== undefined) { ui.mf.applied = ui.mf.rows.filter((r) => r.f && r.v).map((r) => ({ ...r })); ui.page.manifests = 1; render(); }
    else if (d.mfreset !== undefined) { ui.mf = null; render(); }
    else if (d.mfadd !== undefined) { ui.mf.rows.push({ f: '', v: '' }); render(); }
    else if (d.mfdel) { ui.mf.rows.splice(+d.mfdel, 1); render(); }
    else if (d.mfxls !== undefined) downloadCsv('manifests.csv', [['Manifest', 'Type', 'Direction', 'Pickup From', 'Deliver To', 'Pickup Date', 'Delivery Date', 'Trucker', 'Vehicle Type', 'Houses', 'Pcs', 'Kg', 'Status']].concat(S.manifests.map((m) => [m.id, m.manifestType, m.type, (party(m.pickupParty) || {}).name, (party(m.deliverParty) || {}).name, m.pickupTime, m.deliveryTime, m.haulier, vtype(m.vehicleType).name, m.lines.length, mTotals(m).pcs, mTotals(m).wgt, m.status])));
    else if (d.trucktypes !== undefined) { ui.ttEdit = null; openTruckTypes(); }
    else if (d.podsave) {
      const m = manifest(d.podsave); const f = $('#podFile').files[0];
      m.pod = { signedBy: $('#podBy').value || 'Unknown', at: $('#podAt').value, file: f ? f.name : (m.pod ? m.pod.file : '') };
      if (m.status !== 'Delivered') m.status = 'Delivered';
      m.milestones.push({ code: 'POD RECEIVED', at: m.pod.at }); if (!m.deliveredBy) m.deliveredBy = m.pod.signedBy;
      save(); render(); toast('POD saved');
    }
    else if (d.podclear) { manifest(d.podclear).pod = null; save(); render(); }
    else if (d.repxls !== undefined) { const R = REPORTS[ui.report || 'trucks']; downloadCsv('report.csv', [['Item', 'Value']].concat(R.rows())); }
    else if (d.dims) {
      const m = manifest(route()[1]); const l = m.lines.find((x) => x.jobId === d.dims);
      modal(`<h3>${d.dims} · dimensions &amp; references</h3>
        <div class="field"><label>Dims</label><input class="input" id="dmD" style="width:100%" placeholder="1 @ 51 x 28 x 66 cms" value="${esc(l.dims || '')}"></div>
        <div class="field" style="margin-top:8px"><label>References</label><input class="input" id="dmR" style="width:100%" value="${esc(l.refText || '')}"></div>
        <div class="field" style="margin-top:8px"><label>Goods</label><input class="input" id="dmG" style="width:100%" value="${esc(l.goods || '')}"></div>
        <div class="foot"><button class="btn light" data-close>Cancel</button><button class="btn primary" id="dmOk">Save</button></div>`, (mo) => {
        $('#dmOk', mo).onclick = () => { l.dims = $('#dmD').value; l.refText = $('#dmR').value; l.goods = $('#dmG').value; save(); closeModal(); render(); toast('Saved'); };
      });
    }
    else if (d.csedit) {
      const m = manifest(d.csedit); const c = costSale(m);
      modal(`<h3>Cost/Sale · ${m.id}</h3><div class="form-grid" style="grid-template-columns:1fr 1fr">
        <div class="field"><label>Cost €</label><input class="input" type="number" step="0.01" id="csC" value="${c.cost}"></div>
        <div class="field"><label>Sale €</label><input class="input" type="number" step="0.01" id="csS" value="${c.sale}"></div>
        <div class="field"><label>Bill To Acc</label><select class="input" id="csB">${['MULTI'].concat(S.customers.map((x) => x.id)).map((x) => `<option ${x === c.billTo ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="field"><label>Tax Code</label><select class="input" id="csT">${['NL21', 'NL9', 'NL0', 'EU-RC', 'EXPORT0'].map((x) => `<option ${x === c.taxCode ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
        <p class="muted">Leave Sale empty to use invoices / rate card.</p>
        <div class="foot"><button class="btn light" data-close>Cancel</button><button class="btn primary" id="csOk">Update</button></div>`, (mo) => {
        $('#csOk', mo).onclick = () => { m.cs = { cost: $('#csC').value, sale: $('#csS').value === String(c.sale) && !c.manual ? '' : $('#csS').value, billTo: $('#csB').value, taxCode: $('#csT').value }; save(); closeModal(); render(); toast('Cost/Sale updated'); };
      });
    }
    else if (d.mapdir) { ui.mapDir = d.mapdir; render(); }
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
    else if (d.showref !== undefined) { ui.showRef = e.target.checked; render(); }
    else if (d.showdim !== undefined) { ui.showDim = e.target.checked; render(); }
    else if (d.mff !== undefined) { ui.mf.rows[+d.mff] = { f: e.target.value, v: '' }; render(); }
    else if (d.mfv !== undefined) { ui.mf.rows[+d.mfv].v = e.target.value; }
    else if (d.mftype !== undefined) { ui.mf.mtype = e.target.value; ui.page.manifests = 1; render(); }
    else if (d.mfp !== undefined) { const m = manifest(route()[1]); const raw = e.target.value.trim(); const code = (raw.match(/\(([^()]+)\)$/) || [])[1]; const p = party(code) || party(raw) || S.parties.find((x) => x.name.toLowerCase() === raw.toLowerCase()); if (raw && !p) { toast('Party not found: ' + raw); return; } saveMfForm(); m[d.mfp] = p ? p.id : ''; m[d.mfp === 'pickupParty' ? 'pickupAddr' : 'deliverAddr'] = p ? p.addresses[0].id : ''; save(); render(); }
    else if (d.mfh !== undefined) { const m = manifest(route()[1]); const raw = e.target.value.trim(); const hit = (window.TRUCKER_LIST || []).find(([c, n]) => n.toLowerCase() === raw.toLowerCase() || c.toLowerCase() === raw.toLowerCase()); if (raw && !hit) { toast('Trucker not found: ' + raw); e.target.value = m.haulier || ''; return; } saveMfForm(); m.haulier = hit ? hit[1] : ''; save(); toast('Trucking Co: ' + (m.haulier || '—')); }
    else if (d.mfa !== undefined) { const m = manifest(route()[1]); saveMfForm(); m[d.mfa] = e.target.value; save(); render(); }
    else if (d.mref !== undefined) { const m = manifest(route()[1]); m.refs[d.mref] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; save(); }
    else if (d.ref !== undefined) { const [jid, f] = d.ref.split(':'); const m = manifest(route()[1]); const l = m.lines.find((x) => x.jobId === jid); l[f] = f === 'isDG' ? !!e.target.value : e.target.value; save(); }
    else if (d.bk !== undefined) { const [jid, f] = d.bk.split(':'); const j = job(jid); j.booking = j.booking || { carrier: '', ref: '', etd: '', status: 'Not booked' }; j.booking[f] = e.target.value; save(); if (f === 'status') render(); }
    else if (d.report !== undefined) { ui.report = e.target.value; render(); }
    else if (d.statmode !== undefined) { ui.statMode = e.target.value; render(); }
    else if (d.statacc !== undefined) { ui.statAcc = e.target.value; render(); }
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
