/* MHMG Incentive Tracker. All data stays in this browser's localStorage. */
(() => {
'use strict';

// ---------- Config ----------
const TYPES = {
  client: [
    'Client event', 'Onsite tour', 'Teaching', 'Lunch & learn', 'Advisory Board meeting', 'Other'
  ],
  provider: [
    'Senior leadership meeting', 'Resident training', 'QI project', 'Presentation / Journal Club',
    'MHMG meeting', 'Education', 'Other'
  ]
};
const CATEGORY_LABEL = { client: 'Client Engagement', provider: 'Provider Engagement' };
// Provider Engagement items that are done/not done, with the plan's weights.
// Weights combine, capped at PROVIDER_MAX (two items are needed to reach the goal).
// SL credit depends on attending 75% of meetings offered, which only management knows,
// so the app shows it as possible credit rather than earned credit.
const PROVIDER_MAX = 25;
const SL_WEIGHT = 15;
const PROVIDER_CHECKS = [
  { type: 'Resident training', label: 'Resident training', short: 'Resident training', weight: 15 },
  { type: 'QI project', label: 'QI project participation', short: 'QI project', weight: 15 },
  { type: 'Presentation / Journal Club', label: 'Presenting at Journal Club or education event', short: 'Presenting', weight: 10 }
];
const SL_TYPE = 'Senior leadership meeting';
const CLIENT_TIERS = [
  { n: 5, label: 'Distinguished', cls: 't3' },
  { n: 4, label: 'Target', cls: 't2' },
  { n: 3, label: 'Threshold', cls: 't1' }
];
const KEY_EVENTS = 'mhmg.events.v1';
const KEY_SETTINGS = 'mhmg.settings.v1';

// ---------- Storage ----------
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let events = load(KEY_EVENTS, []);
let settings = load(KEY_SETTINGS, { name: '', clinic: '' });
const saveEvents = () => localStorage.setItem(KEY_EVENTS, JSON.stringify(events));
const saveSettings = () => localStorage.setItem(KEY_SETTINGS, JSON.stringify(settings));
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------- Date helpers (all local time, dates stored as YYYY-MM-DD) ----------
const pad = n => String(n).padStart(2, '0');
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const fyOf = iso => { const [y, m] = iso.split('-').map(Number); return m >= 7 ? y + 1 : y; }; // FY ends June 30
const fyRange = fy => [`${fy - 1}-07-01`, `${fy}-06-30`];
const monthLabel = ym => { const [y, m] = ym.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
const fmtDate = iso => parseISO(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const sorted = list => [...list].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
const inFY = fy => { const [s, e] = fyRange(fy); return events.filter(ev => ev.date >= s && ev.date <= e); };
const inMonth = ym => events.filter(ev => ev.date.startsWith(ym));

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

// ---------- Navigation ----------
let currentView = 'progress';
function show(view) {
  currentView = view;
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== 'view-' + view);
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  if (view === 'progress') renderProgress();
  if (view === 'history') renderHistory();
  if (view === 'reports') renderReports();
  if (view === 'settings') { $('nameInput').value = settings.name; $('clinicInput').value = settings.clinic; }
  window.scrollTo(0, 0);
}
document.querySelectorAll('.tabbar button').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.view === 'add') resetForm();
  show(b.dataset.view);
}));
$('settingsBtn').addEventListener('click', () => show('settings'));

// ---------- Progress ----------
function fillFYSelect() {
  const sel = $('fySelect'); const cur = fyOf(todayISO());
  const years = new Set([cur, ...events.map(e => fyOf(e.date))]);
  const prev = sel.value ? Number(sel.value) : cur;
  sel.innerHTML = [...years].sort((a, b) => b - a).map(y => `<option value="${y}">FY ${y}</option>`).join('');
  sel.value = years.has(prev) ? prev : cur;
}
$('fySelect').addEventListener('change', renderProgress);

function countBy(list) {
  const m = {}; list.forEach(e => { m[e.type] = (m[e.type] || 0) + 1; }); return m;
}
function breakdownHTML(counts, types) {
  return types.filter(t => counts[t]).map(t => `<li><span>${esc(t)}</span><span>${counts[t]}</span></li>`).join('');
}

// earned: from done items only. possible: also counting SL credit if any SL meetings are logged.
function providerScore(pc) {
  const items = PROVIDER_CHECKS.filter(c => pc[c.type]).reduce((s, c) => s + c.weight, 0);
  const sl = (pc[SL_TYPE] || 0) > 0;
  return { earned: Math.min(items, PROVIDER_MAX), possible: Math.min(items + (sl ? SL_WEIGHT : 0), PROVIDER_MAX), sl };
}

function renderProgress() {
  fillFYSelect();
  const fy = Number($('fySelect').value);
  const [s, e] = fyRange(fy);
  $('fyRange').textContent = `${fmtDate(s)} to ${fmtDate(e)}`;
  const list = inFY(fy);

  const client = list.filter(x => x.category === 'client');
  const n = client.length;
  $('clientCount').textContent = n;
  const tier = CLIENT_TIERS.find(t => n >= t.n);
  const badge = $('clientTier');
  badge.className = 'tier-badge ' + (tier ? tier.cls : '');
  badge.textContent = tier ? tier.label + ' reached' : `${3 - n} more to Threshold`;
  const fill = $('clientFill');
  fill.style.width = Math.min(n / 5, 1) * 100 + '%';
  fill.classList.toggle('done', n >= 5);
  $('clientBreakdown').innerHTML = breakdownHTML(countBy(client), TYPES.client);

  const prov = list.filter(x => x.category === 'provider');
  const pc = countBy(prov);
  const p = providerScore(pc);
  $('provPct').textContent = p.earned + '%';
  const pb = $('provBadge');
  pb.className = 'tier-badge ' + (p.earned >= PROVIDER_MAX ? 't3' : p.earned > 0 ? 't1' : '');
  pb.textContent = p.earned >= PROVIDER_MAX ? 'Goal met' : p.earned > 0 ? 'One more item needed' : 'Two items needed';
  const pf = $('provFill');
  pf.style.width = p.earned / PROVIDER_MAX * 100 + '%';
  pf.classList.toggle('done', p.earned >= PROVIDER_MAX);
  $('provPot').style.width = p.possible / PROVIDER_MAX * 100 + '%';
  $('provNote').textContent = p.earned >= PROVIDER_MAX
    ? 'You have the full 25% from the items you logged.'
    : p.sl && p.possible > p.earned
      ? `Up to ${p.possible}% if management confirms you attended at least 75% of SL meetings (striped).`
      : 'Any two items reach the 25% goal. Weights add up, to a maximum of 25%.';
  const sl = pc[SL_TYPE] || 0;
  const slRow = `<li class="${sl ? 'pending' : ''}"><span class="dot">${sl ? '…' : '✓'}</span>
      <span class="txt">Attend at least 75% of SL meetings<small>${sl ? sl + ' attended · management confirms the 75%' : 'None logged yet'}</small></span>
      <span class="pct">${SL_WEIGHT}%</span></li>`;
  $('providerChecks').innerHTML = slRow + PROVIDER_CHECKS.map(c => {
    const done = (pc[c.type] || 0) > 0;
    return `<li class="${done ? 'done' : ''}"><span class="dot">✓</span>
      <span class="txt">${esc(c.label)}<small>${done ? 'Done (' + pc[c.type] + ' logged)' : 'Not yet'}</small></span>
      <span class="pct">${c.weight}%</span></li>`;
  }).join('');
  const others = TYPES.provider.filter(t => t !== SL_TYPE && !PROVIDER_CHECKS.some(c => c.type === t));
  $('providerBreakdown').innerHTML = breakdownHTML(pc, others);
}

// ---------- Add / edit ----------
const form = $('eventForm');
const selectedCategory = () => form.querySelector('input[name=category]:checked').value;
function fillTypes(cat, value) {
  $('typeSelect').innerHTML = TYPES[cat].map(t => `<option>${esc(t)}</option>`).join('');
  if (value) $('typeSelect').value = value;
}
form.querySelectorAll('input[name=category]').forEach(r => r.addEventListener('change', () => fillTypes(selectedCategory())));

function resetForm() {
  form.reset();
  $('editId').value = '';
  form.querySelector('input[value=client]').checked = true;
  fillTypes('client');
  $('dateInput').value = todayISO();
  $('formTitle').textContent = 'Log an event';
  $('saveBtn').textContent = 'Save event';
  $('cancelEditBtn').hidden = $('deleteBtn').hidden = true;
}
function editEvent(id) {
  const ev = events.find(e => e.id === id); if (!ev) return;
  show('add');
  $('editId').value = ev.id;
  form.querySelector(`input[value=${ev.category}]`).checked = true;
  fillTypes(ev.category, ev.type);
  $('dateInput').value = ev.date;
  $('eventInput').value = ev.event;
  $('detailsInput').value = ev.details;
  $('formTitle').textContent = 'Edit event';
  $('saveBtn').textContent = 'Save changes';
  $('cancelEditBtn').hidden = $('deleteBtn').hidden = false;
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.view === 'history'));
}
form.addEventListener('submit', e => {
  e.preventDefault();
  const data = {
    category: selectedCategory(),
    type: $('typeSelect').value,
    date: $('dateInput').value || todayISO(),
    event: $('eventInput').value.trim(),
    details: $('detailsInput').value.trim()
  };
  if (!data.event) { $('eventInput').focus(); return; }
  const id = $('editId').value;
  if (id) {
    Object.assign(events.find(x => x.id === id), data, { updatedAt: Date.now() });
    saveEvents(); toast('Changes saved'); show('history');
  } else {
    events.push({ id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random(), createdAt: Date.now(), ...data });
    saveEvents(); toast('Event saved'); resetForm(); show('progress');
  }
});
$('cancelEditBtn').addEventListener('click', () => show('history'));
$('deleteBtn').addEventListener('click', () => {
  const id = $('editId').value;
  if (!confirm('Delete this event? This cannot be undone.')) return;
  events = events.filter(e => e.id !== id); saveEvents(); toast('Event deleted'); show('history');
});

// ---------- History ----------
function renderHistory() {
  const box = $('historyList');
  if (!events.length) { box.innerHTML = `<div class="empty">No events yet.<br>Tap <b>Log</b> to add your first one.</div>`; return; }
  const groups = {};
  sorted(events).forEach(e => { (groups[e.date.slice(0, 7)] ||= []).push(e); });
  box.innerHTML = Object.entries(groups).map(([ym, list]) => `
    <div class="month-group"><h3>${monthLabel(ym)} · ${list.length}</h3>
    ${list.map(e => { const d = parseISO(e.date); return `
      <button class="ev" data-id="${esc(e.id)}">
        <span class="date"><b>${d.getDate()}</b><small>${MONTHS[d.getMonth()].slice(0, 3)}</small></span>
        <span class="body">
          <span class="title">${esc(e.event)}</span><br>
          <span class="pill ${e.category}">${e.category === 'client' ? 'Client' : 'Provider'}</span><span class="pill" style="background:#f0f1f4;color:#555">${esc(e.type)}</span>
          ${e.details ? `<div class="details">${esc(e.details)}</div>` : ''}
        </span>
      </button>`; }).join('')}
    </div>`).join('');
  box.querySelectorAll('.ev').forEach(b => b.addEventListener('click', () => editEvent(b.dataset.id)));
}

// ---------- Export helpers ----------
const fileSafe = s => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_');
async function shareFile(blob, filename, title) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return; }
    catch (err) { if (err.name === 'AbortError') return; }
  }
  // Fallback: download
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast('Downloaded ' + filename);
}

function csvFor(list) {
  const cell = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = [['Date', 'Fiscal Year', 'Category', 'Type', 'Event', 'Details of Involvement', 'Provider', 'Clinic']];
  [...list].sort((a, b) => a.date.localeCompare(b.date)).forEach(e =>
    rows.push([e.date, 'FY' + fyOf(e.date), CATEGORY_LABEL[e.category], e.type, e.event, e.details, settings.name, settings.clinic]));
  return '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n');
}

// Logo as data URL, loaded at start so PDF creation stays synchronous (keeps iOS share permission).
let logoData = null;
(() => {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0);
    logoData = { url: c.toDataURL('image/jpeg', 0.95), w: img.naturalWidth, h: img.naturalHeight };
  };
  img.src = 'logo.png';
})();

// Monthly report: pdfFor('2026-12'). Fiscal-year report: pdfFor(null, 2027).
function pdfFor(ym, fyOnly) {
  const isFY = !ym;
  const fy = isFY ? fyOnly : fyOf(ym + '-01');
  const period = isFY ? `FY ${fy} (${fmtDate(fyRange(fy)[0])} to ${fmtDate(fyRange(fy)[1])})` : monthLabel(ym);
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 48;
  const NAVY = [31, 42, 68], MUTED = [107, 115, 136], LINE = [227, 231, 239];
  let y = M;

  if (logoData) { const h = 40, w = logoData.w * h / logoData.h; doc.addImage(logoData.url, 'JPEG', M, y, w, h); }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(...NAVY);
  doc.text(isFY ? 'Fiscal Year Activity Report' : 'Monthly Activity Report', W - M, y + 16, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(12); doc.setTextColor(...MUTED);
  doc.text(period, W - M, y + 34, { align: 'right' });
  y += 62;
  doc.setDrawColor(...LINE); doc.line(M, y, W - M, y); y += 20;

  doc.setFontSize(10); doc.setTextColor(...MUTED);
  const info = [['Provider', settings.name || '(not set)'], ['Clinic', settings.clinic || '(not set)'],
                ['Department', 'Employer Solutions'], ['Generated', new Date().toLocaleDateString()]];
  info.forEach(([k, v], i) => {
    const x = M + (i % 2) * (W - 2 * M) / 2, yy = y + Math.floor(i / 2) * 16;
    doc.setFont('helvetica', 'bold'); doc.text(k + ':', x, yy);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...NAVY); doc.text(String(v), x + 68, yy); doc.setTextColor(...MUTED);
  });
  y += 44;

  // Summary
  const month = isFY ? inFY(fy) : inMonth(ym);
  const fyList = isFY ? month : inFY(fy).filter(e => e.date <= ym + '-31');
  const mc = month.filter(e => e.category === 'client').length, mp = month.filter(e => e.category === 'provider').length;
  const fyClient = fyList.filter(e => e.category === 'client').length;
  const fyProv = countBy(fyList.filter(e => e.category === 'provider'));
  const tier = CLIENT_TIERS.find(t => fyClient >= t.n);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...NAVY);
  doc.text(isFY ? `Summary for FY ${fy}` : `Summary: ${monthLabel(ym)} and FY ${fy} to date`, M, y); y += 10;

  // Status colors: [text, background]
  const ST = {
    great: [[20, 110, 70], [212, 240, 225]], good: [[31, 138, 91], [227, 244, 236]],
    warn: [[150, 95, 0], [253, 240, 205]], bad: [[170, 50, 40], [251, 231, 228]], none: [[107, 115, 136], [238, 240, 245]]
  };
  const ps = providerScore(fyProv);
  const sl = fyProv[SL_TYPE] || 0;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const clientStatus = !tier ? ['bad', `${3 - fyClient} more to Threshold`] : tier.n === 5 ? ['great', 'Distinguished'] : tier.n === 4 ? ['good', 'Target reached'] : ['warn', 'Threshold reached'];
  const provStatus = ps.earned >= PROVIDER_MAX ? ['great', 'Goal met'] : ps.earned > 0 ? ['warn', 'One more item needed'] : ['bad', 'Two items needed'];
  const rows = [];
  if (!isFY) rows.push({ m: 'This month', w: '', r: `${plural(mc, 'Client event')}, ${plural(mp, 'Provider event')}`, st: null });
  rows.push({ m: 'Client Engagement', w: '50%', r: `${plural(fyClient, 'event')} (3 / 4 / 5+)`, st: clientStatus, bar: [Math.min(fyClient / 5, 1)], bold: true });
  rows.push({ m: 'Provider Engagement', w: 'up to 25%', r: `${ps.earned}% of ${PROVIDER_MAX}%` + (ps.possible > ps.earned ? ` (up to ${ps.possible}% with SL)` : ''),
              st: provStatus, bar: [ps.earned / PROVIDER_MAX, ps.possible / PROVIDER_MAX], bold: true });
  rows.push({ m: '   Senior leadership meetings (75%)', w: SL_WEIGHT + '%', r: `${plural(sl, 'meeting')} attended`,
              st: sl ? ['warn', 'Management confirms 75%'] : ['none', 'None logged'] });
  PROVIDER_CHECKS.forEach(c => {
    const n = fyProv[c.type] || 0;
    rows.push({ m: '   ' + c.short, w: c.weight + '%', r: n ? `${plural(n, 'event')} logged` : 'None logged', st: n ? ['good', 'Done'] : ['none', 'Not yet'] });
  });
  rows.push({ m: 'Provider NPS / RVUs', w: '25% / -', r: 'Tracked by management', st: ['none', 'Not in app'] });

  const sc = [{ h: 'Metric', w: 172 }, { h: 'Weight', w: 62 }, { h: 'Result', w: 152 }, { h: 'Status', w: 0 }];
  sc[3].w = W - 2 * M - sc.slice(0, 3).reduce((a, c) => a + c.w, 0);
  doc.setFillColor(...NAVY); doc.rect(M, y, W - 2 * M, 20, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(255, 255, 255);
  { let x = M; sc.forEach(c => { doc.text(c.h, x + 5, y + 13); x += c.w; }); }
  y += 20;
  rows.forEach((row, i) => {
    const h = row.bar ? 30 : 20;
    if (i % 2) { doc.setFillColor(246, 247, 251); doc.rect(M, y, W - 2 * M, h, 'F'); }
    let x = M;
    doc.setFontSize(9); doc.setTextColor(30, 30, 30);
    doc.setFont('helvetica', row.bold ? 'bold' : 'normal'); doc.text(row.m, x + 5, y + 13); x += sc[0].w;
    doc.setFont('helvetica', 'normal'); doc.text(row.w, x + 5, y + 13); x += sc[1].w;
    doc.text(row.r, x + 5, y + 13);
    if (row.bar) {
      const bw = sc[2].w - 14, bx = x + 5, by = y + 19;
      const col = ST[row.st[0]][0];
      doc.setFillColor(230, 233, 240); doc.roundedRect(bx, by, bw, 5, 2.5, 2.5, 'F');
      if (row.bar[1] > row.bar[0]) { doc.setFillColor(...ST.warn[1]); doc.roundedRect(bx, by, Math.max(bw * row.bar[1], 5), 5, 2.5, 2.5, 'F'); }
      if (row.bar[0] > 0) { doc.setFillColor(...col); doc.roundedRect(bx, by, Math.max(bw * row.bar[0], 5), 5, 2.5, 2.5, 'F'); }
    }
    x += sc[2].w;
    if (row.st) {
      const [fg, bg] = ST[row.st[0]];
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
      const tw = doc.getTextWidth(row.st[1]) + 12;
      doc.setFillColor(...bg); doc.roundedRect(x + 5, y + (h - 14) / 2, tw, 14, 7, 7, 'F');
      doc.setTextColor(...fg); doc.text(row.st[1], x + 11, y + h / 2 + 3);
    }
    y += h;
  });
  doc.setDrawColor(...LINE); doc.line(M, y, W - M, y);
  y += 12;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
  doc.text('Provider Engagement weights add up to a maximum of 25%, so any two items meet the goal. SL credit counts once management confirms 75% attendance.', M, y, { maxWidth: W - 2 * M });
  y += 26;

  // Table
  const cols = [
    { h: 'Date', w: 72 }, { h: 'Category', w: 58 }, { h: 'Type', w: 92 }, { h: 'Event', w: 116 }, { h: 'Details of Involvement', w: 0 }
  ];
  cols[4].w = W - 2 * M - cols.slice(0, 4).reduce((s, c) => s + c.w, 0);
  const header = () => {
    doc.setFillColor(...NAVY); doc.rect(M, y, W - 2 * M, 20, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(255, 255, 255);
    let x = M; cols.forEach(c => { doc.text(c.h, x + 5, y + 13); x += c.w; });
    y += 20; doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 30, 30);
  };
  const footer = () => {
    doc.setFontSize(8); doc.setTextColor(...MUTED);
    doc.text(`${settings.name || 'Provider'} · ${isFY ? 'FY ' + fy : monthLabel(ym)} · Page ${doc.getNumberOfPages()}`, W / 2, H - 24, { align: 'center' });
  };
  if (!month.length) {
    doc.setFontSize(10); doc.setTextColor(...MUTED); doc.text(isFY ? 'No events logged this fiscal year.' : 'No events logged this month.', M, y);
  } else {
    header();
    [...month].sort((a, b) => a.date.localeCompare(b.date)).forEach((e, i) => {
      doc.setFontSize(9);
      const cells = [fmtDate(e.date), e.category === 'client' ? 'Client' : 'Provider', e.type, e.event, e.details || ''];
      const wrapped = cells.map((t, j) => doc.splitTextToSize(String(t), cols[j].w - 10));
      const rowH = Math.max(...wrapped.map(w => w.length)) * 11 + 10;
      if (y + rowH > H - 50) { footer(); doc.addPage(); y = M; header(); doc.setFontSize(9); }
      if (i % 2) { doc.setFillColor(246, 247, 251); doc.rect(M, y, W - 2 * M, rowH, 'F'); }
      let x = M; wrapped.forEach((w, j) => { doc.text(w, x + 5, y + 14); x += cols[j].w; });
      y += rowH;
    });
  }
  footer();
  return doc.output('blob');
}

// ---------- Reports view ----------
function renderReports() {
  const mi = $('monthInput'); if (!mi.value) mi.value = todayISO().slice(0, 7);
  const list = inMonth(mi.value);
  const c = list.filter(e => e.category === 'client').length;
  $('monthSummary').textContent = `${list.length} event${list.length === 1 ? '' : 's'} in ${monthLabel(mi.value)}: ${c} Client, ${list.length - c} Provider.`;
  const fy = Number($('fySelect').value) || fyOf(todayISO());
  const fl = inFY(fy), fc = fl.filter(e => e.category === 'client').length;
  $('fySummary').textContent = `FY ${fy} (${fmtDate(fyRange(fy)[0])} to ${fmtDate(fyRange(fy)[1])}): ${fl.length} event${fl.length === 1 ? '' : 's'}, ${fc} Client, ${fl.length - fc} Provider. Change the year on the Progress tab.`;
  $('reportNameHint').innerHTML = settings.name ? '' : 'Tip: add your name and clinic in <b>Settings</b> (gear icon) so they appear on reports.';
}
$('monthInput').addEventListener('change', renderReports);
const baseName = () => fileSafe(settings.name) || 'MHMG';
$('sharePdfBtn').addEventListener('click', () => {
  const ym = $('monthInput').value;
  shareFile(pdfFor(ym), `${baseName()}_Activity_${ym}.pdf`, `Activity report ${monthLabel(ym)}`);
});
$('shareCsvBtn').addEventListener('click', () => {
  const ym = $('monthInput').value;
  shareFile(new Blob([csvFor(inMonth(ym))], { type: 'text/csv' }), `${baseName()}_Activity_${ym}.csv`, `Activity ${monthLabel(ym)}`);
});
$('shareFyPdfBtn').addEventListener('click', () => {
  const fy = Number($('fySelect').value) || fyOf(todayISO());
  shareFile(pdfFor(null, fy), `${baseName()}_Activity_FY${fy}.pdf`, `Activity report FY ${fy}`);
});
$('shareFyCsvBtn').addEventListener('click', () => {
  const fy = Number($('fySelect').value) || fyOf(todayISO());
  shareFile(new Blob([csvFor(inFY(fy))], { type: 'text/csv' }), `${baseName()}_Activity_FY${fy}.csv`, `Activity FY ${fy}`);
});

// ---------- Settings & backup ----------
$('settingsForm').addEventListener('submit', e => {
  e.preventDefault();
  settings = { name: $('nameInput').value.trim(), clinic: $('clinicInput').value.trim() };
  saveSettings(); toast('Settings saved'); show('progress');
});
$('backupBtn').addEventListener('click', () => {
  const data = JSON.stringify({ app: 'mhmg-incentive-tracker', version: 1, exportedAt: new Date().toISOString(), settings, events }, null, 2);
  shareFile(new Blob([data], { type: 'application/json' }), `${baseName()}_backup_${todayISO()}.json`, 'Incentive tracker backup');
});
$('restoreInput').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (data.app !== 'mhmg-incentive-tracker' || !Array.isArray(data.events)) throw new Error('bad file');
    const valid = data.events.filter(x => x && x.id && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && TYPES[x.category]);
    const have = new Set(events.map(x => x.id));
    const added = valid.filter(x => !have.has(x.id));
    if (!confirm(`Add ${added.length} event(s) from this backup? Events already on this phone are kept.`)) return;
    events.push(...added); saveEvents();
    if (!settings.name && data.settings) { settings = { name: data.settings.name || '', clinic: data.settings.clinic || '' }; saveSettings(); }
    toast(`Restored ${added.length} event(s)`); show('progress');
  } catch { alert('That file is not a valid Incentive Tracker backup.'); }
});

// ---------- Add to Home Screen prompt ----------
// Shown only in a phone browser (not once the app runs from the Home Screen). Dismissal is remembered.
const KEY_INSTALL_DISMISSED = 'mhmg.installDismissed.v1';
const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(ua);
const isIOSSafari = isIOS && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|FBAN|FBAV|Instagram|Line\//.test(ua);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const SHARE_ICON = '<svg class="ios-share" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="Share"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
let deferredInstall = null;

function installSteps() {
  if (isIOS) return isIOSSafari
    ? `Tap the Share button ${SHARE_ICON} in Safari's toolbar, then tap <b>Add to Home Screen</b>.`
    : `Tap the Share button ${SHARE_ICON} next to the address bar, then tap <b>Add to Home Screen</b>. If you don't see it, open this page in Safari.`;
  if (deferredInstall) return 'Install it for one-tap access, full screen and offline use.';
  return 'Open the browser menu (<b>⋮</b>), then tap <b>Install app</b> or <b>Add to Home screen</b>.';
}
function renderInstall(force) {
  const eligible = (isIOS || isAndroid) && !isStandalone();
  $('installCard').hidden = !eligible;
  const showBanner = eligible && (force || localStorage.getItem(KEY_INSTALL_DISMISSED) !== '1');
  $('installBanner').hidden = !showBanner;
  if (!showBanner) return;
  $('installSteps').innerHTML = installSteps();
  $('installBtn').hidden = !deferredInstall;
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; renderInstall(); });
window.addEventListener('appinstalled', () => { deferredInstall = null; localStorage.setItem(KEY_INSTALL_DISMISSED, '1'); renderInstall(); });
$('installBtn').addEventListener('click', async () => {
  if (!deferredInstall) return;
  const e = deferredInstall; deferredInstall = null;
  e.prompt();
  try { await e.userChoice; } catch {}
  renderInstall();
});
$('installClose').addEventListener('click', () => {
  localStorage.setItem(KEY_INSTALL_DISMISSED, '1');
  $('installBanner').hidden = true;
});
$('showInstallBtn').addEventListener('click', () => { show('progress'); renderInstall(true); });

// ---------- Start ----------
resetForm();
show('progress');
renderInstall();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
