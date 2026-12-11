/* Across History: scroll the stories on the right; the map on the left follows with a dotted path from
   each place to the next. Every entry becomes a dot in its Impact Agenda color, and by the end the whole
   map is full. Engine-agnostic: see js/engine.js. */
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

  /* Areas of impact: the 17 fields of interest grouped under the foundation's Impact Agenda colors. */
  const THEMES = {
    region:{name:'Grow Our Region', color:'#1A8DA9', desc:'Arts and culture, environment, science and civic life',
      cta:'Help Greater Cleveland keep growing for everyone.'},
    neigh:{name:'Vibrant Neighborhoods', color:'#C0629A', desc:'Housing, community development, safety and recreation',
      cta:'Help neighborhoods like this one thrive.'},
    pros:{name:'Connect People to Prosperity', color:'#EE7331', desc:'Education, opportunity and civil rights',
      cta:'Open doors to opportunity for more of your neighbors.'},
    well:{name:'Well-being', color:'#CB1E4B', desc:'Health and human services',
      cta:'Help more neighbors stay healthy and cared for.'},
    org:{name:'Philanthropy and the Foundation', color:'#086C43', desc:'The gifts, leaders and milestones that built the foundation',
      cta:'Giving was invented here. Your gift writes the next chapter.'}
  };
  const ORDER = ['region','neigh','pros','well','org'];
  const shown = Object.fromEntries(ORDER.map(k => [k, true]));
  const LINKS = {join:'https://tcfgivingplatform.org/register/contact', give:'https://tcfgivingplatform.org/donate/details'};

  /* Entries that share one address bloom outward in a sunflower pattern so every one stays visible. */
  const groups = {};
  E.forEach(e => { const k = e.lat + ',' + e.lng; e.k = (groups[k] = (groups[k] || 0) + 1) - 1; });
  E.forEach(e => { const r = e.k ? 7.2 * Math.sqrt(e.k) : 0, a = e.k * 2.39996; e.ox = r * Math.cos(a); e.oy = r * Math.sin(a); });
  const places = Object.keys(groups).length;

  /* ---------- Story cards ---------- */
  const list = $('#stories');
  list.innerHTML = E.map((e, i) => {
    const th = THEMES[e.th];
    const where = e.ab && /^Inferred|^Researched: foundation office/.test(e.ab) ? "The foundation's office at the time" : '';
    return `<li class="story" id="s-${i+1}" data-i="${i}" style="--c:${th.color}">
      <article class="story-card" aria-labelledby="t-${i}">
        <div class="meta"><span class="theme"><i></i>${esc(th.name)}</span><span class="when">${esc(e.d)}</span></div>
        <h2 class="t-h3" id="t-${i}">${esc(e.t)}</h2>
        <p>${esc(e.b)}</p>
        <div class="where"><svg class="ic" aria-hidden="true"><use href="#i-pin"/></svg><span><b>${esc(e.a)}</b>${e.ap ? '<span class="tag">Approximate</span>' : ''}${where ? `<small>${where}</small>` : ''}</span></div>
        <div class="cta">
          <p>${esc(th.cta)} To make this kind of impact, join the community and give today.</p>
          <div class="btn-row"><a class="btn btn-sm btn-primary" href="${LINKS.join}">Join the community</a><a class="btn btn-sm btn-secondary" href="${LINKS.give}">Give</a></div>
        </div>
        ${e.u ? `<a class="btn-text more" href="${esc(e.u)}" target="_blank" rel="noopener">Read the full story <svg class="ic" aria-hidden="true"><use href="#i-open"/></svg></a>` : ''}
      </article></li>`;
  }).join('');
  const cards = [...list.children];

  $('#introLegend').innerHTML = ORDER.map(k => `<li style="--c:${THEMES[k].color}"><i></i><span>${THEMES[k].name}<small>${THEMES[k].desc}</small></span></li>`).join('');
  $('#legend').innerHTML = ORDER.map(k => `<button class="chip" type="button" aria-pressed="true" data-k="${k}" style="--c:${THEMES[k].color}"><i></i>${THEMES[k].name}</button>`).join('');
  const years = E[N-1].y - E[0].y;
  $('#stats').innerHTML = `<div><dt>${N}</dt><dd>moments</dd></div><div><dt>${places}</dt><dd>places on the map</dd></div><div><dt>${years}</dt><dd>years, ${E[0].y} to ${E[N-1].y}</dd></div>`;

  /* ---------- Year rail ---------- */
  const rail = $('#rail'), railMarks = $('#railMarks'), railTicks = $('#railTicks');
  const Y0 = E[0].y, Y1 = E[N-1].y;
  rail.setAttribute('aria-valuemin', Y0); rail.setAttribute('aria-valuemax', Y1);
  const yPct = y => (y - Y0) / (Y1 - Y0) * 100;
  railMarks.innerHTML = E.map(e => `<i style="top:${yPct(e.y)}%;--c:${THEMES[e.th].color}"></i>`).join('');
  railTicks.innerHTML = [Y0, 1930, 1950, 1970, 1990, Y1].map(y => `<span style="top:${yPct(y)}%">${y}</span>`).join('');
  const marks = [...railMarks.children];

  /* ---------- Scroll measurement ---------- */
  let centers = [], endTop = 0, anchor = 0.5;
  // The reading line: mid-screen on desktop (card centers); on phones, just below the pinned map (card tops).
  function measure(){
    const mc = document.querySelector('.map-col');
    const phone = innerWidth < 960;
    anchor = phone ? (mc.getBoundingClientRect().bottom + 8) / innerHeight : 0.5;
    centers = cards.map(c => { const r = c.getBoundingClientRect(); return r.top + scrollY + (phone ? 0 : r.height / 2); });
    endTop = $('#end').getBoundingClientRect().top + scrollY;
  }
  // Where the story stands: fractional index f (3.4 = 40% of the way from entry 4 to entry 5) and end progress.
  function storyState(){
    const mid = scrollY + innerHeight * anchor;
    let i = 0, t = 0;
    if (mid >= centers[N-1]) { i = N - 1; }
    else if (mid > centers[0]) {
      let lo = 0, hi = N - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (centers[m] <= mid) lo = m; else hi = m; }
      i = lo; t = (mid - centers[i]) / (centers[i+1] - centers[i]);
    }
    const tp = smooth(clamp((t - 0.18) / 0.6)); // travel in the middle of the gap, rest while a card is centered
    const endT = clamp((mid - centers[N-1]) / Math.max(1, endTop + innerHeight * 0.35 - centers[N-1]));
    return {i, tp, endT, final: endT >= 1};
  }

  /* ---------- Mercator helpers for camera math ---------- */
  const world = (lat, lng) => { const s = Math.sin(lat * Math.PI / 180); return {x:(lng + 180) / 360 * 256, y:(0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256}; };
  function fitZoom(pts, w, h, pad){
    const ws = pts.map(p => world(p.lat, p.lng));
    const dx = Math.max(...ws.map(p => p.x)) - Math.min(...ws.map(p => p.x));
    const dy = Math.max(...ws.map(p => p.y)) - Math.min(...ws.map(p => p.y));
    return Math.log2(Math.min((w * pad) / Math.max(dx, 1e-9), (h * pad) / Math.max(dy, 1e-9)));
  }
  // Overview at the end: everything except the one far-away entry (Findlay) so the city stays readable.
  const core = E.filter(e => Math.abs(e.lng + 81.65) < 0.6);
  const coreCenter = {lat:(Math.min(...core.map(e=>e.lat)) + Math.max(...core.map(e=>e.lat))) / 2, lng:(Math.min(...core.map(e=>e.lng)) + Math.max(...core.map(e=>e.lng))) / 2};

  /* ---------- Map ---------- */
  let engine = null, svg, gSegs, gDots, pulse, head, label;
  const segs = [], dots = [], dotOn = new Array(N).fill(false);
  let zoomOffset = 0, userMoved = false, cam = null, lastKey = '', lastActive = -1, finalMode = false;
  const tip = $('#tip');

  function buildOverlay(){
    svg = engine.svg;
    gSegs = svgEl('g', {}); gDots = svgEl('g', {});
    svg.append(gSegs, gDots);
    for (let j = 0; j < N; j++) {
      const c = THEMES[E[j].th].color;
      const p = svgEl('path', {class:'seg', stroke:c}); p.style.display = 'none'; gSegs.appendChild(p); segs.push(p);
      const g = svgEl('g', {class:'dot off', 'data-i':j}); g.style.setProperty('--dl', ((j * 0.37) % 3.2).toFixed(2) + 's');
      g.appendChild(svgEl('circle', {r: E[j].th === 'org' ? 4.6 : 5.6, fill:c}));
      gDots.appendChild(g); dots.push(g);
    }
    head = svgEl('circle', {class:'head', r:4.5}); head.style.display = 'none';
    pulse = svgEl('g', {class:'pulse'});
    pulse.append(svgEl('circle', {class:'ring', r:7}), svgEl('circle', {class:'ring', r:7}), svgEl('circle', {class:'ring', r:7}),
                 svgEl('circle', {class:'flash', r:7}), svgEl('circle', {class:'core', r:7}));
    svg.append(head, pulse);
    label = document.createElement('div'); label.className = 'pin-label'; $('#stage').appendChild(label);

    gDots.addEventListener('pointerover', ev => {
      const g = ev.target.closest('.dot'); if (!g) return;
      const e = E[+g.dataset.i], th = THEMES[e.th], p = pos(+g.dataset.i);
      tip.innerHTML = `<span class="caps" style="--c:${th.color}"><i></i>${esc(e.d)} · ${esc(th.name)}</span><b>${esc(e.t)}</b>`;
      tip.style.left = p.x + 'px'; tip.style.top = p.y + 'px'; tip.hidden = false;
    });
    gDots.addEventListener('pointerout', () => { tip.hidden = true; });
    gDots.addEventListener('click', ev => { const g = ev.target.closest('.dot'); if (g) goTo(+g.dataset.i, true); });
  }

  let P = [];
  const pos = i => P[i];
  function projectAll(){ P = E.map(e => { const p = engine.project(e.lat, e.lng); return {x:p.x + e.ox, y:p.y + e.oy}; }); }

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

    for (let j = 0; j < N; j++) {
      const vis = j <= revealed && shown[E[j].th];
      if (vis !== dotOn[j]) { dotOn[j] = vis; dots[j].setAttribute('class', vis ? 'dot on' : 'dot off'); }
      if (vis) {
        dots[j].setAttribute('transform', `translate(${P[j].x.toFixed(1)} ${P[j].y.toFixed(1)})`);
        dots[j].classList.toggle('old', j < active - 6);
      }
      // segment j runs from entry j-1 to entry j
      const sp = segs[j];
      let st = 0;
      if (j >= 1 && shown[E[j].th]) { if (j <= revealed) st = 1; else if (traveling && j === i + 1) st = tp; }
      if (!st) { if (sp.style.display !== 'none') sp.style.display = 'none'; continue; }
      const a = arc(P[j-1], P[j], j, st);
      sp.setAttribute('d', a.d);
      sp.style.display = '';
      const age = revealed - j;
      const live = st < 1 || age === 0;
      sp.classList.toggle('live', live && !final);
      sp.style.opacity = final ? 0.16 : (st < 1 ? 1 : Math.max(0.1, 0.8 * Math.pow(0.8, age)));
      if (st < 1) { head.setAttribute('cx', a.end.x); head.setAttribute('cy', a.end.y); }
    }
    head.style.display = traveling ? '' : 'none';
    if (traveling) head.style.setProperty('--c', THEMES[E[i+1].th].color), head.setAttribute('fill', THEMES[E[i+1].th].color);

    // The pulse sits on the place being read about.
    const c = THEMES[E[active].th].color;
    pulse.style.setProperty('--c', c);
    pulse.setAttribute('transform', `translate(${P[active].x.toFixed(1)} ${P[active].y.toFixed(1)})`);
    pulse.style.display = final ? 'none' : '';
    pulse.style.opacity = traveling ? (1 - tp) : 1;
    label.classList.toggle('hide', final || traveling);
    label.style.left = P[active].x + 'px'; label.style.top = P[active].y + 'px';
    if (active !== lastActive) {
      label.textContent = `${E[active].y} · ${E[active].t.length > 38 ? E[active].t.slice(0, 36) + '…' : E[active].t}`;
    }
    svg.classList.toggle('final', final);
    updateChrome(active, i, tp, final);
  }

  /* ---------- Year badge, rail, cards ---------- */
  const ybYear = $('#ybYear'), ybEyebrow = $('#ybEyebrow'), ybTheme = $('#ybTheme'), railFill = $('#railFill'), railThumb = $('#railThumb');
  function updateChrome(active, i, tp, final){
    const y = final ? Y1 : (i < N - 1 ? lerp(E[i].y, E[i+1].y, tp) : E[N-1].y);
    railFill.style.height = yPct(y) + '%';
    railThumb.style.top = yPct(y) + '%';
    if (active === lastActive && final === finalMode) return;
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
    cards.forEach((c, k) => c.classList.toggle('active', !final && k === active));
    marks.forEach((m, k) => m.classList.toggle('past', k <= active));
  }

  /* ---------- Camera ---------- */
  function cameraTarget(){
    const {w, h} = engine.size();
    const zCity = engine.maxZoomStory + zoomOffset;
    if (S.final || S.endT > 0) {
      const zAll = Math.min(fitZoom(core, w, h, 0.8), 12) + zoomOffset;
      const a = E[N-1];
      const t = smooth(S.endT);
      return {lat:lerp(a.lat, coreCenter.lat, t), lng:lerp(a.lng, coreCenter.lng, t), zoom:lerp(zCity, zAll, t)};
    }
    const A = E[S.i], B = E[Math.min(S.i + 1, N - 1)], t = S.tp;
    const zTravel = Math.min(zCity, fitZoom([A, B], w, h, 0.6) + zoomOffset);
    return {lat:lerp(A.lat, B.lat, t), lng:lerp(A.lng, B.lng, t), zoom:zCity + (zTravel - zCity) * Math.sin(Math.PI * t)};
  }

  let lastT = performance.now();
  function frame(now){
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    if (engine && centers.length) {
      S = storyState();
      const free = S.final && userMoved;           // visitor is exploring on their own
      engine.setInteractive(S.final);
      let moved = false;
      if (!free) {
        const tg = cameraTarget();
        if (!cam) cam = {...tg};
        const k = reduced ? 1 : 1 - Math.exp(-dt * 7);
        const nc = {lat:lerp(cam.lat, tg.lat, k), lng:lerp(cam.lng, tg.lng, k), zoom:lerp(cam.zoom, tg.zoom, k)};
        if (Math.abs(nc.lat - cam.lat) > 1e-7 || Math.abs(nc.lng - cam.lng) > 1e-7 || Math.abs(nc.zoom - cam.zoom) > 1e-4) {
          cam = nc; engine.setCamera(cam.lat, cam.lng, cam.zoom); moved = true;
        }
      }
      const key = `${S.i}|${S.tp.toFixed(4)}|${S.final}|${S.endT > 0}`;
      // Google redraws through its overlay (engine.onChange) after the camera moves; render here otherwise.
      const googleWillDraw = moved && engine.kind === 'google';
      if ((key !== lastKey || moved) && !googleWillDraw) render();
      lastKey = key;
      if (!S.final) userMoved = false;
    }
    requestAnimationFrame(frame);
  }

  /* ---------- Navigation ---------- */
  function goTo(idx, smoothScroll){
    const top = centers[clamp(idx, 0, N - 1)] - innerHeight * anchor;
    scrollTo({top, behavior: smoothScroll && !reduced ? 'smooth' : 'auto'});
  }
  function railYear(ev){
    const r = rail.querySelector('.rail-track').getBoundingClientRect();
    const y = Math.round(lerp(Y0, Y1, clamp((ev.clientY - r.top) / r.height)));
    let idx = E.findIndex(e => e.y >= y); if (idx < 0) idx = N - 1;
    goTo(idx, false);
  }
  rail.addEventListener('pointerdown', ev => { rail.setPointerCapture(ev.pointerId); rail.classList.add('drag'); railYear(ev); });
  rail.addEventListener('pointermove', ev => { if (rail.classList.contains('drag')) railYear(ev); });
  rail.addEventListener('pointerup', () => rail.classList.remove('drag'));
  rail.addEventListener('pointercancel', () => rail.classList.remove('drag'));
  rail.addEventListener('keydown', ev => {
    const a = lastActive < 0 ? 0 : lastActive, y = E[a].y;
    const byYear = d => { const t = y + d; let k = d > 0 ? E.findIndex(e => e.y >= t) : E.map(e => e.y <= t).lastIndexOf(true); return k < 0 ? (d > 0 ? N - 1 : 0) : k; };
    const map = {ArrowDown:a + 1, ArrowRight:a + 1, ArrowUp:a - 1, ArrowLeft:a - 1, PageDown:byYear(10), PageUp:byYear(-10), Home:0, End:N - 1};
    if (ev.key in map) { ev.preventDefault(); goTo(map[ev.key], false); }
  });

  $('#legend').addEventListener('click', ev => {
    const b = ev.target.closest('.chip'); if (!b) return;
    const k = b.dataset.k, on = b.getAttribute('aria-pressed') !== 'true';
    if (!on && ORDER.filter(x => shown[x]).length === 1) return; // keep at least one area showing
    shown[k] = on; b.setAttribute('aria-pressed', on);
    render();
  });
  $('#zIn').addEventListener('click', () => { zoomOffset = Math.min(zoomOffset + 1, 4); nudgeFree(1); });
  $('#zOut').addEventListener('click', () => { zoomOffset = Math.max(zoomOffset - 1, -4); nudgeFree(-1); });
  function nudgeFree(d){ if (S.final && userMoved) { const c = engine.getCamera(); engine.setCamera(c.lat, c.lng, c.zoom + d); } }
  $('#exploreBtn').addEventListener('click', () => {
    userMoved = false; zoomOffset = 0;
    if (!S.final) scrollTo({top:document.documentElement.scrollHeight, behavior:reduced ? 'auto' : 'smooth'});
    if (innerWidth < 960) $('#stage').scrollIntoView({behavior:reduced ? 'auto' : 'smooth'});
  });

  addEventListener('resize', () => { measure(); lastKey = ''; });
  if (document.fonts) document.fonts.ready.then(() => { measure(); lastKey = ''; });

  /* ---------- Start ---------- */
  measure();
  requestAnimationFrame(frame);
  const el = $('#map');
  window.createMapEngine(el, CFG, {lat:E[0].lat, lng:E[0].lng, zoom:13}).then(eng => {
    engine = eng;
    buildOverlay();
    engine.onChange(render);
    engine.onUserMove(() => { if (S.final) userMoved = true; });
    const chip = $('#loadchip'); chip.classList.add('done'); setTimeout(() => { chip.hidden = true; }, 600);
    render();
  }).catch(err => {
    console.error(err);
    $('#loadchip .caps').textContent = 'The map could not load';
  });
})();
