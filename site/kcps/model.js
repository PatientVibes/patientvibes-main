// KCPS impact model: a line-for-line port of model/reference_calc.py from the analysis
// workbook project. tests/kcps.test.mjs checks it against the Excel workbook's own results.

export const REVENUE = ['R1', 'R2', 'R3'];
export const STUDENT = ['LO', 'MID', 'HI', 'STRESS'];
const SHARES = ['discount_rate', 'escalation_rate', 'res_value_share', 'exempt_share', 'child_share_4p', 'public_share',
  'charter_share', 'net_new_share', 'res_assess_ratio', 'comm_assess_ratio'];
export const MAX_TERM = 50;

/** Share of full value reached in each year 1..MAX_TERM: straight-line ramp, zero after the term. */
export function yearWeights(ramp, term) {
  const w = [];
  for (let t = 1; t <= MAX_TERM; t++) w.push(t > term ? 0 : ramp === 0 ? 1 : Math.min(t / ramp, 1));
  return w;
}

/** Returns a list of problems (empty when the inputs are usable). */
export function problems(i) {
  const out = [];
  for (const [k, v] of Object.entries(i)) if (!Number.isFinite(v)) out.push(`${k} is not a number`);
  if (out.length) return out;
  if (!(i.deal_term_years >= 1 && i.deal_term_years <= MAX_TERM)) out.push(`Years of capture must be between 1 and ${MAX_TERM}`);
  if (!(i.ramp_years >= 0 && i.ramp_years <= i.deal_term_years)) out.push('Years to full build-out must be between 0 and the years of capture');
  if (i.res_value_share + i.exempt_share > 1) out.push('Residential share plus tax-exempt share cannot exceed 100%');
  for (const k of SHARES) if (!(i[k] >= 0 && i[k] <= 1)) out.push(`${k} must be between 0 and 1`);
  return out;
}

export function compute(i) {
  const bad = problems(i);
  if (bad.length) throw new Error(bad.join('; '));
  const r = {};
  r.increase_R1 = i.plan_full_av - i.plan_base_av;
  r.increase_R2 = i.plan_full_av - i.county_base_av;
  // Residential and exempt shares are both shares of the whole program; the rest is taxable commercial.
  r.increase_R3 = i.program_cost * (i.res_value_share * i.res_assess_ratio
    + (1 - i.res_value_share - i.exempt_share) * i.comm_assess_ratio);
  const w = yearWeights(i.ramp_years, i.deal_term_years);
  // Amounts are in today's dollars, so discount at the real rate implied by the plan's 7.5% and 3% escalation.
  r.real_discount_rate = (1 + i.discount_rate) / (1 + i.escalation_rate) - 1;
  r.life_factor = w.reduce((a, b) => a + b, 0);
  r.npv_factor = w.reduce((a, x, k) => a + x / (1 + r.real_discount_rate) ** (k + 1), 0);
  for (const R of REVENUE) {
    r[`lensA_${R}_annual`] = r[`increase_${R}`] * i.kcps_levy / 100;
    r[`alltax_${R}_annual`] = r[`increase_${R}`] * i.capturable_levy / 100;
    r[`lensA_${R}_life`] = r[`lensA_${R}_annual`] * r.life_factor;
    r[`lensA_${R}_npv`] = r[`lensA_${R}_annual`] * r.npv_factor;
  }
  r.res_kcps_tax = i.program_cost * i.res_value_share * i.res_assess_ratio * i.kcps_levy / 100;
  r.units_total = i.committed_units + i.future_units;
  r.students_LO = r.units_total * i.sgr_low;
  r.students_MID = r.units_total * i.sgr_local;
  r.students_HI = r.units_total * i.sgr_published;
  r.students_STRESS = i.dev_households * i.dev_household_size * i.child_share_4p * i.public_share;
  const net = i.cost_per_student - i.state_aid_per_student - i.other_rev_per_student;
  r.net_cost_per_kcps_student = net;
  const per = i.net_new_share * ((1 - i.charter_share) * net + i.charter_share * i.charter_passthrough_per_student);
  for (const S of STUDENT) {
    r[`kcps_students_${S}`] = r[`students_${S}`] * i.net_new_share * (1 - i.charter_share);
    r[`charter_students_${S}`] = r[`students_${S}`] * i.net_new_share * i.charter_share;
    r[`lensB_${S}_annual`] = r[`kcps_students_${S}`] * net
      + r[`charter_students_${S}`] * i.charter_passthrough_per_student;
    r[`lensB_${S}_life`] = r[`lensB_${S}_annual`] * r.life_factor;
    r[`housing_share_${S}`] = r.res_kcps_tax ? r[`lensB_${S}_annual`] / r.res_kcps_tax : 0;
  }
  r.students_MID_committed = i.committed_units * i.sgr_local;
  r.students_MID_future = i.future_units * i.sgr_local;
  r.lensB_MID_committed_annual = r.students_MID_committed * per;
  r.lensB_MID_future_annual = r.students_MID_future * per;
  return r;
}

/** The two waterfalls, as in the workbook's Dashboard sheet. `abated` = extra share of new value paying nothing. */
export function waterfalls(i, abated = 0) {
  const lev = i.kcps_levy / 100, inc = i.plan_full_av - i.plan_base_av;
  const property = [
    { label: 'KCPS tax on the full value', value: i.plan_full_av * lev, total: true },
    { label: 'Sent to the project fund', value: -inc * (1 - abated) * lev },
    { label: 'Lost to exempt or abated property', value: -inc * abated * lev },
    { label: 'KCPS keeps', value: i.plan_base_av * lev, total: true },
  ];
  const all = (i.committed_units + i.future_units) * i.sgr_local * i.net_new_share, kc = all * (1 - i.charter_share);
  const gross = kc * i.cost_per_student, aid = kc * i.state_aid_per_student, other = kc * i.other_rev_per_student;
  const pass = all * i.charter_share * i.charter_passthrough_per_student;
  const students = [
    { label: 'Cost of new KCPS students', value: gross, total: true },
    { label: 'State aid that follows them', value: -aid },
    { label: 'Prop C and other per-student revenue', value: -other },
    { label: 'Payments to charters', value: pass },
    { label: 'Net yearly cost to KCPS', value: gross - aid - other + pass, total: true },
  ];
  return { property, students };
}
