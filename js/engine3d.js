/* 3D engine: a camera that flies over Cleveland on real 3D map tiles.
   Layers (as on Cleveland Comes Together):
   1. Public base, always on: USGS satellite imagery draped over real elevation (Terrain Tiles, AWS Open Data).
   2. Google Photorealistic 3D Tiles, when a key is set: real buildings, trees and streets, streamed live.
      Google's terms don't allow saving these tiles; they stream in the browser with Google's credits on screen.
   It exposes the same surface as the 2D engines in js/engine.js, plus:
     beams: true                       markers stand on thin beams above each place
     photoreal                         true when Google's 3D buildings are streaming
     ground(lat,lng) -> {x,y}|null     screen position of the place on the ground
     beam(lat,lng,now) -> [{x,y,hidden}]  points up the beam; hidden where buildings stand between it and the camera
     arc(a, b, t, n) -> [{x,y}|null]   n screen points along the dotted flight arc through the sky, first t of it
     watch(places)                     places whose rooftop heights to keep refining
   setCamera(lat, lng, zoom, {heading, tilt, focus}) uses "zoom" like a web map: each step halves the distance.
   Local frame: meters, origin at Lake Erie level under Public Square; +x east, +y up, -z north. */
import * as THREE from 'three';
import { TilesRenderer, WGS84_ELLIPSOID } from '3d-tiles-renderer';
import { TerrariumMeshPlugin, XYZTilesOverlay, GoogleCloudAuthPlugin, TilesFadePlugin } from '3d-tiles-renderer/plugins';

const D2R = Math.PI / 180;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export async function create3D(el, cfg, start){
  // Phones get fewer pixels, a smaller tile cache and coarser tiles, so memory stays low and photos keep loading.
  const mobile = matchMedia('(max-width: 959px), (pointer: coarse)').matches;
  const cv = document.createElement('canvas'); cv.className = 'gl'; el.appendChild(cv);
  const renderer = new THREE.WebGLRenderer({canvas:cv, antialias:!mobile, logarithmicDepthBuffer:true, powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xDCE8E4);
  const camera = new THREE.PerspectiveCamera(40, 1, 10, 4e6);

  const ORIGIN = {lat:41.4993, lng:-81.6937}, ORIGIN_H = 140; // ellipsoid height of Lake Erie at Cleveland
  const enu = new THREE.Matrix4();
  WGS84_ELLIPSOID.getEastNorthUpFrame(ORIGIN.lat * D2R, ORIGIN.lng * D2R, ORIGIN_H, enu);
  const FRAME = new THREE.Matrix4().makeRotationX(-Math.PI / 2).multiply(enu.clone().invert());
  const toLocal = (lat, lng, h = 0, out = new THREE.Vector3()) => WGS84_ELLIPSOID.getCartographicToPosition(lat * D2R, lng * D2R, ORIGIN_H + h, out).applyMatrix4(FRAME);
  const applyFrame = (group, dy) => { new THREE.Matrix4().makeTranslation(0, dy, 0).multiply(FRAME).decompose(group.position, group.quaternion, group.scale); };

  // Layer 1: public imagery on terrain
  const base = new TilesRenderer();
  base.registerPlugin(new TerrariumMeshPlugin({
    url:'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', maxZoom:14, unlit:true, applyOverlayTexture:true,
    overlay:new XYZTilesOverlay({url:'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', levels:18})
  }));
  base.registerPlugin(new TilesFadePlugin({fadeDuration:400}));
  base.errorTarget = mobile ? 3 : 1.5;
  applyFrame(base.group, -34 - (cfg.googleMapsKey ? 6 : 0)); // terrain is above sea level; tiles use the ellipsoid
  scene.add(base.group);

  // Layer 2: Google Photorealistic 3D Tiles
  let google = null;
  if (cfg.googleMapsKey) {
    google = new TilesRenderer();
    google.registerPlugin(new GoogleCloudAuthPlugin({apiToken:cfg.googleMapsKey, autoRefreshToken:true}));
    google.registerPlugin(new TilesFadePlugin({fadeDuration:400}));
    google.errorTarget = mobile ? 20 : 10;
    google.addEventListener('load-error', e => console.warn('Google 3D tiles failed to load', e));
    applyFrame(google.group, 0);
    scene.add(google.group);
  }
  // Lake Erie: public imagery has no tiles over open water, so a flat lake sits at lake level.
  {
    const n = 64, lat0 = 40.9, lat1 = 42.9, lng0 = -83.9, lng1 = -80.0, y = google ? -3 : 2.5, pos = [], idx = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const p = toLocal(lat0 + (lat1 - lat0) * i / n, lng0 + (lng1 - lng0) * j / n, y); pos.push(p.x, p.y, p.z);
      if (i && j) { const a = i * (n + 1) + j; idx.push(a - n - 2, a - 1, a, a - n - 2, a, a - n - 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const lake = new THREE.Mesh(g, new THREE.MeshBasicMaterial({color:0x3F6E7C, side:THREE.DoubleSide})); lake.frustumCulled = false; scene.add(lake);
  }
  const layers = [base, google].filter(Boolean);
  layers.forEach(l => { l.setCamera(camera); l.lruCache.maxSize = mobile ? 2500 : 7000; });

  // Overlay svg above the canvas (dots, beams, dotted arcs)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'ov'); Object.assign(svg.style, {left:0, top:0}); el.appendChild(svg);
  const credit = document.createElement('div'); credit.className = 'credit3d'; el.appendChild(credit);
  el.classList.add('is-3d');

  /* ---------- Ground heights ----------
     Each place starts at a typical height above the lake and is corrected by casting a ray down onto
     whatever tiles have loaded (the roof of the building, where there is one). Corrections improve as
     closer, more detailed tiles stream in. */
  const ground = new Map(); // key -> {h, at (camera range when sampled)}
  const keyOf = (lat, lng) => lat.toFixed(6) + ',' + lng.toFixed(6);
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3();
  const heightAt = (lat, lng) => { const g = ground.get(keyOf(lat, lng)); return g ? g.s : 30; };
  function sample(lat, lng){
    const k = keyOf(lat, lng), g = ground.get(k);
    if (g && g.at < cam.range * 1.8) return;
    toLocal(lat, lng, 2500, o); ray.set(o, down); ray.far = 3200;
    const hits = ray.intersectObjects(layers.map(l => l.group), true);
    if (hits.length) { if (g) { g.h = hits[0].point.y; g.at = cam.range; } else ground.set(k, {h:hits[0].point.y, s:30, at:cam.range}); }
  }
  const queue = [];
  let qi = 0;

  /* ---------- Camera ---------- */
  const cam = {lat:start.lat, lng:start.lng, zoom:start.zoom, heading:0, tilt:0, focus:null, range:1e4};
  const listeners = [];
  let W = 1, H = 1, interactive = false, dragHead = 0, dragPitch = 0;
  const tgt = new THREE.Vector3(), fwd = new THREE.Vector3(), tmp = new THREE.Vector3();
  const rangeFor = (lat, zoom) => H * (156543.03 * Math.cos(lat * D2R) / Math.pow(2, zoom)) / (2 * Math.tan(camera.fov * D2R / 2));
  function apply(){
    cam.range = rangeFor(cam.lat, cam.zoom);
    // Close in: look across the city at a low angle so buildings stand up. Far out: look down more.
    const pitch = (lerp(36, 60, clamp((16.2 - cam.zoom) / 6)) + cam.tilt + dragPitch) * D2R;
    const head = (cam.heading + dragHead) * D2R;
    toLocal(cam.lat, cam.lng, heightAt(cam.lat, cam.lng), tgt);
    fwd.set(Math.sin(head) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(head) * Math.cos(pitch));
    camera.position.copy(tgt).addScaledVector(fwd, -cam.range);
    camera.up.set(0, 1, 0); camera.lookAt(tgt);
    camera.near = Math.max(2, cam.range * .003); camera.far = Math.max(2e5, cam.range * 80);
    // Put the target at the focus point (the open part of the map) instead of the middle of the screen.
    const f = cam.focus || {x:W / 2, y:H / 2};
    camera.setViewOffset(W, H, W / 2 - f.x, H / 2 - f.y, W, H);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    listeners.forEach(fn => fn());
  }
  function size(){
    W = el.clientWidth || 1; H = el.clientHeight || 1;
    renderer.setSize(W, H, false); camera.aspect = W / H;
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    layers.forEach(l => l.setResolutionFromRenderer(camera, renderer));
    apply();
  }
  new ResizeObserver(size).observe(el);

  const v = new THREE.Vector3();
  const toScreen = p => { v.copy(p).project(camera); if (v.z > 1 || v.z < -1) return null; return {x:(v.x + 1) / 2 * W, y:(1 - v.y) / 2 * H}; };
  const beamH = () => clamp(cam.range * .075, 18, 2600);
  const liftOf = (lat, lng) => { const s = sight.get(keyOf(lat, lng)); return s ? s.liftS : 1; };
  const top = (lat, lng, out = new THREE.Vector3()) => toLocal(lat, lng, heightAt(lat, lng) + beamH() * liftOf(lat, lng), out);

  /* ---------- Line of sight ----------
     Buildings in front of a place can hide the foot of its beam, so the beam looks as if it rises from the wrong
     building. Each beam is checked at a few heights by casting a ray from the camera to that point: stretches with
     a building in the way are drawn dotted. If even the top is hidden, the beam grows taller (up to 3x) so the
     marker clears the buildings in front. Only Google's 3D buildings can hide a beam; one beam is checked per frame,
     the one being read about every other frame. */
  const SIGHT_N = 10, LIFTS = [1.4, 1.8, 2.4, 3];
  const sight = new Map(); // key -> {lat, lng, mask, lift, liftS, want}
  const sray = new THREE.Raycaster(), sdir = new THREE.Vector3(), sp = new THREE.Vector3();
  let sightKeys = [], sightI = 0, sightNow = null, sightFlip = false;
  function clear(p){
    sdir.copy(p).sub(camera.position); const d = sdir.length(); sdir.divideScalar(d);
    sray.set(camera.position, sdir); sray.near = camera.near; sray.far = d - Math.max(4, d * .02);
    return sray.intersectObject(google.group, true).length === 0;
  }
  function checkSight(s){
    const h0 = heightAt(s.lat, s.lng), bh = beamH();
    let lift = 1;
    if (!clear(toLocal(s.lat, s.lng, h0 + bh, sp))) { lift = LIFTS[LIFTS.length - 1]; for (const f of LIFTS) if (clear(toLocal(s.lat, s.lng, h0 + bh * f, sp))) { lift = f; break; } }
    for (let k = 0; k <= SIGHT_N; k++) s.mask[k] = !clear(toLocal(s.lat, s.lng, h0 + bh * lift * k / SIGHT_N, sp));
    s.lift = lift;
  }
  function stepSight(now){
    if (!google) return;
    sightFlip = !sightFlip;
    let s = sightFlip && sightNow ? sight.get(sightNow) : null;
    if (!s) {
      if (sightI >= sightKeys.length) { sightKeys = [...sight.keys()].filter(k => now - sight.get(k).want < 600); sightI = 0; }
      s = sightKeys.length ? sight.get(sightKeys[sightI++]) : null;
    }
    if (s) checkSight(s);
  }

  // Drag to look around at the end of the story
  let drag = null;
  cv.addEventListener('pointerdown', ev => { if (!interactive) return; drag = {x:ev.clientX, y:ev.clientY, h:dragHead, p:dragPitch}; cv.setPointerCapture(ev.pointerId); userMove.forEach(fn => fn()); });
  cv.addEventListener('pointermove', ev => { if (!drag) return; dragHead = drag.h - (ev.clientX - drag.x) * .25; dragPitch = clamp(drag.p + (ev.clientY - drag.y) * .15, -25, 15); apply(); });
  cv.addEventListener('pointerup', () => { drag = null; });
  const userMove = [];

  // Render loop: stream tiles, draw, refine one place's ground height per frame
  let creditT = 0, lastT = performance.now();
  renderer.setAnimationLoop(now => {
    const dt = (now - lastT) / 1000; lastT = now;
    layers.forEach(l => l.update());
    renderer.render(scene, camera);
    if (queue.length) { const [lat, lng] = queue[qi++ % queue.length]; sample(lat, lng); }
    stepSight(now);
    let moved = false;
    ground.forEach(g => { const d = g.h - g.s; if (Math.abs(d) > .05) { g.s += d * Math.min(1, dt * 3); moved = true; } });
    sight.forEach(s => { const d = s.lift - s.liftS; if (Math.abs(d) > .005) { s.liftS += d * Math.min(1, dt * 2.5); moved = true; } });
    if (moved) apply();
    if ((creditT -= dt) <= 0) {
      creditT = 1;
      const items = google ? google.getAttributions().filter(a => a.type === 'string').map(a => a.value).join('; ') : '';
      credit.textContent = (google ? `Google${items ? ' · ' + items : ''} · ` : '') + 'Imagery: USGS · Elevation: Terrain Tiles (AWS Open Data)';
    }
  });
  size();
  await new Promise(r => { let done = false; const go = () => { if (!done) { done = true; r(); } }; base.addEventListener('tiles-load-end', go); setTimeout(go, 4000); });

  return {
    kind:'3d', svg, beams:true, photoreal:!!google,
    project(lat, lng){ return toScreen(top(lat, lng, tmp)); },
    ground(lat, lng){ return toScreen(toLocal(lat, lng, heightAt(lat, lng), tmp)); },
    beam(lat, lng, now){
      const k = keyOf(lat, lng);
      let s = sight.get(k);
      if (!s) sight.set(k, s = {lat, lng, mask:new Array(SIGHT_N + 1).fill(false), lift:1, liftS:1, want:0});
      s.want = performance.now();
      if (now) sightNow = k;
      const h0 = heightAt(lat, lng), bh = beamH() * s.liftS, pts = [];
      for (let i = 0; i <= SIGHT_N; i++) { const p = toScreen(toLocal(lat, lng, h0 + bh * i / SIGHT_N, tmp)); if (!p) return null; p.hidden = s.mask[i]; pts.push(p); }
      return pts;
    },
    arc(a, b, t, steps = 28){
      const A = top(a.lat, a.lng), B = top(b.lat, b.lng), d = A.distanceTo(B);
      const M = A.clone().lerp(B, .5); M.y += Math.min(d * .3, 6000) + beamH() * .5;
      const n = Math.max(2, Math.ceil(steps * t)), pts = [];
      for (let k = 0; k <= n; k++) {
        const s = t * k / n, u = 1 - s;
        tmp.set(u * u * A.x + 2 * u * s * M.x + s * s * B.x, u * u * A.y + 2 * u * s * M.y + s * s * B.y, u * u * A.z + 2 * u * s * M.z + s * s * B.z);
        pts.push(toScreen(tmp)); // null where the point is behind the camera
      }
      return pts;
    },
    setCamera(lat, lng, zoom, opts = {}){
      cam.lat = lat; cam.lng = lng; cam.zoom = zoom;
      if (opts.heading != null) cam.heading = opts.heading;
      if (opts.focus) cam.focus = opts.focus;
      cam.tilt = opts.tilt || 0;
      apply();
    },
    getCamera(){ return {lat:cam.lat, lng:cam.lng, zoom:cam.zoom}; },
    setInteractive(on){ if (on === interactive) return; interactive = on; cv.style.cursor = on ? 'grab' : ''; if (!on && (dragHead || dragPitch)) { dragHead = dragPitch = 0; apply(); } },
    setImagery(){},
    // Places worth refining heights for: main.js passes the ones near the camera.
    watch(list){ queue.length = 0; list.forEach(p => queue.push([p.lat, p.lng])); },
    onChange(fn){ listeners.push(fn); },
    onUserMove(fn){ userMove.push(fn); }
  };
}
