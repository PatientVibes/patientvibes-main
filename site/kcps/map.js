// "Where it is" map: the plan's sub-areas, project areas and parcels inside the KCPS district.
// Layers exported from the analysis QGIS project (see README). Leaflet is loaded by index.html.
const L = window.L;
const get = (f) => fetch(`map/${f}`).then((r) => r.json());
const money = (v) => (v == null ? '—' : `$${Math.round(v).toLocaleString('en-US')}`);
const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');

const [districts, subA, subB, areas, parcels, others] = await Promise.all(
  ['districts.geojson', 'subarea_a.geojson', 'subarea_b.geojson', 'project_areas.geojson', 'parcels_a.geojson', 'other_areas.geojson'].map(get));

const map = L.map('kcpsmap', { scrollWheelZoom: false, zoomSnap: 0.25 });
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors | DESE | Jackson County GIS | plan exhibits',
}).addTo(map);

const districtLayer = L.geoJSON(districts, {
  style: (f) => (f.properties.kcps
    ? { color: '#0b6e8a', weight: 3, fillColor: '#0b6e8a', fillOpacity: 0.06 }
    : { color: '#7a8a94', weight: 1, dashArray: '4 4', fill: false }),
  onEachFeature: (f, l) => l.bindTooltip(f.properties.kcps ? 'Kansas City 33 (KCPS)' : esc(f.properties.name), { sticky: true }),
}).addTo(map);

// Parcels shaded by the plan's 2026 assessed value (the Blight Study values).
const BREAKS = [10000, 50000, 250000, 1000000];
const SHADES = ['#fff3d6', '#f8d48a', '#eda34a', '#cf6a2a', '#8f3a14'];
const shade = (v) => SHADES[BREAKS.filter((b) => (v ?? 0) >= b).length];
const parcelLayer = L.geoJSON(parcels, {
  style: (f) => ({ color: '#6b4a2b', weight: 0.5, fillColor: shade(f.properties.av26), fillOpacity: 0.75 }),
  onEachFeature: (f, l) => {
    const p = f.properties;
    l.bindPopup(`<b>${esc(p.addr) || 'No address'}</b><br>${esc(p.use)}${p.pa ? ` · project area ${esc(p.pa)}` : ''}
      <br>Assessed value 2024: ${money(p.av24)}<br>Assessed value 2026 (plan): ${money(p.av26)}
      <br>2025 tax: ${money(p.tax25)}${p.tif ? `<br>County TIF tag: ${esc(p.tif)}` : ''}<br><span class="muted">Parcel ${esc(p.id)}</span>`);
  },
});

const areaLayer = L.geoJSON(areas, {
  style: { color: '#b4493a', weight: 1.5, dashArray: '5 4', fill: false },
  onEachFeature: (f, l) => l.bindTooltip(`Project area ${esc(f.properties.area)}${f.properties.acres ? ` (~${Math.round(f.properties.acres)} acres)` : ''}`, { sticky: true }),
});

const subALayer = L.geoJSON(subA, { style: { color: '#b4493a', weight: 3, fillColor: '#b4493a', fillOpacity: 0.08 } })
  .bindTooltip('Sub-Area A: Current Landing (approximate outline)', { sticky: true });
const subBLayer = L.geoJSON(subB, { style: { color: '#6a4c93', weight: 3, fillColor: '#6a4c93', fillOpacity: 0.1 } })
  .bindTooltip('Sub-Area B: Crown Center (no development program yet)', { sticky: true });

// The other MODESA 2.0 areas before Council in December 2026, drawn from the ordinances' street descriptions.
// Off by default so the main map stays simple.
const SHORT = { '261055': 'Downtown East', '261053': 'Power &amp; Light: expanded area' };
const otherLayer = L.geoJSON(others, {
  style: { color: '#555', weight: 2, dashArray: '2 5', fillColor: '#888', fillOpacity: 0.08 },
  onEachFeature: (f, l) => {
    const p = f.properties;
    if (SHORT[p.ordinance]) l.bindTooltip(SHORT[p.ordinance], { permanent: true, direction: p.ordinance === '261053' ? 'left' : 'center', className: 'arealabel' });
    else l.bindTooltip(esc(p.name), { sticky: true });
    l.bindPopup(`<b>${esc(p.name)}</b><br>${esc(p.kind)}<br>Council action: ${esc(p.action)}
      <br>Ordinance ${esc(p.ordinance)}${p.acres_stated ? ` · about ${p.acres_stated.toLocaleString('en-US')} acres` : ''}
      <br><span class="muted">Outline drawn from: ${esc(p.source)}. Approximate.</span>`);
  },
});

for (const l of [subALayer, subBLayer, parcelLayer, areaLayer]) l.addTo(map);
L.control.layers(null, {
  'KCPS and neighboring districts': districtLayer,
  'Sub-Area A outline': subALayer,
  'Project areas A1–A14': areaLayer,
  'Sub-Area A parcels (2026 value)': parcelLayer,
  'Sub-Area B outline': subBLayer,
  'Other MODESA 2.0 areas': otherLayer,
}, { collapsed: true }).addTo(map);

const legend = L.control({ position: 'bottomright' });
legend.onAdd = () => {
  const d = L.DomUtil.create('div', 'maplegend');
  const lab = ['under $10,000', '$10,000–50,000', '$50,000–250,000', '$250,000–1 million', '$1 million+'];
  d.innerHTML = `<b>Parcel assessed value, 2026</b><br>${SHADES.map((c, i) => `<i style="background:${c}"></i>${lab[i]}`).join('<br>')}
    <br><i class="ln" style="border-color:#b4493a"></i>Sub-Area A <i class="ln" style="border-color:#6a4c93"></i>Sub-Area B
    <br><i class="ln" style="border-color:#0b6e8a"></i>KCPS boundary <i class="ln" style="border-color:#555;border-top-style:dotted"></i>Other MODESA areas`;
  return d;
};
legend.addTo(map);

const downtown = L.featureGroup([subALayer, subBLayer]).getBounds().pad(0.08);
map.fitBounds(downtown);
document.getElementById('mapDowntown').addEventListener('click', () => map.fitBounds(downtown));
document.getElementById('mapOthers').addEventListener('click', () => {
  if (!map.hasLayer(otherLayer)) otherLayer.addTo(map);
  map.fitBounds(L.featureGroup([subALayer, subBLayer, otherLayer]).getBounds().pad(0.05));
});
document.getElementById('mapKcps').addEventListener('click', () => {
  if (!map.hasLayer(districtLayer)) districtLayer.addTo(map);
  map.fitBounds(districtLayer.getBounds());
});
