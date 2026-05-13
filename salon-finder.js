(function(){
  var ROOT_ID = "la-oc-salon-finder";
  function init(){
    var root = document.getElementById(ROOT_ID);
    if(!root){ console.warn("[salon-finder] missing #" + ROOT_ID); return; }
    if(!window.SALON_DATA){ console.warn("[salon-finder] window.SALON_DATA not loaded"); return; }
    root.innerHTML = "<div class=\"wrap\">\n<header>\n<div class=\"eyebrow\">Free tool from Beyond 21st Century Beauty Academy</div>\n<h1>LA + OC Salon Finder</h1>\n<p class=\"sub\">Search 21,496 licensed beauty salons across Los Angeles and Orange County. Look up any ZIP code, browse by city, or set a radius around your home or campus.</p>\n<p class=\"sub-small\">Data: California Dept. of Consumer Affairs \u00b7 Board of Barbering &amp; Cosmetology \u00b7 May 1, 2026 snapshot</p>\n</header>\n\n<div class=\"tabs\">\n<button class=\"tab active\" data-mode=\"zip\">ZIP</button>\n<button class=\"tab\" data-mode=\"city\">City</button>\n<button class=\"tab\" data-mode=\"radius\">Radius</button>\n</div>\n\n<div class=\"search\">\n<input id=\"q\" type=\"text\" placeholder=\"e.g. 90670\" autocomplete=\"off\">\n<button id=\"go\">Look up</button>\n</div>\n\n<div class=\"radius-chips\" id=\"radiusChips\">\n<button class=\"radius-chip\" data-r=\"3\">3 mi</button>\n<button class=\"radius-chip active\" data-r=\"5\">5 mi</button>\n<button class=\"radius-chip\" data-r=\"10\">10 mi</button>\n<button class=\"radius-chip\" data-r=\"15\">15 mi</button>\n<button class=\"radius-chip\" data-r=\"25\">25 mi</button>\n</div>\n\n<p class=\"hint\" id=\"hint\">Enter a 5-digit ZIP code in LA or Orange County</p>\n<div class=\"suggestions\" id=\"suggestions\"></div>\n\n<div class=\"results\" id=\"results\"></div>\n\n<div class=\"legend\">\n<div class=\"item\"><span class=\"badge suite\">Suite</span> Inside a salon-suite building (Sola, Phenix, Salon Republic, etc.)</div>\n<div class=\"item\"><span class=\"badge new\">New</span> Licensed in 2024 or later</div>\n</div>\n\n<p class=\"footer\">Source: California Department of Consumer Affairs \u00b7 Board of Barbering &amp; Cosmetology \u00b7 May 1, 2026.<br>Built by <a href=\"https://www.beyondcosmo.com\">Beyond 21st Century Beauty Academy</a> \u00b7 Santa Fe Springs, CA</p>\n</div>";

    // --- begin embedded widget logic ---
const D = window.SALON_DATA;

const ZIPS = D.z;
const CITY_INDEX = D.c;
const CITY_NAMES = Object.keys(CITY_INDEX);

const INITIAL_VISIBLE = 20;
const SHOW_MORE_BATCH = 80;
const DOM_HARD_CAP = 500;

let currentSalons = [];
let currentScope = '';
let currentSort = 'newest';
let currentShowZip = false;
let visibleCount = INITIAL_VISIBLE;

function fmt(n){ return n.toLocaleString('en-US'); }
function countyName(c){ return c === 'L' ? 'Los Angeles' : 'Orange'; }

function haversine(lat1, lon1, lat2, lon2){
  const R = 3959, tr = x => x * Math.PI / 180;
  const dLat = tr(lat2-lat1), dLon = tr(lon2-lon1);
  const h = Math.sin(dLat/2)**2 + Math.cos(tr(lat1))*Math.cos(tr(lat2))*Math.sin(dLon/2)**2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function zipRank(zip){
  const arr = Object.entries(ZIPS).map(([z, d]) => [z, d[4]]);
  arr.sort((a,b) => b[1] - a[1]);
  return arr.findIndex(([z]) => z === zip) + 1;
}

function collectSalons(zipList){
  const out = [];
  zipList.forEach(z => {
    const d = ZIPS[z]; if (!d) return;
    const city = d[2];
    d[8].forEach(s => out.push({
      zip: z, city, name: s[0], address: s[1],
      status: s[2], year: s[3], suite: s[4] === "1"
    }));
  });
  return out;
}

function sortSalons(salons, mode){
  const copy = salons.slice();
  if (mode === 'newest') copy.sort((a,b) => (parseInt(b.year)||0) - (parseInt(a.year)||0) || a.name.localeCompare(b.name));
  else if (mode === 'oldest') copy.sort((a,b) => (parseInt(a.year)||9999) - (parseInt(b.year)||9999) || a.name.localeCompare(b.name));
  else if (mode === 'alpha') copy.sort((a,b) => a.name.localeCompare(b.name));
  return copy;
}

function mapsUrl(s){
  const parts = [s.name, s.address, s.city, 'CA', s.zip].filter(Boolean).join(' ');
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(parts);
}

function csvEscape(s){
  if (s == null) return '';
  s = String(s);
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function downloadCSV(){
  if (!currentSalons.length) return;
  const headers = ['Business Name','ZIP','City','Address','State','Status','License Year','Suite Building','Google Maps URL'];
  const sorted = sortSalons(currentSalons, currentSort);
  const rows = sorted.map(s => [
    s.name, s.zip, s.city, s.address, 'CA',
    s.status === 'C' ? 'Active' : s.status === 'D' ? 'Delinquent' : 'Inactive',
    s.year || '', s.suite ? 'Yes' : 'No', mapsUrl(s),
  ].map(csvEscape).join(','));
  const csv = headers.join(',') + '\n' + rows.join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'salons-' + currentScope.toLowerCase() + '.csv';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function renderSalonRows(){
  const list = document.getElementById('salon-list');
  if (!list) return;
  const sorted = sortSalons(currentSalons, currentSort);
  const cap = Math.min(visibleCount, DOM_HARD_CAP, sorted.length);
  const shown = sorted.slice(0, cap);

  list.innerHTML = shown.map(s => {
    const statusBadge = s.status === 'C'
      ? `<span class="badge active">Active</span>`
      : s.status === 'D' ? `<span class="badge delin">Delinquent</span>`
      : `<span class="badge active">Inactive</span>`;
    const newBadge = (s.year && parseInt(s.year) >= 2024 && s.status === 'C')
      ? ` <span class="badge new">New</span>` : '';
    const suiteBadge = s.suite ? ` <span class="badge suite" title="Suite-rental building">Suite</span>` : '';
    const meta = currentShowZip
      ? `<span class="zip-pill" data-z="${s.zip}">${s.zip}</span> ${s.city} · ${s.address || '—'}`
      : (s.address || '—');
    return `<div class="row">
      <div class="left">
        <div class="name">${s.name}</div>
        <div class="meta">${meta}</div>
        <a class="map-link" href="${mapsUrl(s)}" target="_blank" rel="noopener">📍 View on map</a>
      </div>
      <div class="right">${statusBadge}${newBadge}${suiteBadge}<div class="small">Licensed ${s.year || 'n/a'}</div></div>
    </div>`;
  }).join('');

  const sm = document.getElementById('show-more');
  const note = document.getElementById('salon-note');
  if (sm){
    const remaining = sorted.length - cap;
    if (remaining > 0 && cap < DOM_HARD_CAP){
      sm.style.display = '';
      sm.textContent = `Show ${Math.min(SHOW_MORE_BATCH, remaining)} more  ·  ${fmt(remaining)} remaining`;
    } else { sm.style.display = 'none'; }
  }
  if (note){
    if (cap >= DOM_HARD_CAP && sorted.length > DOM_HARD_CAP){
      note.textContent = `Showing first ${fmt(DOM_HARD_CAP)} of ${fmt(sorted.length)} sorted by ${currentSort}. Use the CSV export for the full list.`;
    } else if (cap === sorted.length && visibleCount > INITIAL_VISIBLE){
      note.textContent = `Showing all ${fmt(sorted.length)} salons in scope.`;
    } else {
      note.textContent = `${fmt(sorted.length)} salons in this scope. Sort or export to access all of them.`;
    }
  }

  list.querySelectorAll('.zip-pill[data-z]').forEach(p => {
    p.addEventListener('click', () => {
      setMode('zip');
      document.getElementById('q').value = p.dataset.z;
      renderZip(p.dataset.z);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
}

function renderSalonSection(scopeTotal, scopeLabel){
  if (!currentSalons.length) return '';
  return `<div class="section">
    <div class="section-head">
      <h3>Salons${scopeLabel ? ' ' + scopeLabel : ''} (${fmt(scopeTotal)} total)</h3>
      <div class="toolbar">
        <select class="sort-select" id="sort-select">
          <option value="newest">Sort: Newest</option>
          <option value="oldest">Sort: Oldest</option>
          <option value="alpha">Sort: A–Z</option>
        </select>
        <button class="export-btn" id="export-btn">⬇ CSV (all ${fmt(currentSalons.length)})</button>
      </div>
    </div>
    <div id="salon-list"></div>
    <button class="show-more" id="show-more" style="display:none">Show more</button>
    <p class="note" id="salon-note"></p>
  </div>`;
}

function renderZipBreakdownHTML(zipList, heading){
  let html = `<div class="section"><h3 style="margin-bottom:12px">${heading}</h3>`;
  zipList.forEach(z => {
    const d = ZIPS[z]; if (!d) return;
    const suiteText = d[9] > 0 ? `${fmt(d[9])} in suite buildings` : 'no suite buildings';
    html += `<div class="row">
      <div class="left"><div class="name"><span class="zip-pill" data-z="${z}">${z}</span> ${d[2]}</div><div class="meta">${fmt(d[5])} active · ${fmt(d[6])} delinquent · ${suiteText}</div></div>
      <div class="right"><div class="count">${fmt(d[4])} salons</div><div class="small">${fmt(d[7])} new in 24mo</div></div>
    </div>`;
  });
  html += `</div>`;
  return html;
}

function wireCardInteractions(el){
  el.querySelectorAll('.zip-pill[data-z]').forEach(p => {
    if (p.closest('#salon-list')) return;
    p.addEventListener('click', () => {
      setMode('zip');
      document.getElementById('q').value = p.dataset.z;
      renderZip(p.dataset.z);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
  const sortEl = el.querySelector('#sort-select');
  if (sortEl){
    sortEl.value = currentSort;
    sortEl.addEventListener('change', () => { currentSort = sortEl.value; visibleCount = INITIAL_VISIBLE; renderSalonRows(); });
  }
  const exportEl = el.querySelector('#export-btn');
  if (exportEl) exportEl.addEventListener('click', downloadCSV);
  const sm = el.querySelector('#show-more');
  if (sm) sm.addEventListener('click', () => { visibleCount += SHOW_MORE_BATCH; renderSalonRows(); });
}

function renderZip(zip){
  const el = document.getElementById('results');
  const d = ZIPS[zip];
  if (!d){
    el.classList.add('show');
    el.innerHTML = `<div class="empty"><strong>${zip}</strong> isn\'t in our LA or Orange County dataset.<br>Try a different ZIP — the data covers all licensed establishments in both counties as of May 2026.</div>`;
    return;
  }
  const [lat, lon, city, ccode, total, active, delin, new24, salons, suite] = d;
  const rank = zipRank(zip);
  const totalZips = Object.keys(ZIPS).length;

  const nearby = Object.entries(ZIPS)
    .filter(([z]) => z !== zip)
    .map(([z, x]) => ({ zip: z, city: x[2], total: x[4], new24: x[7], suite: x[9], dist: haversine(lat, lon, x[0], x[1]) }))
    .filter(n => n.dist <= 8)
    .sort((a,b) => b.total - a.total)
    .slice(0, 6);

  currentSalons = salons.map(s => ({ zip, city, name: s[0], address: s[1], status: s[2], year: s[3], suite: s[4] === "1" }));
  currentShowZip = false;
  currentScope = 'ZIP-' + zip;
  visibleCount = INITIAL_VISIBLE; currentSort = 'newest';

  let html = `<div class="card">
    <p class="label">${countyName(ccode)} County</p>
    <h2>${city} · ${zip}</h2>
    <div class="stats">
      <div class="stat"><div class="n">${fmt(total)}</div><div class="l">Total salons</div></div>
      <div class="stat"><div class="n">${fmt(active)}</div><div class="l">Active now</div></div>
      <div class="stat"><div class="n">${fmt(new24)}</div><div class="l">New (24 mo)</div></div>
      <div class="stat"><div class="n">${fmt(suite)}</div><div class="l">In suite bldgs</div></div>
    </div>`;
  html += renderSalonSection(total, 'in this ZIP');
  if (nearby.length){
    html += `<div class="section"><h3 style="margin-bottom:12px">Nearby ZIPs within 8 miles</h3>`;
    nearby.forEach(n => {
      const suiteTxt = n.suite > 0 ? `${fmt(n.suite)} in suite bldgs` : 'no suite bldgs';
      html += `<div class="row">
        <div class="left"><div class="name"><span class="zip-pill" data-z="${n.zip}">${n.zip}</span> ${n.city}</div><div class="meta">${n.dist.toFixed(1)} mi · ${suiteTxt}</div></div>
        <div class="right"><div class="count">${fmt(n.total)} salons</div><div class="small">${fmt(n.new24)} new in 24mo</div></div>
      </div>`;
    });
    html += `</div>`;
  }
  html += `<p class="note">ZIP #${rank} of ${totalZips} in LA + OC by salon count.</p>`;
  html += `</div>`;
  el.classList.add('show'); el.innerHTML = html;
  renderSalonRows(); wireCardInteractions(el);
}

function renderCity(cityName){
  const el = document.getElementById('results');
  const zips = CITY_INDEX[cityName];
  if (!zips || !zips.length){
    el.classList.add('show');
    el.innerHTML = `<div class="empty">No data found for <strong>${cityName}</strong>. Try a different city.</div>`;
    return;
  }
  let total = 0, active = 0, new24 = 0, suite = 0;
  zips.forEach(z => { total += ZIPS[z][4]; active += ZIPS[z][5]; new24 += ZIPS[z][7]; suite += ZIPS[z][9]; });
  const ccode = ZIPS[zips[0]][3];

  currentSalons = collectSalons(zips);
  currentShowZip = true; currentScope = 'City-' + cityName.replace(/\s+/g, '_');
  visibleCount = INITIAL_VISIBLE; currentSort = 'newest';

  let html = `<div class="card">
    <p class="label">${countyName(ccode)} County</p>
    <h2>${cityName}</h2>
    <div class="stats">
      <div class="stat"><div class="n">${fmt(total)}</div><div class="l">Total salons</div></div>
      <div class="stat"><div class="n">${fmt(active)}</div><div class="l">Active now</div></div>
      <div class="stat"><div class="n">${fmt(new24)}</div><div class="l">New (24 mo)</div></div>
      <div class="stat"><div class="n">${fmt(suite)}</div><div class="l">In suite bldgs</div></div>
    </div>`;
  html += renderSalonSection(total, `in ${cityName}`);
  html += renderZipBreakdownHTML(zips, `ZIP code breakdown · ${zips.length} ZIPs`);
  html += `<p class="note">Click any ZIP pill to drill into that ZIP\'s details.</p>`;
  html += `</div>`;
  el.classList.add('show'); el.innerHTML = html;
  renderSalonRows(); wireCardInteractions(el);
}

let currentRadius = 5;

function renderRadius(zip, miles){
  const el = document.getElementById('results');
  const center = ZIPS[zip];
  if (!center){
    el.classList.add('show');
    el.innerHTML = `<div class="empty"><strong>${zip}</strong> isn\'t in our LA or Orange County dataset. Try a different center ZIP.</div>`;
    return;
  }
  const [lat, lon, centerCity, ccode] = center;
  const within = Object.entries(ZIPS)
    .map(([z, x]) => ({ zip: z, city: x[2], total: x[4], active: x[5], delin: x[6], new24: x[7], suite: x[9], dist: haversine(lat, lon, x[0], x[1]) }))
    .filter(n => n.dist <= miles)
    .sort((a, b) => a.dist - b.dist);

  let total = 0, active = 0, new24 = 0, suite = 0;
  within.forEach(n => { total += n.total; active += n.active; new24 += n.new24; suite += n.suite; });

  currentSalons = collectSalons(within.map(n => n.zip));
  currentShowZip = true; currentScope = 'Radius-' + zip + '-' + miles + 'mi';
  visibleCount = INITIAL_VISIBLE; currentSort = 'newest';

  let html = `<div class="card">
    <p class="label">${miles}-mile radius around ${zip}</p>
    <h2>${centerCity} area</h2>
    <div class="stats">
      <div class="stat"><div class="n">${fmt(total)}</div><div class="l">Total salons</div></div>
      <div class="stat"><div class="n">${fmt(active)}</div><div class="l">Active now</div></div>
      <div class="stat"><div class="n">${fmt(new24)}</div><div class="l">New (24 mo)</div></div>
      <div class="stat"><div class="n">${fmt(suite)}</div><div class="l">In suite bldgs</div></div>
    </div>`;
  html += renderSalonSection(total, `within ${miles} miles`);
  if (within.length){
    html += `<div class="section"><h3 style="margin-bottom:12px">ZIPs in this radius (closest first)</h3>`;
    within.forEach(n => {
      const suiteTxt = n.suite > 0 ? `${fmt(n.suite)} in suite bldgs` : 'no suite bldgs';
      html += `<div class="row">
        <div class="left"><div class="name"><span class="zip-pill" data-z="${n.zip}">${n.zip}</span> ${n.city}</div><div class="meta">${n.dist.toFixed(1)} mi · ${fmt(n.active)} active · ${suiteTxt}</div></div>
        <div class="right"><div class="count">${fmt(n.total)} salons</div><div class="small">${fmt(n.new24)} new in 24mo</div></div>
      </div>`;
    });
    html += `</div>`;
    html += `<p class="note">Click any ZIP pill to drill into that ZIP\'s details.</p>`;
  }
  html += `</div>`;
  el.classList.add('show'); el.innerHTML = html;
  renderSalonRows(); wireCardInteractions(el);
}

let mode = 'zip';
const qEl = document.getElementById('q');
const hintEl = document.getElementById('hint');
const sugEl = document.getElementById('suggestions');
const radiusChips = document.getElementById('radiusChips');

function setMode(m){
  mode = m;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.mode === m));
  sugEl.classList.remove('show');
  if (m === 'zip'){
    qEl.placeholder = 'e.g. 90670'; qEl.inputMode = 'numeric'; qEl.maxLength = 5; qEl.value = '90670';
    hintEl.textContent = 'Enter a 5-digit ZIP code in LA or Orange County';
    radiusChips.classList.remove('show'); renderZip('90670');
  } else if (m === 'city'){
    qEl.placeholder = 'e.g. Anaheim, Whittier, Long Beach'; qEl.inputMode = 'text'; qEl.maxLength = 40; qEl.value = 'Whittier';
    hintEl.textContent = 'Type a city name in LA or Orange County';
    radiusChips.classList.remove('show'); renderCity('Whittier');
  } else {
    qEl.placeholder = 'Center ZIP (e.g. 90670)'; qEl.inputMode = 'numeric'; qEl.maxLength = 5; qEl.value = '90670';
    hintEl.textContent = 'Enter a center ZIP, then pick a radius';
    radiusChips.classList.add('show'); renderRadius('90670', currentRadius);
  }
}

document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => setMode(t.dataset.mode)));

document.querySelectorAll('.radius-chip').forEach(c => c.addEventListener('click', () => {
  document.querySelectorAll('.radius-chip').forEach(x => x.classList.toggle('active', x === c));
  currentRadius = parseInt(c.dataset.r);
  if (mode === 'radius') renderRadius(qEl.value.trim().slice(0,5), currentRadius);
}));

document.getElementById('go').addEventListener('click', () => {
  const v = qEl.value.trim();
  if (mode === 'zip' && v.length === 5){ renderZip(v); sugEl.classList.remove('show'); }
  else if (mode === 'city'){
    const match = CITY_NAMES.find(c => c.toLowerCase() === v.toLowerCase()) ||
                  CITY_NAMES.find(c => c.toLowerCase().startsWith(v.toLowerCase()));
    if (match){ renderCity(match); sugEl.classList.remove('show'); qEl.value = match; }
    else { renderCity(v); }
  }
  else if (mode === 'radius' && v.length === 5){ renderRadius(v, currentRadius); sugEl.classList.remove('show'); }
});

qEl.addEventListener('keypress', e => { if (e.key === 'Enter') document.getElementById('go').click(); });

qEl.addEventListener('input', () => {
  const v = qEl.value.trim().toLowerCase();
  if (mode !== 'city' || v.length < 2){ sugEl.classList.remove('show'); return; }
  const matches = CITY_NAMES.filter(c => c.toLowerCase().includes(v)).slice(0, 8);
  if (!matches.length){ sugEl.classList.remove('show'); return; }
  sugEl.innerHTML = matches.map(m => `<div class="suggestion" data-city="${m}">${m} <span style="float:right;color:var(--muted);font-size:12px">${CITY_INDEX[m].length} ZIPs</span></div>`).join('');
  sugEl.classList.add('show');
  sugEl.querySelectorAll('.suggestion').forEach(s => s.addEventListener('click', () => {
    qEl.value = s.dataset.city; sugEl.classList.remove('show'); renderCity(s.dataset.city);
  }));
});

window.addEventListener('DOMContentLoaded', () => setMode('zip'));
    // --- end embedded widget logic ---
  }
  if(document.readyState === "loading"){ document.addEventListener("DOMContentLoaded", init); }
  else { init(); }
})();
