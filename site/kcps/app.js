import { compute, problems, waterfalls } from './model.js';

const $ = (s) => document.querySelector(s);
const PCT_UNITS = new Set(['share', 'ratio']);
const SLIDERS = [
  { id: 'plan_units', label: 'Apartments built', min: 0, max: 2000, step: 10 },
  { id: 'sgr_published', label: 'Public school students per apartment', min: 0, max: 0.5, step: 0.001 },
  { id: 'charter_share', label: 'Share of those students in charter schools', min: 0, max: 1, step: 0.01 },
  { id: 'cost_per_student', label: 'KCPS cost per student', min: 5000, max: 25000, step: 5 },
  { id: 'state_aid_per_student', label: 'State aid per added student', min: 0, max: 15000, step: 50 },
  { id: 'plan_base_av', label: 'Starting (base) assessed value', min: 0, max: 120e6, step: 1e4 },
  { id: 'plan_full_av', label: 'Assessed value at full build-out', min: 200e6, max: 1000e6, step: 5e4 },
  { id: 'abated', label: 'Extra share of new value tax-exempt or abated', min: 0, max: 1, step: 0.01, local: true },
];

let recs = [], defaults = {}, state = {}, abated = 0;

// ---------- formatting ----------
const money = (v) => {
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(2)} billion`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)} million`;
  return `${s}$${Math.round(a).toLocaleString('en-US')}`;
};
const moneyShort = (v) => (Math.abs(v) >= 1e6 ? `${v < 0 ? '−' : ''}$${(Math.abs(v) / 1e6).toFixed(1)}M` : money(v));
const whole = (v) => Math.round(v).toLocaleString('en-US');
const isPct = (r) => PCT_UNITS.has(r?.unit);
const show = (id, v) => {
  const r = recs.find((x) => x.id === id);
  if (id === 'abated' || isPct(r)) return `${+(v * 100).toFixed(2)}%`;
  if (r?.unit?.startsWith('$') && r.unit !== '$/100 AV' || r?.unit?.startsWith('USD')) return money(v);
  if (r?.unit === '$/100 AV') return `$${v} per $100`;
  return `${v.toLocaleString('en-US', { maximumFractionDigits: 4 })} ${r?.unit ?? ''}`;
};
const linkify = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/https?:\/\/[^\s;)]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">link</a>`);

// ---------- state ----------
function setInput(id, v, from) {
  if (id === 'abated') abated = v; else state[id] = v;
  render(from);
}

function fromQuery() {
  const q = new URLSearchParams(location.search);
  for (const [k, v] of q) {
    if (k === 'abated') abated = Number(v);
    else if (k in state && v !== '' && Number.isFinite(Number(v))) state[k] = Number(v);
  }
}

function shareLink() {
  const q = new URLSearchParams();
  for (const k of Object.keys(state)) if (state[k] !== defaults[k]) q.set(k, state[k]);
  if (abated) q.set('abated', abated);
  return `${location.origin}${location.pathname}${q.size ? `?${q}` : ''}`;
}

// ---------- building the page ----------
function buildSliders() {
  $('#sliders').innerHTML = SLIDERS.map((s) => `
    <label class="slider"><span>${s.label} <b id="sv-${s.id}"></b></span>
      <input type="range" id="sl-${s.id}" min="${s.min}" max="${s.max}" step="${s.step}"></label>`).join('');
  for (const s of SLIDERS) $(`#sl-${s.id}`).addEventListener('input', (e) => setInput(s.id, Number(e.target.value), 'slider'));
}

function buildAssumptions() {
  const groups = [...new Set(recs.map((r) => r.group))];
  $('#assumptions').innerHTML = groups.map((g) => `
    <h3>${g}</h3>
    <div class="rows">${recs.filter((r) => r.group === g).map((r) => `
      <div class="arow" id="row-${r.id}">
        <div class="alabel">${r.label} <i class="tag ${r.kind.replace(/\s/g, '').toLowerCase()}">${r.kind}</i></div>
        <div class="aval">
          <input type="number" step="any" id="in-${r.id}" aria-label="${r.label}">
          <span class="unit">${isPct(r) ? '%' : r.unit}</span>
          <button class="reset" data-id="${r.id}" title="Back to the sourced value">Reset</button>
        </div>
        <div class="asrc">
          ${r.link ? `<a href="${r.link.url}" target="_blank" rel="noopener">${r.link.text}</a>` : ''}
          ${r.citation ? `<span>${linkify(r.citation)}</span>` : ''}
          ${r.method ? `<span class="method">${linkify(r.method)}</span>` : ''}
          <span class="orig">Sourced value: ${show(r.id, defaults[r.id])}</span>
        </div>
        ${r.alternatives ? `<div class="alts">Try: ${r.alternatives.map((a) => `
          <button class="alt" data-id="${r.id}" data-v="${a.value}">${a.label} (${a.value})</button>${a.url ? ` <a href="${a.url}" target="_blank" rel="noopener">source</a>` : ''}`).join(' · ')}</div>` : ''}
      </div>`).join('')}</div>`).join('');

  for (const r of recs) {
    $(`#in-${r.id}`).addEventListener('input', (e) => {
      if (e.target.value === '') return;
      const v = Number(e.target.value);
      setInput(r.id, isPct(r) ? v / 100 : v, 'field');
    });
  }
  $('#assumptions').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('reset')) setInput(b.dataset.id, defaults[b.dataset.id]);
    if (b.classList.contains('alt')) setInput(b.dataset.id, Number(b.dataset.v));
  });
}

// ---------- rendering ----------
function waterfallSVG(rows) {
  // Horizontal waterfall: one row per step, bars float from the running total.
  let run = 0;
  const bars = rows.map((r) => {
    let a, b;
    if (r.total) { a = 0; b = r.value; run = r.value; } else { a = run; b = run + r.value; run = b; }
    return { ...r, a: Math.min(a, b), b: Math.max(a, b) };
  });
  // Narrow screens: label above each bar, so the text stays readable on a phone.
  const narrow = innerWidth < 600;
  const max = Math.max(1, ...bars.map((x) => x.b)), W = narrow ? 340 : 520, L = narrow ? 0 : 205, R = narrow ? 62 : 78;
  const H = narrow ? 44 : 34, top = narrow ? 16 : 0;
  const x = (v) => L + (v / max) * (W - L - R);
  return `<svg viewBox="0 0 ${W} ${rows.length * H + 6}" role="img" aria-label="waterfall chart">${bars.map((r, k) => {
    const y = k * H + 6, cls = r.total ? 'tot' : r.value < 0 ? 'neg' : 'pos';
    const w = Math.max(x(r.b) - x(r.a), r.value ? 1.5 : 0);
    const label = narrow ? `<text x="0" y="${y + 9}" class="wl">${r.label}</text>`
      : `<text x="${L - 8}" y="${y + 17}" text-anchor="end" class="wl">${r.label}</text>`;
    return `${label}
      <rect x="${x(r.a)}" y="${y + 4 + top}" width="${w}" height="${narrow ? 16 : H - 12}" class="${cls}" rx="3"/>
      <text x="${x(r.b) + 6}" y="${y + (narrow ? 16 + top : 17)}" class="wv">${moneyShort(r.value)}</text>`;
  }).join('')}</svg>`;
}

function render(from) {
  const bad = problems(state);
  $('#problems').textContent = bad.join('. ');
  $('#problems').hidden = !bad.length;
  for (const r of recs) {
    const el = $(`#in-${r.id}`);
    if (from !== 'field' || document.activeElement !== el) el.value = +((isPct(r) ? state[r.id] * 100 : state[r.id]).toPrecision(12));
    $(`#row-${r.id}`).classList.toggle('changed', state[r.id] !== defaults[r.id]);
  }
  for (const s of SLIDERS) {
    const v = s.local ? abated : state[s.id];
    if (from !== 'slider') $(`#sl-${s.id}`).value = v;
    $(`#sv-${s.id}`).textContent = show(s.id, v);
  }
  const changed = Object.keys(state).some((k) => state[k] !== defaults[k]) || abated;
  $('#changedNote').hidden = !changed;
  if (bad.length) return;

  const r = compute(state);
  const set = (id, html) => { $(id).innerHTML = html; };
  set('#hl-prop', `${money(r.lensA_R3_annual)} to ${money(r.lensA_R1_annual)} <small>a year</small>`);
  set('#hl-life', `${money(r.lensA_R3_life)} to ${money(r.lensA_R1_life)}`);
  set('#hl-npv', `${money(r.lensA_R3_npv)} to ${money(r.lensA_R1_npv)}`);
  set('#hl-stu', `${money(Math.min(r.lensB_S3_annual, r.lensB_S2b_annual))} to ${money(Math.max(r.lensB_S3_annual, r.lensB_S2b_annual))} <small>a year</small>`);
  set('#hl-4p', `${whole(r.students_S1)} students, ${money(r.lensB_S1_annual)} a year`);
  set('#hl-term', `${state.deal_term_years} years`);

  set('#propTable', [
    ['Plan as written', `${money(state.plan_base_av)} base, ${money(state.plan_full_av)} at full value`, 'R1'],
    ['Built up from the development program', `${money(state.program_cost)} of construction`, 'R3'],
    ['Upper case: parcels we traced, at the plan\'s 2026 values', `${money(state.county_base_av)} base, if the full value holds`, 'R2'],
  ].map(([n, d, R]) => `<tr><th>${n}<small>${d}</small></th><td>${money(r[`increase_${R}`])}</td>
    <td><b>${money(r[`lensA_${R}_annual`])}</b></td><td>${money(r[`alltax_${R}_annual`])}</td>
    <td>${money(r[`lensA_${R}_life`])}</td><td>${money(r[`lensA_${R}_npv`])}</td></tr>`).join(''));

  set('#stuTable', [
    ['If households are the four-person size used for the developer\'s spending estimate', 'S1'],
    [`Published rate × ${whole(state.dev_households)} households`, 'S2b'],
    [`Published rate × ${whole(state.plan_units)} units (plan)`, 'S2a'],
    [`Low rate × ${whole(state.plan_units)} units`, 'S3'],
  ].map(([n, S]) => `<tr><th>${n}</th><td>${whole(r[`students_${S}`])}</td><td>${whole(r[`kcps_students_${S}`])}</td>
    <td>${whole(r[`charter_students_${S}`])}</td><td><b>${money(r[`lensB_${S}_annual`])}</b></td></tr>`).join(''));
  set('#netPer', money(r.net_cost_per_kcps_student));
  set('#lifeYears', `${+r.life_factor.toFixed(2)}`);

  const wf = waterfalls(state, abated);
  set('#wfProp', waterfallSVG(wf.property));
  set('#wfStu', waterfallSVG(wf.students));
}

// ---------- start ----------
const data = await (await fetch('./assumptions.json', { cache: 'no-cache' })).json();
recs = data.inputs;
defaults = Object.fromEntries(recs.map((r) => [r.id, Number(r.value)]));
state = { ...defaults };
$('#updated').textContent = data.updated;
fromQuery();
buildSliders();
buildAssumptions();
render();

$('#resetAll').addEventListener('click', () => { state = { ...defaults }; abated = 0; history.replaceState(null, '', location.pathname); render(); });
$('#copyLink').addEventListener('click', async () => {
  const url = shareLink();
  history.replaceState(null, '', url);
  try { await navigator.clipboard.writeText(url); $('#copyLink').textContent = 'Link copied'; }
  catch { $('#copyLink').textContent = 'Link is in the address bar'; }
  setTimeout(() => { $('#copyLink').textContent = 'Copy a link to these assumptions'; }, 2500);
});
let wasNarrow = innerWidth < 600;
addEventListener('resize', () => { if ((innerWidth < 600) !== wasNarrow) { wasNarrow = !wasNarrow; render(); } });
