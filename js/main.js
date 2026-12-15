/* Across History: the page scrolls an empty track. Scroll position becomes a smoothed "story position" u
   that drives both the story panel (one story glides up at a time) and the map (a dotted path travels to
   the next place and a new dot pops in). Every entry is a dot in its Impact Agenda color; by the end the
   whole map is full. Engine-agnostic: see js/engine.js. */
(function(){
  const E = window.ENTRIES || [];
  const N = E.length;
  const CFG = window.TCF_MAP_CONFIG || {};
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = s => document.querySelector(s);
  const SVGNS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs) => { const n = document.createElementNS(SVGNS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const clamp = (v,a=0,b=1) => Math.max(a, Math.min(b, v));
  const lerp = (a,b,t) => a + (b - a) * t;
  const smooth = t => t * t * (3 - 2 * t);

  /* Scroll pacing, in screen heights: the intro, each story, and the closing view. */
  const INTRO = 1.6, STEP = 1.15, END = 1.1;

  /* Areas of impact: the 17 fields of interest grouped under the foundation's Impact Agenda colors. */
  const THEMES = {
    region:{name:'Grow Our Region', color:'#1A8DA9', desc:'Arts and culture, environment, science and civic life'},
    neigh:{name:'Vibrant Neighborhoods', color:'#C0629A', desc:'Housing, community development, safety and recreation'},
    pros:{name:'Connect People to Prosperity', color:'#EE7331', desc:'Education, opportunity and civil rights'},
    well:{name:'Well-being', color:'#CB1E4B', desc:'Health and human services'},
    org:{name:'Philanthropy and the Foundation', color:'#086C43', desc:'The gifts, leaders and milestones that built the foundation'}
  };
  const ORDER = ['region','neigh','pros','well','org'];
  const shown = Object.fromEntries(ORDER.map(k => [k, true]));

  /* Entries that share one address bloom outward in a sunflower pattern so every one stays visible. */
  const groups = {};
  E.forEach(e => { const k = e.lat + ',' + e.lng; e.k = (groups[k] = (groups[k] || 0) + 1) - 1; });
  E.forEach(e => { const r = e.k ? 7.2 * Math.sqrt(e.k) : 0, a = e.k * 2.39996; e.ox = r * Math.cos(a); e.oy = r * Math.sin(a); });
  const places = Object.keys(groups).length;
  // Unique places: in 3D each one gets a single beam, with its stories clustered at the top.
  const PL = [], plIdx = {};
  E.forEach(e => { const k = e.lat + ',' + e.lng; if (!(k in plIdx)) { plIdx[k] = PL.length; PL.push({lat:e.lat, lng:e.lng}); } e.pk = plIdx[k]; });

  /* ---------- Story slides ---------- */
  const imgSrc = f => 'assets/img/' + encodeURIComponent(f);
  function photos(e){
    if (!e.im || !e.im.length) return '';
    const [f, w, h] = e.im[0];
    const portrait = h > w * 1.05 || w < 220;
    const thumbs = e.im.length > 1 ? `<div class="thumbs">${e.im.map(([g], k) =>
      `<button type="button" aria-pressed="${k === 0}" aria-label="Show photo ${k + 1} of ${e.im.length}" data-f="${esc(g)}"><img data-src="${imgSrc(g)}" alt="" decoding="async"></button>`).join('')}</div>` : '';
    return `<figure class="ph-img${portrait ? ' portrait' : ''}"><img class="main" data-src="${imgSrc(f)}" alt="Photo from the centennial timeline: ${esc(e.t)}" width="${w}" height="${h}" decoding="async">${thumbs}</figure>`;
  }
  // 2015+ entries say what part the foundation played, so the map never claims more than it did.
  const ROLE = r => /^Led/.test(r) ? 'Led by the foundation' : /^Co-led/.test(r) ? 'Co-led with partners' : /^Funder/.test(r) ? 'Foundation as funder' : /^Partner/.test(r) ? 'Foundation as partner' : r;
  const slidesHtml = E.map((e, i) => {
    const th = THEMES[e.th];
    const where = e.ab && /^Inferred|^Researched: foundation office/.test(e.ab) ? "The foundation's office at the time" : '';
    return `<section class="slide story" data-s="${i + 1}" style="--c:${th.color}" aria-labelledby="t-${i}"><div class="slide-in">
        <div class="meta"><span class="theme"><i></i>${esc(th.name)}</span><span class="when">${esc(e.d)}</span></div>
        ${e.ro ? `<p class="role">${esc(ROLE(e.ro))}</p>` : ''}
        <h2 class="t-h3" id="t-${i}">${esc(e.t)}</h2>
        ${photos(e)}
        <p>${esc(e.b)}</p>
        <div class="where"><svg class="ic" aria-hidden="true"><use href="#i-pin"/></svg><span><b>${esc(e.a)}</b>${e.ap ? '<span class="tag">Approximate</span>' : ''}${where ? `<small>${where}</small>` : ''}</span></div>
        ${e.u ? `<a class="btn-text more" href="${esc(e.u)}" target="_blank" rel="noopener">Read the full story <svg class="ic" aria-hidden="true"><use href="#i-open"/></svg></a>` : ''}
      </div></section>`;
  }).join('');
  $('#end').insertAdjacentHTML('beforebegin', slidesHtml);
  $('#end').dataset.s = N + 1;
  const slides = [...document.querySelectorAll('.slide')]; // 0 intro, 1..N stories, N+1 end
  /* Photos load a few stories ahead of the reader. Each one fades in once it has arrived (no half-drawn
     images), the one on screen is fetched first, and a photo that fails on a patchy phone connection is
     tried again a couple of times instead of staying blank. */
  const loaded = new Array(slides.length).fill(false);
  function fetchImg(img, src, tries = 0){
    img.onload = () => img.classList.add('in');
    img.onerror = () => { if (tries < 2) setTimeout(() => fetchImg(img, src + (src.includes('?') ? '' : '?r=' + (tries + 1)), tries + 1), 1200 * (tries + 1)); };
    img.src = src;
    if (img.complete && img.naturalWidth) img.classList.add('in');
  }
  function loadImages(k, now){
    if (k < 0 || k >= slides.length || loaded[k]) return;
    loaded[k] = true;
    slides[k].querySelectorAll('img[data-src]').forEach(img => {
      if (now && img.classList.contains('main')) img.fetchPriority = 'high';
      fetchImg(img, img.dataset.src); img.removeAttribute('data-src');
    });
  }
  $('#strip').addEventListener('click', ev => {
    const b = ev.target.closest('.thumbs button'); if (!b) return;
    const fig = b.closest('.ph-img'), main = fig.querySelector('.main'), src = imgSrc(b.dataset.f);
    fig.querySelectorAll('.thumbs button').forEach(x => x.setAttribute('aria-pressed', x === b));
    // Swap only once the new photo is ready, so the frame never flashes empty.
    const next = new Image(); next.onload = () => { main.src = src; }; next.src = src;
  });

  $('#legend').innerHTML = '<span class="caps">Key · tap to show or hide</span>' + ORDER.map(k => `<button class="chip" type="button" aria-pressed="true" data-k="${k}" style="--c:${THEMES[k].color}"><i></i>${THEMES[k].name}</button>`).join('');
  const years = E[N-1].y - E[0].y;
  $('#stats').innerHTML = `<div><dt>${N}</dt><dd>moments</dd></div><div><dt>${places}</dt><dd>places on the map</dd></div><div><dt>${years}</dt><dd>years, ${E[0].y} to ${E[N-1].y}</dd></div>`;

  /* ---------- Year rail ---------- */
  const rail = $('#rail'), railMarks = $('#railMarks'), railTicks = $('#railTicks');
  const Y0 = E[0].y, Y1 = E[N-1].y;
  rail.setAttribute('aria-valuemin', Y0); rail.setAttribute('aria-valuemax', Y1);
  const yPct = y => (y - Y0) / (Y1 - Y0) * 100;
  railMarks.innerHTML = E.map(e => `<i style="top:${yPct(e.y)}%;--c:${THEMES[e.th].color}"></i>`).join('');
  railTicks.innerHTML = [Y0, 1935, 1955, 1975, 1995, Y1].map(y => `<span style="top:${yPct(y)}%">${y}</span>`).join('');
  const marks = [...railMarks.children];

  /* ---------- Scroll to story position ---------- */
  // u: 0 intro, 1..N stories (u = k + 1 is entry k), N + 1 the closing view. Fractions are in between.
  // vh is the scroll pacing unit. On phones the window grows and shrinks as the address bar slides away;
  // keeping vh fixed until the width changes (or the height changes a lot, like rotating) stops the story
  // from jumping ahead or back when that happens.
  let vh = innerHeight, vw = innerWidth, slideH = 600;
  const scrollFor = u => vh * (u <= 1 ? u * INTRO : u <= N ? INTRO + (u - 1) * STEP : INTRO + (N - 1) * STEP + (u - N) * END);
  function uFor(s){
    const a = s / vh;
    if (a <= INTRO) return a / INTRO;
    const b = (a - INTRO) / STEP;
    if (b <= N - 1) return 1 + b;
    return clamp(N + (a - INTRO - (N - 1) * STEP) / END, N, N + 1);
  }
  function measure(){
    if (innerWidth !== vw || Math.abs(innerHeight - vh) > 0.25 * vh) { vh = innerHeight; vw = innerWidth; }
    $('#track').style.height = (scrollFor(N + 1) + vh) + 'px';
    if (!panel.classList.contains('collapsed')) slideH = $('#panelBody').clientHeight || slideH;
    slides.forEach((s, k) => { s.style.top = (k * slideH) + 'px'; s.style.height = slideH + 'px'; });
  }
  function mapState(u){
    if (u >= N) { const endT = clamp(u - N); return {i:N - 1, tp:0, endT, final:endT >= 0.98}; }
    if (u <= 1) return {i:0, tp:0, endT:0, final:false, intro:u}; // intro: 0 wide over Northeast Ohio, 1 at the first dot
    const i = Math.floor(u - 1), t = u - 1 - i;
    return {i, tp:smooth(clamp((t - 0.15) / 0.6)), endT:0, final:false}; // travel mid-gap, rest while a story is read
  }

  /* ---------- Mercator helpers for camera math ---------- */
  const world = (lat, lng) => { const s = Math.sin(lat * Math.PI / 180); return {x:(lng + 180) / 360 * 256, y:(0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256}; };
  const unworld = (x, y) => ({lng:x / 256 * 360 - 180, lat:Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 256))) * 180 / Math.PI});
  function fitZoom(pts, w, h, pad){
    const ws = pts.map(p => world(p.lat, p.lng));
    const dx = Math.max(...ws.map(p => p.x)) - Math.min(...ws.map(p => p.x));
    const dy = Math.max(...ws.map(p => p.y)) - Math.min(...ws.map(p => p.y));
    return Math.log2(Math.min((w * pad) / Math.max(dx, 1e-9), (h * pad) / Math.max(dy, 1e-9)));
  }
  // Overview at the end: everything except the one far-away entry (Findlay) so the city stays readable.
  const core = E.filter(e => Math.abs(e.lng + 81.65) < 0.6);
  const coreCenter = {lat:(Math.min(...core.map(e=>e.lat)) + Math.max(...core.map(e=>e.lat))) / 2, lng:(Math.min(...core.map(e=>e.lng)) + Math.max(...core.map(e=>e.lng))) / 2};

  /* The part of the map not covered by the panel and rail: the camera frames each place in its middle. */
  const stage = $('#stage'), panel = $('#panel');
  function viewArea(){
    const W = stage.clientWidth, H = stage.clientHeight, pr = panel.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    // Phones: frame each place between the year card and the story sheet, so neither covers the marker.
    if (innerWidth < 960) return {W, H, x0:0, x1:W, y0:Math.max(70, $('.yearbadge').getBoundingClientRect().bottom - sr.top + 40), y1:pr.top - sr.top};
    const right = panel.classList.contains('collapsed') ? W - 110 : pr.left - sr.left - 110; // room for the year rail
    return {W, H, x0:200, x1:right, y0:0, y1:H};
  }

  /* ---------- Map ---------- */
  let engine = null, svg, gBeams, gSegs, gDots, pulse, head, label, gRipple;
  const beams = [];
  const segs = [], dots = [], dotOn = new Array(N).fill(false);
  let zoomOffset = 0, userMoved = false, cam = null, lastActive = -1, finalMode = false;
  const tip = $('#tip');

  function buildOverlay(){
    svg = engine.svg;
    gBeams = svgEl('g', {}); gSegs = svgEl('g', {}); gDots = svgEl('g', {});
    svg.append(gBeams, gSegs, gDots);
    svg.classList.toggle('is3d', !!engine.beams);
    if (engine.beams) {
      gRipple = svgEl('ellipse', {class:'gripple', cx:0, cy:0, rx:16, ry:6}); gBeams.appendChild(gRipple);
      PL.forEach(() => {
        const g = svgEl('g', {class:'beam'}); g.style.display = 'none';
        // A beam is a solid stroke where it can be seen and a faint dotted one where buildings stand in front of it.
        g.append(svgEl('ellipse', {class:'foot', rx:5, ry:2}), svgEl('path', {class:'hid'}), svgEl('path', {class:'vis'}));
        gBeams.appendChild(g); beams.push(g);
      });
    }
    for (let j = 0; j < N; j++) {
      const c = THEMES[E[j].th].color;
      const p = svgEl('path', {class:'seg', stroke:c}); p.style.display = 'none'; gSegs.appendChild(p); segs.push(p);
      const g = svgEl('g', {class:'dot off', 'data-i':j}); g.style.setProperty('--dl', (-((j * 0.61) % 1.9)).toFixed(2) + 's');
      const r = E[j].th === 'org' ? 4.8 : 5.8, hop = svgEl('g', {class:'hopper'});
      hop.appendChild(svgEl('circle', {r, fill:c}));
      g.append(svgEl('ellipse', {class:'shadow', cx:0, cy:r + 1.5, rx:r * 0.8, ry:r * 0.3}), hop);
      gDots.appendChild(g); dots.push(g);
    }
    head = svgEl('circle', {class:'head', r:4.5}); head.style.display = 'none';
    pulse = svgEl('g', {class:'pulse'});
    const bigHop = svgEl('g', {class:'hopper'}); bigHop.appendChild(svgEl('circle', {class:'core', r:8}));
    pulse.append(svgEl('ellipse', {class:'ripple', cx:0, cy:9, rx:8, ry:3}), svgEl('ellipse', {class:'shadow', cx:0, cy:9.5, rx:7, ry:2.6}), bigHop);
    svg.append(head, pulse);
    label = document.createElement('div'); label.className = 'pin-label'; stage.appendChild(label);

    gDots.addEventListener('pointerover', ev => {
      const g = ev.target.closest('.dot'); if (!g) return;
      const e = E[+g.dataset.i], th = THEMES[e.th], p = P[+g.dataset.i]; if (!p) return;
      tip.innerHTML = `<span class="caps" style="--c:${th.color}"><i></i>${esc(e.d)} · ${esc(th.name)}</span><b>${esc(e.t)}</b>`;
      tip.style.left = p.x + 'px'; tip.style.top = p.y + 'px'; tip.hidden = false;
    });
    gDots.addEventListener('pointerout', () => { tip.hidden = true; });
    gDots.addEventListener('click', ev => { const g = ev.target.closest('.dot'); if (g) { setCollapsed(false); goTo(+g.dataset.i + 1, true); } });
  }

  let P = [], PG = [], PT = [];
  const TIGHT = 0.5; // 3D: stories at one building cluster tightly at the top of its beam
  function projectAll(){
    if (engine.beams) {
      PT = PL.map(p => engine.project(p.lat, p.lng)); PG = PL.map(p => engine.ground(p.lat, p.lng));
      P = E.map(e => { const p = PT[e.pk]; return p ? {x:p.x + e.ox * TIGHT, y:p.y + e.oy * TIGHT} : null; });
    } else P = E.map(e => { const p = engine.project(e.lat, e.lng); return {x:p.x + e.ox, y:p.y + e.oy}; });
  }
  // 3D: the dotted path flies through the sky from one beam top to the next.
  function arc3D(j, t, steps){
    const a = E[j-1], b = E[j], pts = engine.arc(a, b, t, steps), n = pts.length - 1;
    let d = '', pen = false, end = null;
    pts.forEach((p, k) => {
      if (!p) { pen = false; return; }
      const f = n ? k / n * t : 0, x = p.x + lerp(a.ox, b.ox, f) * TIGHT, y = p.y + lerp(a.oy, b.oy, f) * TIGHT;
      d += (pen ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); pen = true; end = {x, y};
    });
    return {d, end};
  }

  // A gentle arc from a to b; returns path data for the first `t` of it.
  function arc(a, b, j, t){
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    const bend = Math.min(len * 0.22, 140) * (j % 2 ? 1 : -1);
    const c = len > 1 ? {x:(a.x + b.x) / 2 - dy / len * bend, y:(a.y + b.y) / 2 + dx / len * bend} : a;
    if (t >= 1) return {d:`M${a.x.toFixed(1)} ${a.y.toFixed(1)}Q${c.x.toFixed(1)} ${c.y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`, end:b};
    const q1 = {x:lerp(a.x, c.x, t), y:lerp(a.y, c.y, t)}, q2 = {x:lerp(c.x, b.x, t), y:lerp(c.y, b.y, t)};
    const e = {x:lerp(q1.x, q2.x, t), y:lerp(q1.y, q2.y, t)};
    return {d:`M${a.x.toFixed(1)} ${a.y.toFixed(1)}Q${q1.x.toFixed(1)} ${q1.y.toFixed(1)} ${e.x.toFixed(1)} ${e.y.toFixed(1)}`, end:e};
  }

  let S = {i:0, tp:0, endT:0, final:false};
  function render(){
    if (!engine) return;
    projectAll();
    const {i, tp, final} = S;
    const revealed = final ? N - 1 : i + (tp >= 0.999 ? 1 : 0);
    const active = Math.min(revealed, N - 1);
    const traveling = !final && tp > 0.001 && tp < 0.999 && i < N - 1;

    const top = engine.beams ? new Array(PL.length).fill(-1) : null;
    for (let j = 0; j < N; j++) {
      const vis = j <= revealed && shown[E[j].th];
      if (vis && top) top[E[j].pk] = j;
      if (vis !== dotOn[j]) { dotOn[j] = vis; dots[j].setAttribute('class', vis ? 'dot on' : 'dot off'); }
      if (vis && !P[j]) dots[j].style.display = 'none';
      else if (vis) {
        dots[j].style.display = '';
        dots[j].setAttribute('transform', `translate(${P[j].x.toFixed(1)} ${P[j].y.toFixed(1)})`);
        dots[j].classList.toggle('old', j < active - 6);
        // The place being read about is drawn by the bigger hopping marker; hide its small dot so they never double up.
        dots[j].style.visibility = (!final && j === active) ? 'hidden' : '';
      }
      const sp = segs[j]; // segment j runs from entry j-1 to entry j
      let st = 0;
      if (j >= 1 && shown[E[j].th]) { if (j <= revealed) st = 1; else if (traveling && j === i + 1) st = tp; }
      if (!st) { if (sp.style.display !== 'none') sp.style.display = 'none'; continue; }
      const a = engine.beams ? arc3D(j, st, final || revealed - j > 6 ? 10 : 28) : arc(P[j-1], P[j], j, st);
      if (!a.d) { sp.style.display = 'none'; continue; }
      sp.setAttribute('d', a.d);
      sp.style.display = '';
      const age = revealed - j;
      sp.classList.toggle('live', (st < 1 || age === 0) && !final);
      sp.style.opacity = final ? 0.16 : (st < 1 ? 1 : Math.max(0.1, 0.8 * Math.pow(0.8, age)));
      if (st < 1 && a.end) { head.setAttribute('cx', a.end.x); head.setAttribute('cy', a.end.y); }
    }
    if (top) {
      beams.forEach((g, k) => {
        const j = top[k], now = !final && k === E[active].pk;
        const pts = j < 0 ? null : engine.beam(PL[k].lat, PL[k].lng, now);
        if (!pts) { if (g.style.display !== 'none') g.style.display = 'none'; return; }
        g.style.display = '';
        g.style.setProperty('--c', THEMES[E[j].th].color);
        g.classList.toggle('now', now);
        const gr = pts[0];
        pts[pts.length - 1].y += 6; // stop just under the marker
        g.firstChild.setAttribute('transform', `translate(${gr.x.toFixed(1)} ${gr.y.toFixed(1)})`);
        g.firstChild.classList.toggle('hidden', !!gr.hidden);
        const [hid, vis] = beamPaths(pts);
        g.children[1].setAttribute('d', hid); g.children[2].setAttribute('d', vis);
      });
      const g0 = PG[E[active].pk];
      gRipple.style.display = g0 && !final ? '' : 'none';
      if (g0) { gRipple.setAttribute('transform', `translate(${g0.x.toFixed(1)} ${g0.y.toFixed(1)})`); gRipple.style.setProperty('--c', THEMES[E[active].th].color); }
    }
    head.style.display = traveling ? '' : 'none';
    if (traveling) { head.style.setProperty('--c', THEMES[E[i+1].th].color); head.setAttribute('fill', THEMES[E[i+1].th].color); }

    // The pulse sits on the place being read about.
    pulse.style.setProperty('--c', THEMES[E[active].th].color);
    const pa = P[active] || {x:-999, y:-999};
    pulse.setAttribute('transform', `translate(${pa.x.toFixed(1)} ${pa.y.toFixed(1)})`);
    pulse.style.display = final || !P[active] ? 'none' : '';
    pulse.style.opacity = traveling ? (1 - tp) : 1;
    label.classList.toggle('hide', final || traveling);
    label.style.left = pa.x + 'px'; label.style.top = pa.y + 'px';
    if (active !== lastActive) label.textContent = `${E[active].y} · ${E[active].t.length > 38 ? E[active].t.slice(0, 36) + '…' : E[active].t}`;
    svg.classList.toggle('final', final);
    updateChrome(active, i, tp, final);
  }

  /* ---------- Year badge, rail, panel header ---------- */
  const ybNow = $('#ybNow');
  const ybYear = $('#ybYear'), ybEyebrow = $('#ybEyebrow'), ybTheme = $('#ybTheme'), railFill = $('#railFill'), railThumb = $('#railThumb');
  function updateChrome(active, i, tp, final){
    const y = final ? Y1 : (i < N - 1 ? lerp(E[i].y, E[i+1].y, tp) : E[N-1].y);
    railFill.style.height = yPct(y) + '%';
    railThumb.style.top = yPct(y) + '%';
    // The map shows the city as it is now; a quiet reminder that each place looked different then.
    const intro = S.intro != null && S.intro < 0.98;
    ybNow.hidden = final || intro;
    if (active === lastActive && final === finalMode) return;
    ybNow.textContent = `Today's view. This place has changed since ${E[active].y}.`;
    lastActive = active; finalMode = final;
    const e = E[active], th = THEMES[e.th];
    const year = final ? `${Y0}–${Y1}` : String(e.y);
    if (ybYear.textContent !== year) { ybYear.textContent = year; ybYear.classList.remove('bump'); void ybYear.offsetWidth; if (!reduced) ybYear.classList.add('bump'); }
    ybEyebrow.textContent = final ? `All ${N} moments` : `Moment ${active + 1} of ${N}`;
    ybTheme.style.setProperty('--c', final ? 'var(--green)' : th.color);
    ybTheme.lastChild.textContent = final ? `${places} places across Greater Cleveland` : th.name;
    $('#railThumbYear').textContent = final ? Y1 : e.y;
    rail.setAttribute('aria-valuenow', final ? Y1 : e.y);
    rail.setAttribute('aria-valuetext', final ? `${Y1}, the end of the story` : `${e.y}: ${e.t}`);
    marks.forEach((m, k) => m.classList.toggle('past', k <= active));
    $('#phEyebrow').textContent = final ? 'Across history' : `Moment ${active + 1} of ${N} · ${e.d}`;
    $('#phTitle').textContent = final ? 'Be part of the change' : e.t;
  }

  /* ---------- Story panel: glide the strip, fade neighbors ---------- */
  let lastSlide = -1;
  function renderPanel(u){
    $('#strip').style.transform = `translate3d(0,${(-u * slideH).toFixed(1)}px,0)`;
    const k0 = Math.floor(u);
    for (let k = Math.max(0, k0 - 2); k <= Math.min(slides.length - 1, k0 + 3); k++) {
      const d = Math.abs(k - u);
      slides[k].style.opacity = d >= 1 ? 0 : (1 - smooth(clamp((d - 0.08) / 0.6))).toFixed(3);
    }
    const cur = Math.round(u);
    if (cur !== lastSlide) {
      slides.forEach((s, k) => { const on = k === cur; s.inert = !on; s.setAttribute('aria-hidden', String(!on)); if (Math.abs(k - cur) > 3) s.style.opacity = 0; });
      loadImages(cur, true);
      for (let k = cur + 1; k <= cur + 4; k++) loadImages(k);
      loadImages(cur - 1);
      lastSlide = cur;
      updateNav(cur);
    }
  }

  /* ---------- Camera ---------- */
  function cameraTarget(){
    const near = storyTarget();
    const it = S.intro == null ? 1 : S.intro;
    if (it >= 1) return near;
    // The opening: a wide satellite view of Northeast Ohio that swoops down to the first dot as you scroll.
    const A = viewArea(), w = A.x1 - A.x0, h = A.y1 - A.y0;
    const wide = offsetCenter(coreCenter.lat, coreCenter.lng, fitZoom(core, w, h, 0.95) - 0.35 + zoomOffset, A);
    // Glide the first dot's on-screen position from where it sits in the wide view to its framed spot,
    // so it stays in sight the whole way down instead of drifting off while the zoom changes.
    const k = smooth(it), z = lerp(wide.zoom, near.zoom, k);
    const pw = world(E[0].lat, E[0].lng), cw = world(wide.lat, wide.lng), cn = world(near.lat, near.lng);
    const sw = Math.pow(2, wide.zoom), sn = Math.pow(2, near.zoom), s = Math.pow(2, z);
    const ox = lerp((pw.x - cw.x) * sw, (pw.x - cn.x) * sn, k), oy = lerp((pw.y - cw.y) * sw, (pw.y - cn.y) * sn, k);
    const c = unworld(pw.x - ox / s, pw.y - oy / s);
    return {lat:c.lat, lng:c.lng, zoom:z};
  }
  // Shift the camera so a place sits in the middle of the uncovered part of the map.
  function offsetCenter(lat, lng, zoom, A){
    const fx = (A.x0 + A.x1) / 2, fy = (A.y0 + A.y1) / 2, sc = Math.pow(2, zoom);
    const wp = world(lat, lng), c = unworld(wp.x + (A.W / 2 - fx) / sc, wp.y + (A.H / 2 - fy) / sc);
    return {lat:c.lat, lng:c.lng, zoom};
  }
  function storyTarget(){
    const A = viewArea();
    const w = A.x1 - A.x0, h = A.y1 - A.y0;
    // Closer at the start, when there are only a few dots, easing back a little as the map fills.
    const zClose = engine.maxZoomStory + zoomOffset - 1.1 * smooth(clamp(S.i / 70));
    let t;
    if (S.endT > 0) {
      const zAll = Math.min(fitZoom(core, w, h, 0.85), 12) + zoomOffset, a = E[N-1], k = smooth(S.endT);
      t = {lat:lerp(a.lat, coreCenter.lat, k), lng:lerp(a.lng, coreCenter.lng, k), zoom:lerp(zClose, zAll, k)};
    } else {
      const a = E[S.i], b = E[Math.min(S.i + 1, N - 1)], k = S.tp;
      const zTravel = Math.min(zClose, fitZoom([a, b], w, h, 0.6) + zoomOffset);
      t = {lat:lerp(a.lat, b.lat, k), lng:lerp(a.lng, b.lng, k), zoom:zClose + (zTravel - zClose) * Math.sin(Math.PI * k)};
    }
    return offsetCenter(t.lat, t.lng, t.zoom, A);
  }

  /* ---------- 3D flight ----------
     The camera flies low between places, facing the way it travels, and climbs for longer trips so the
     city slides by underneath. Approximate (citywide or countywide) points are framed from higher up. */
  const D2R = Math.PI / 180;
  const distM = (a, b) => Math.hypot((b.lng - a.lng) * 111320 * Math.cos(a.lat * D2R), (b.lat - a.lat) * 110540);
  const bearing = (a, b) => Math.atan2((b.lng - a.lng) * Math.cos(a.lat * D2R), b.lat - a.lat) / D2R;
  const angLerp = (a, b, t) => a + ((((b - a) % 360) + 540) % 360 - 180) * t;
  // Heading per story. Travel turns the camera toward where it is going. When the next story is at the same
  // building, the camera swings 20 to 45 degrees around it instead, so a run of downtown stories circles
  // the block and shows it from a new side each time. Tilt varies a little so the angle above it changes too.
  const HEAD = [], TILT = [];
  { let h = 12, run = 0; E.forEach((e, k) => {
      const d = k ? distM(E[k-1], e) : 0;
      if (k && d > 450) { h += clamp((((bearing(E[k-1], e) - h) % 360) + 540) % 360 - 180, -50, 50); run = 0; }
      else if (k && d < 120) { h += 20 + 25 * ((k * 0.618034) % 1); run++; }
      else run = 0;
      HEAD.push(h); TILT.push(run ? [0, 9, 4, 13, 2][run % 5] : 0);
  }); }
  const zNear = e => (engine.photoreal ? (e.ap ? 15.3 : 17.3) : (e.ap ? 14.4 : 15.9)) + zoomOffset;
  function flightTarget(){
    const A = viewArea(), w = A.x1 - A.x0, h = A.y1 - A.y0;
    let t;
    if (S.intro != null && S.intro < 1) {
      // Start high over the region looking north toward Lake Erie, then glide down onto the first place.
      const k = smooth(S.intro), kp = 1 - Math.pow(1 - k, 2.2), e = E[0], from = {lat:41.33, lng:-81.62};
      t = {lat:lerp(from.lat, e.lat, kp), lng:lerp(from.lng, e.lng, kp), zoom:lerp(9.4 + zoomOffset, zNear(e), k), heading:angLerp(-20, HEAD[0], k)};
    } else if (S.endT > 0) {
      const k = smooth(S.endT), e = E[N-1], zAll = fitZoom(core, w, h, 0.8) - 0.15 + zoomOffset;
      t = {lat:lerp(e.lat, coreCenter.lat - 0.02, k), lng:lerp(e.lng, coreCenter.lng, k), zoom:lerp(zNear(e), zAll, k), heading:angLerp(HEAD[N-1], 8, k)};
    } else {
      const a = E[S.i], b = E[Math.min(S.i + 1, N - 1)], k = S.tp, d = distM(a, b);
      const climb = clamp(0.85 * Math.log2(Math.max(d, 1) / 250), 0, 4.2);
      t = {lat:lerp(a.lat, b.lat, k), lng:lerp(a.lng, b.lng, k), zoom:lerp(zNear(a), zNear(b), k) - climb * Math.sin(Math.PI * k), heading:angLerp(HEAD[S.i], HEAD[Math.min(S.i + 1, N - 1)], smooth(k)), tilt:lerp(TILT[S.i], TILT[Math.min(S.i + 1, N - 1)], smooth(k))};
    }
    t.focus = {x:(A.x0 + A.x1) / 2, y:(A.y0 + A.y1) / 2};
    return t;
  }
  let lastWatch = '';
  function watchPlaces(){
    const key = S.final ? 'f' : S.i;
    if (key === lastWatch || !engine.watch) return;
    lastWatch = key;
    const a = PL[E[S.i].pk], b = PL[E[Math.min(S.i + 1, N - 1)].pk];
    const seen = [...new Set(E.slice(0, S.final ? N : S.i + 1).map(e => e.pk))].map(k => PL[k]);
    engine.watch([a, b, a, b, a, b, ...seen]);
  }

  /* ---------- Frame loop ---------- */
  let u = 0, lastT = performance.now(), lastKey = '';
  function frame(now){
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    const goal = uFor(scrollY);
    // Glide toward the scroll position instead of jumping with each wheel notch.
    // A big jump (the rail, "Skip to the end", a dot click) skips ahead instead of racing through every stop.
    if (Math.abs(goal - u) > 4) u = goal - Math.sign(goal - u) * 2;
    u = reduced ? goal : lerp(u, goal, 1 - Math.exp(-dt * 5.5));
    if (Math.abs(goal - u) < 0.0005) u = goal;
    renderPanel(u);
    if (engine) {
      S = mapState(u);
      const free = S.final && userMoved;
      engine.setInteractive(S.final);
      // Satellite while wide; fades to the clean map as the camera nears the first dot.
      engine.setImagery(1 - smooth(clamp(((S.intro == null ? 1 : S.intro) - 0.35) / 0.5)));
      let moved = false;
      const fly = engine.kind === '3d';
      if (fly) watchPlaces();
      if (!free) {
        const tg = fly ? flightTarget() : cameraTarget();
        if (!cam) { cam = {...tg}; engine.setCamera(cam.lat, cam.lng, cam.zoom, tg); moved = true; }
        const k = reduced ? 1 : 1 - Math.exp(-dt * (fly ? 3.2 : 4.5));
        const nc = {lat:lerp(cam.lat, tg.lat, k), lng:lerp(cam.lng, tg.lng, k), zoom:lerp(cam.zoom, tg.zoom, k)};
        if (fly) { nc.heading = angLerp(cam.heading, tg.heading, k); nc.tilt = lerp(cam.tilt || 0, tg.tilt || 0, k); nc.focus = tg.focus; }
        if (Math.abs(nc.lat - cam.lat) > 1e-7 || Math.abs(nc.lng - cam.lng) > 1e-7 || Math.abs(nc.zoom - cam.zoom) > 1e-4 || (fly && Math.abs(nc.heading - cam.heading) > 1e-3)) {
          cam = nc; engine.setCamera(cam.lat, cam.lng, cam.zoom, nc); moved = true;
        }
      }
      if (fly) moved = true; // tiles and ground heights keep refining, so redraw the overlay every frame
      const key = `${S.i}|${S.tp.toFixed(4)}|${S.final}|${S.endT > 0}`;
      // Google redraws through its overlay (engine.onChange) after the camera moves; render here otherwise.
      if ((key !== lastKey || moved) && !(moved && engine.kind === 'google')) render();
      lastKey = key;
      if (!S.final) userMoved = false;
    }
    requestAnimationFrame(frame);
  }

  /* ---------- Navigation ---------- */
  let navTarget = null, navT = 0;
  // Split a beam into the stretches buildings hide (dotted) and the ones in clear view (solid).
  // Where a stretch changes over, the change happens halfway between the two checked points.
  function beamPaths(pts){
    let hid = '', vis = '';
    const f = p => p.x.toFixed(1) + ' ' + p.y.toFixed(1);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (a.hidden === b.hidden) { const s = 'M' + f(a) + 'L' + f(b); if (a.hidden) hid += s; else vis += s; continue; }
      const m = {x:(a.x + b.x) / 2, y:(a.y + b.y) / 2};
      const s1 = 'M' + f(a) + 'L' + f(m), s2 = 'M' + f(m) + 'L' + f(b);
      if (a.hidden) { hid += s1; vis += s2; } else { vis += s1; hid += s2; }
    }
    return [hid, vis];
  }
  function goTo(slide, smoothScroll){
    navTarget = clamp(slide, 0, N + 1); navT = performance.now();
    scrollTo({top:scrollFor(navTarget), behavior: smoothScroll && !reduced ? 'smooth' : 'instant'});
  }
  // Next and Back glide one story at a time. Quick repeat taps keep counting from where the last tap was
  // headed, rather than from wherever the glide has reached.
  function step(d){
    const here = navTarget != null && performance.now() - navT < 1200 ? navTarget : Math.round(uFor(scrollY));
    goTo(here + d, true);
  }
  $('#nextBtn').addEventListener('click', () => step(1));
  $('#prevBtn').addEventListener('click', () => step(-1));
  addEventListener('keydown', ev => {
    if (ev.target.closest && ev.target.closest('input,textarea,select,.rail')) return;
    if (ev.key === 'ArrowRight') { ev.preventDefault(); step(1); }
    else if (ev.key === 'ArrowLeft') { ev.preventDefault(); step(-1); }
  });
  const skipBtn = $('#skipEnd'), nextLabel = $('#nextLabel'), pnavCount = $('#pnavCount'), prevBtn = $('#prevBtn'), nextBtn = $('#nextBtn');
  function updateNav(cur){
    nextLabel.textContent = cur === 0 ? 'Begin' : cur >= N ? 'See the whole map' : 'Next story';
    nextBtn.hidden = cur >= N + 1;
    skipBtn.hidden = cur >= N + 1; // already at the end
    prevBtn.disabled = cur === 0;
    pnavCount.textContent = cur === 0 ? `${N} moments` : cur > N ? `${Y0} to ${Y1}` : `${cur} of ${N}`;
  }
  function railYear(ev){
    const r = rail.querySelector('.rail-track').getBoundingClientRect();
    const y = Math.round(lerp(Y0, Y1, clamp((ev.clientY - r.top) / r.height)));
    let idx = E.findIndex(e => e.y >= y); if (idx < 0) idx = N - 1;
    goTo(idx + 1, false);
  }
  rail.addEventListener('pointerdown', ev => { rail.setPointerCapture(ev.pointerId); rail.classList.add('drag'); railYear(ev); });
  rail.addEventListener('pointermove', ev => { if (rail.classList.contains('drag')) railYear(ev); });
  rail.addEventListener('pointerup', () => rail.classList.remove('drag'));
  rail.addEventListener('pointercancel', () => rail.classList.remove('drag'));
  rail.addEventListener('keydown', ev => {
    const a = lastActive < 0 ? 0 : lastActive, y = E[a].y;
    const byYear = d => { const t = y + d; const k = d > 0 ? E.findIndex(e => e.y >= t) : E.map(e => e.y <= t).lastIndexOf(true); return k < 0 ? (d > 0 ? N - 1 : 0) : k; };
    const map = {ArrowDown:a + 1, ArrowRight:a + 1, ArrowUp:a - 1, ArrowLeft:a - 1, PageDown:byYear(10), PageUp:byYear(-10), Home:0, End:N - 1};
    if (ev.key in map) { ev.preventDefault(); goTo(map[ev.key] + 1, false); }
  });

  $('#legend').addEventListener('click', ev => {
    const b = ev.target.closest('.chip'); if (!b) return;
    const k = b.dataset.k, on = b.getAttribute('aria-pressed') !== 'true';
    if (!on && ORDER.filter(x => shown[x]).length === 1) return; // keep at least one area showing
    shown[k] = on; b.setAttribute('aria-pressed', on);
    render();
  });
  $('#zIn').addEventListener('click', () => { zoomOffset = Math.min(zoomOffset + 1, 4); nudgeFree(1); });
  $('#zOut').addEventListener('click', () => { zoomOffset = Math.max(zoomOffset - 1, -5); nudgeFree(-1); });
  function nudgeFree(d){ if (S.final && userMoved) { const c = engine.getCamera(); engine.setCamera(c.lat, c.lng, c.zoom + d); } }
  $('#exploreBtn').addEventListener('click', () => { userMoved = false; zoomOffset = 0; setCollapsed(true); });
  $('#againBtn').addEventListener('click', () => goTo(0, true));
  $('#skipEnd').addEventListener('click', () => goTo(N + 1, false));
  $('#homeLink').addEventListener('click', ev => { ev.preventDefault(); goTo(0, true); });

  // Collapse and expand the story panel. The story keeps playing on the map either way.
  const toggle = $('#panelToggle');
  function setCollapsed(on){
    panel.classList.toggle('collapsed', on);
    stage.classList.toggle('wide', on);
    toggle.setAttribute('aria-expanded', String(!on));
    $('#toggleLabel').textContent = on ? 'Show the story panel' : 'Hide the story panel';
  }
  toggle.addEventListener('click', () => setCollapsed(!panel.classList.contains('collapsed')));
  // When collapsed, the whole title bar opens the panel again, not just the arrow.
  $('.ph').addEventListener('click', ev => { if (panel.classList.contains('collapsed') && !ev.target.closest('#panelToggle')) setCollapsed(false); });

  addEventListener('resize', () => {
    const u0 = uFor(scrollY), v0 = vh;
    measure(); lastKey = '';
    if (vh !== v0) scrollTo({top:scrollFor(u0), behavior:'instant'}); // stay on the same story after rotating
  });

  /* ---------- Start ---------- */
  measure();
  requestAnimationFrame(frame);
  // The 3D flight runs on browsers with WebGL, unless the visitor prefers reduced motion or adds ?2d to the address.
  const gl = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; } })();
  const use3D = gl && !reduced && !/[?&]2d\b/.test(location.search) && CFG.mode3d !== false;
  const start = {lat:coreCenter.lat, lng:coreCenter.lng, zoom:10};
  const make2D = () => window.createMapEngine($('#map'), CFG, start);
  const make = use3D
    ? import(new URL('js/engine3d.js', location.href).href).then(m => m.create3D($('#map'), CFG, start)).catch(err => { console.warn('3D map unavailable, using the flat map', err); return make2D(); })
    : make2D();
  make.then(eng => {
    engine = eng;
    buildOverlay();
    if (engine.kind !== '3d') engine.onChange(render);
    engine.onUserMove(() => { if (S.final) userMoved = true; });
    const chip = $('#loadchip'); chip.classList.add('done'); setTimeout(() => { chip.hidden = true; }, 600);
    render();
  }).catch(err => {
    console.error(err);
    $('#loadchip .caps').textContent = 'The map could not load';
  });
})();
