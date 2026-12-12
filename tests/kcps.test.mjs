// The web page's model must reproduce the Excel workbook. expected_summary.json is the
// workbook's own output (read back from Excel) for fixture_inputs.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compute, problems, waterfalls } from '../site/kcps/model.js';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const toInputs = (recs) => Object.fromEntries(recs.map((r) => [r.id, Number(r.value)]));
const fixture = toInputs(load('./kcps/fixture_inputs.json').inputs);
const expected = load('./kcps/expected_summary.json');
const close = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

test('every workbook output is reproduced by the web model', () => {
  const r = compute(fixture);
  const keys = Object.keys(expected).filter((k) => k !== 'inputs_hash');
  assert.ok(keys.length >= 37);
  for (const k of keys) assert.ok(close(r[k], expected[k]), `${k}: web ${r[k]} vs workbook ${expected[k]}`);
});

test('the page ships the same starting values the workbook used', () => {
  const site = toInputs(load('../site/kcps/assumptions.json').inputs);
  assert.deepEqual(Object.keys(site).sort(), Object.keys(fixture).sort());
  // Edit site/kcps/assumptions.json freely; if you change a starting value, refresh the fixture and
  // expected summary from the workbook so the published page and the Excel file still agree.
  for (const k of Object.keys(fixture)) assert.equal(site[k], fixture[k], k);
});

test('every input on the page names a source', () => {
  for (const r of load('../site/kcps/assumptions.json').inputs)
    assert.ok(r.link?.url || r.citation, `${r.id} has no source`);
});

test('bad inputs are reported, not computed', () => {
  assert.match(problems({ ...fixture, ramp_years: 40 }).join(), /build-out/);
  assert.match(problems({ ...fixture, res_value_share: 0.9 }).join(), /exceed 100%/);
  assert.match(problems({ ...fixture, charter_share: NaN }).join(), /not a number/);
  assert.throws(() => compute({ ...fixture, deal_term_years: 0 }));
});

test('waterfalls balance', () => {
  for (const abated of [0, 0.3, 1]) {
    const { property, students } = waterfalls(fixture, abated);
    const sum = (rows) => rows.slice(0, -1).reduce((a, x) => a + x.value, 0);
    assert.ok(close(sum(property), property.at(-1).value));
    assert.ok(close(sum(students), students.at(-1).value));
  }
  const s = waterfalls(fixture).students.at(-1).value;
  assert.ok(close(s, compute(fixture).lensB_S2a_annual));
});

test('map parcels add up to the model\'s traced-parcel base value', () => {
  const parcels = load('../site/kcps/map/parcels_a.geojson').features;
  assert.equal(parcels.length, 302);
  const sum = parcels.reduce((a, f) => a + (f.properties.av26 ?? 0), 0);
  assert.ok(close(sum, fixture.county_base_av), `map ${sum} vs model ${fixture.county_base_av}`);
  assert.ok(parcels.every((f) => !('owner' in f.properties)), 'owner names must stay off the public map');
});
