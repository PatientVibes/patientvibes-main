import { compute, problems, waterfalls } from './model.js';

const $ = (s) => document.querySelector(s);
const PCT_UNITS = new Set(['share', 'ratio']);
const SLIDERS = [
  { id: 'sgr_local', label: 'Public school students per apartment', min: 0, max: 0.5, step: 0.001,
    what: 'On average, how many public school students (K-12, district and charter) live in each new apartment.' },
  { id: 'future_units', label: 'Future apartments (inferred)', min: 0, max: 3000, step: 1,
    what: 'Apartments still to be built after the 429 already under construction. The student chart uses all apartments.' },
  { id: 'net_new_share', label: 'Share of those students new to the district', min: 0, max: 1, step: 0.01,
    what: 'A child who moves into the new apartments from elsewhere in the KCPS boundary adds no district-wide enrollment. Only students new to the district add cost.' },
  { id: 'charter_share', label: 'Share of those students in charter schools', min: 0, max: 1, step: 0.01,
    what: 'Charter funding is administered through the state. The model assumes no additional direct payment by KCPS to charter schools, so only students attending KCPS add to its cost.' },
  { id: 'cost_per_student', label: 'KCPS cost per student', min: 5000, max: 25000, step: 5,
    what: 'What KCPS spends per student from its own and state money, each year.' },
  { id: 'state_aid_per_student', label: 'State aid per added student', min: 0, max: 15000, step: 50,
    what: 'State formula money that would follow each added KCPS student. Slide it up to test a case where the state does pay for added students.' },
  { id: 'plan_base_av', label: 'Starting (base) assessed value', min: 0, max: 120e6, step: 1e4,
    what: 'The assessed value frozen at the start of the deal. Taxes on this amount keep going to KCPS; taxes on everything above it go to the project fund.' },
  { id: 'plan_full_av', label: 'Assessed value at full build-out', min: 200e6, max: 1000e6, step: 5e4,
    what: 'The taxable (assessed) value of Sub-Area A once everything is built. Assessed value is 19% of market value for apartments and 32% for commercial property.' },
  { id: 'abated', label: 'Extra share of new value tax-exempt or abated', min: 0, max: 1, step: 0.01, local: true,
    what: 'Part of the new value that pays no tax at all, because Port KC owns it or it has a tax abatement. That value sends nothing to the project fund and nothing to KCPS.',
    why: 'Starts at 0%, the ceiling case where every new building is fully taxable. Downtown precedent: One Light ($78.0 million) and Two Light ($54.3 million) had $0 taxable value every year from 2020 to 2024 under Chapter 353 abatements and TIF (Jackson County parcel records). This slider changes the chart and the “sent to the project fund” card; the exposure figures and tables stay at the fully taxable ceiling.',
    link: { text: 'Jackson County parcel records', url: 'https://jcgis.jacksongov.org/arcgis/rest/services/ParcelViewer/ParcelsAscendRelate/FeatureServer/2' } },
];

// Explanations for the headline figures, charts and table columns (filled into [data-tip] spots).
const TIPS = {
  'hl-prop': 'New assessed value captured × KCPS\'s 2026 tax rate ($5.5699 per $100). The low end is built up from the developer\'s $1.6 billion construction program; the high end uses the plan\'s own base and full value (p.17). It is exposure, not a forecast of loss: it assumes every new building is fully taxable and would be built anyway.',
  'hl-life': 'Each year\'s amount added up over the deal. Value rises in a straight line to full build-out, then holds. In today\'s dollars at 2026 tax rates.',
  'hl-npv': 'The same yearly amounts in today\'s money. The plan discounts at 7.5% and grows its projections 3% a year (Ex. 6-A, p.52); since these amounts are in today\'s dollars, we use the matching real rate, about 4.4%.',
  'hl-abated': 'The plan-as-written figure with the exempt or abated share from the bottom slider in "Try it" taken out. Exempt or abated value sends nothing to the project fund and nothing to KCPS.',
  'hl-stu': 'All 1,250 apartments × 0.02 public school students per apartment (downtown towers, 2020 Census) × net cost to KCPS per student, for the case where the deal is what gets the project built. The range runs from the Jackson County Census rate (0.01) to Montgomery County, Maryland\'s high-rise rate (0.076).',
  'wf-prop': 'Starts with KCPS\'s tax on the full build-out value. Red bars are what KCPS doesn\'t get: the tax on new value sent to the project fund, and tax lost to exempt or abated property (bottom slider). The last bar is what KCPS keeps: its tax on the frozen base.',
  'wf-stu': 'Uses all apartments × the student rate × the share new to the district. Starts with what KCPS would spend on the students who attend KCPS, then subtracts state aid and Prop C sales tax that follow them, and adds any direct payments to charters. The last bar is KCPS\'s net yearly cost.',
  'map': 'Sub-Area boundaries and project areas A1-A14 were traced from the plan\'s Exhibit 2.2-A map and are approximate (about 25 meters). The plan\'s legal descriptions (Exhibits 1.1-1.2) are the authority. Parcels, values and TIF tags come from Jackson County GIS and the plan\'s Blight Study (Ex. 11-A); a parcel is shown if at least half of it lies inside the traced outline. District lines: Missouri DESE. Owner names are left off on purpose.',
  'col-captured': 'Assessed value at full build-out minus the base. This is the value whose taxes go to the project fund instead of to KCPS and the other districts.',
  'col-kcps': 'Captured value × KCPS\'s 2026 rate ($5.5699 per $100), per year at full build-out.',
  'col-all': 'Captured value × every rate the plan captures ($8.5379 per $100 in 2026: all districts except the blind pension levy).',
  'col-life': 'The yearly KCPS amount added up over the deal, with a straight-line phase-in.',
  'col-npv': 'The same stream in today\'s money, at the real rate matching the plan\'s 7.5% discount rate and 3% escalation.',
  'col-students': 'Public school students living in the new housing: district and charter.',
  'col-kcpsstu': 'Students new to the district who attend KCPS: students × share new × (1 − charter share).',
  'col-charter': 'Students new to the district who attend charter schools. Their funding comes through the state, not from KCPS directly.',
  'col-net': 'KCPS students × (cost per student − state aid − Prop C), plus any direct payments to charters.',
};

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const tip = (html) => `<span class="tip"><button type="button" class="tipbtn" aria-label="Explain" aria-expanded="false">i</button><span class="bubble" role="tooltip">${html}</span></span>`;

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
  $('#sliders').innerHTML = SLIDERS.map((s) => {
    const r = recs.find((x) => x.id === s.id) ?? s;
    const src = r.link ? `<br><a href="${r.link.url}" target="_blank" rel="noopener">Source: ${esc(r.link.text)}</a>`
      : r.citation ? `<br>Source: ${esc(r.citation)}` : '';
    const start = s.local ? '0%' : show(s.id, defaults[s.id]);
    const body = `<b>What it is.</b> ${esc(s.what)}<br><b>Why it starts at ${start}.</b> ${esc(r.why ?? s.why)}${src}`;
    return `<div class="slider"><span><span><label for="sl-${s.id}">${s.label}</label> ${tip(body)}</span> <b id="sv-${s.id}"></b></span>
      <input type="range" id="sl-${s.id}" min="${s.min}" max="${s.max}" step="${s.step}"></div>`;
  }).join('');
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
        ${r.why ? `<div class="why"><b>Why this value:</b> ${esc(r.why)}</div>` : ''}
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
  set('#hl-stu', `${money(r.lensB_MID_annual)} <small>a year (range ${money(r.lensB_LO_annual)} to ${money(r.lensB_HI_annual)})</small>`);
  set('#hl-4p', `${whole(r.students_STRESS)} students, ${money(r.lensB_STRESS_annual)} a year`);
  set('#hl-abpct', `${+(abated * 100).toFixed(0)}%`);
  set('#hl-abated', `${money(r.increase_R1 * (1 - abated) * state.kcps_levy / 100)} <small>a year</small>`);
  set('#hl-term', `${state.deal_term_years} years`);

  set('#propTable', [
    ['Plan as written', `${money(state.plan_base_av)} base, ${money(state.plan_full_av)} at full value`, 'R1'],
    ['Built up from the development program', `${money(state.program_cost)} of construction`, 'R3'],
    ['Upper case: parcels we traced, at the plan\'s 2026 values', `${money(state.county_base_av)} base, if the full value holds`, 'R2'],
  ].map(([n, d, R]) => `<tr><th>${n}<small>${d}</small></th><td>${money(r[`increase_${R}`])}</td>
    <td><b>${money(r[`lensA_${R}_annual`])}</b></td><td>${money(r[`alltax_${R}_annual`])}</td>
    <td>${money(r[`lensA_${R}_life`])}</td><td>${money(r[`lensA_${R}_npv`])}</td></tr>`).join(''));

  set('#stuTable', [
    ['Central: downtown towers\' rate × all apartments', 'MID'],
    ['Low: Jackson County Census rate × all apartments', 'LO'],
    ['High: Montgomery County, Maryland rate × all apartments', 'HI'],
    ['Stress test, not a forecast: four-person households (see below)', 'STRESS'],
  ].map(([n, S]) => `<tr><th>${n}</th><td>${whole(r[`students_${S}`])}</td><td>${whole(r[`kcps_students_${S}`])}</td>
    <td>${whole(r[`charter_students_${S}`])}</td><td><b>${money(r[`lensB_${S}_annual`])}</b></td></tr>`).join(''));
  set('#stuSplit', `the ${whole(state.committed_units)} apartments already under construction account for about ${whole(r.students_MID_committed)} students and ${money(r.lensB_MID_committed_annual)} a year, and the ${whole(state.future_units)} inferred future apartments for about ${whole(r.students_MID_future)} students and ${money(r.lensB_MID_future_annual)} a year`);
  set('#netPer', money(r.net_cost_per_kcps_student));
  set('#askStu', `${money(r.lensB_MID_annual)} a year at our central estimate and ${money(r.lensB_HI_annual)} at the high rate`);
  set('#askShare', r.res_kcps_tax > 0 ? `${(100 * r.housing_share_MID).toFixed(1)}% and ${(100 * r.housing_share_HI).toFixed(1)}%` : '—');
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
for (const el of document.querySelectorAll('[data-tip]')) el.insertAdjacentHTML('beforeend', ' ' + tip(esc(TIPS[el.dataset.tip])));
document.addEventListener('click', (e) => {
  const b = e.target.closest('.tipbtn');
  for (const t of document.querySelectorAll('.tip.open')) if (!b || t !== b.parentElement) { t.classList.remove('open'); t.firstElementChild.setAttribute('aria-expanded', 'false'); }
  if (b) { e.preventDefault(); const open = b.parentElement.classList.toggle('open'); b.setAttribute('aria-expanded', String(open)); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelectorAll('.tip.open').forEach((t) => t.classList.remove('open')); });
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
