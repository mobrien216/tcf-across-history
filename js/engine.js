/* Map engines. Both expose the same small surface so main.js never cares which one is running:
     svg            the <svg> to draw dots and paths into
     project(lat,lng) -> {x,y}   pixel position inside that svg
     setCamera(lat,lng,zoom)     move the view (no animation; main.js animates)
     getCamera() -> {lat,lng,zoom}
     setInteractive(on)          let visitors drag the map (end of the story)
     setImagery(a)               0 = clean light map, 1 = satellite (the wide opening view)
     size() -> {w,h}
     onChange(fn)                called whenever the view moves, for any reason
   Google Maps is used when a key is set in js/config.js or js/config.local.js. Without one (or if Google
   rejects the key), the page falls back to Leaflet with a free OpenStreetMap / CARTO light basemap. */
(function(){
  const SVGNS = 'http://www.w3.org/2000/svg';
  const makeSvg = () => { const s = document.createElementNS(SVGNS,'svg'); s.setAttribute('class','ov'); return s; };

  // A quiet, light basemap in the foundation's palette: grays and soft greens, water in a pale Erie blue.
  const GOOGLE_STYLE = [
    {elementType:'geometry',stylers:[{color:'#F1F2EE'}]},
    {elementType:'labels.icon',stylers:[{visibility:'off'}]},
    {elementType:'labels.text.fill',stylers:[{color:'#5E7568'}]},
    {elementType:'labels.text.stroke',stylers:[{color:'#F1F2EE'},{weight:3}]},
    {featureType:'administrative',elementType:'geometry.stroke',stylers:[{color:'#D5DBD2'}]},
    {featureType:'administrative.land_parcel',stylers:[{visibility:'off'}]},
    {featureType:'administrative.neighborhood',elementType:'labels.text.fill',stylers:[{color:'#86998D'}]},
    {featureType:'poi',stylers:[{visibility:'off'}]},
    {featureType:'poi.park',stylers:[{visibility:'on'}]},
    {featureType:'poi.park',elementType:'geometry',stylers:[{color:'#DCE8D6'}]},
    {featureType:'poi.park',elementType:'labels',stylers:[{visibility:'off'}]},
    {featureType:'road',elementType:'geometry',stylers:[{color:'#FFFFFF'}]},
    {featureType:'road',elementType:'labels',stylers:[{visibility:'off'}]},
    {featureType:'road.highway',elementType:'geometry',stylers:[{color:'#E4E8E1'}]},
    {featureType:'road.local',elementType:'geometry',stylers:[{color:'#F8F8F6'}]},
    {featureType:'transit',stylers:[{visibility:'off'}]},
    {featureType:'water',elementType:'geometry',stylers:[{color:'#CFE2E8'}]},
    {featureType:'water',elementType:'labels.text.fill',stylers:[{color:'#528BA6'}]}
  ];

  function loadScript(src){
    return new Promise((ok,fail) => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = fail; document.head.appendChild(s); });
  }
  function loadCss(href){ const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); }

  async function google(el, cfg, start){
    // If Google rejects the key (wrong referrer, API not enabled), it calls this global.
    let authFailed;
    const failed = new Promise(r => { authFailed = r; });
    window.gm_authFailure = () => authFailed(new Error('Google rejected the Maps key'));
    const ready = new Promise(r => { window.__tcfMapsReady = r; });
    const params = new URLSearchParams({key:cfg.googleMapsKey, v:'weekly', callback:'__tcfMapsReady', loading:'async'});
    await loadScript('https://maps.googleapis.com/maps/api/js?' + params);
    await ready;
    const g = window.google.maps;
    const opts = {center:{lat:start.lat,lng:start.lng}, zoom:start.zoom, disableDefaultUI:true, gestureHandling:'none',
      keyboardShortcuts:false, clickableIcons:false, backgroundColor:'#EEF0EC', minZoom:7, maxZoom:18};
    if (cfg.mapId) { opts.mapId = cfg.mapId; opts.renderingType = g.RenderingType ? g.RenderingType.VECTOR : undefined; }
    else opts.styles = GOOGLE_STYLE;
    const map = new g.Map(el, opts);
    const svg = makeSvg();
    const listeners = [];
    let origin = {x:0,y:0}, w = el.clientWidth, h = el.clientHeight;

    // The svg lives inside Google's overlay pane, so it pans and zooms in step with the map tiles.
    class Layer extends g.OverlayView {
      onAdd(){ this.getPanes().overlayMouseTarget.appendChild(svg); }
      draw(){
        const p = this.getProjection(); if (!p) return;
        w = el.clientWidth; h = el.clientHeight;
        const c = p.fromLatLngToDivPixel(map.getCenter());
        origin = {x:c.x - w/2, y:c.y - h/2};
        Object.assign(svg.style, {left:origin.x+'px', top:origin.y+'px', width:w+'px', height:h+'px'});
        svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
        listeners.forEach(fn => fn());
      }
      onRemove(){ svg.remove(); }
    }
    const layer = new Layer(); layer.setMap(map);
    await new Promise((ok, fail) => {
      g.event.addListenerOnce(map, 'tilesloaded', ok);
      failed.then(fail);
      setTimeout(ok, 8000);
    });
    return {
      kind:'google', svg, maxZoomStory:15,
      project(lat,lng){ const p = layer.getProjection(); if (!p) return {x:-9999,y:-9999}; const d = p.fromLatLngToDivPixel(new g.LatLng(lat,lng)); return {x:d.x - origin.x, y:d.y - origin.y}; },
      setCamera(lat,lng,zoom){ map.moveCamera({center:{lat,lng}, zoom: cfg.mapId ? zoom : Math.round(zoom)}); },
      getCamera(){ const c = map.getCenter(); return {lat:c.lat(), lng:c.lng(), zoom:map.getZoom()}; },
      setInteractive(on){ map.setOptions({gestureHandling: on ? 'cooperative' : 'none'}); },
      // Google can't blend two map types, so it switches to the clean map halfway through the zoom-in.
      setImagery(a){ const t = a > 0.5 ? 'satellite' : 'roadmap'; if (map.getMapTypeId() !== t) map.setMapTypeId(t); },
      size(){ return {w:el.clientWidth, h:el.clientHeight}; },
      onChange(fn){ listeners.push(fn); },
      onUserMove(fn){ map.addListener('dragstart', fn); },
      fractionalZoom: !!cfg.mapId
    };
  }

  async function leaflet(el, cfg, start){
    loadCss('https://unpkg.com/leaflet@1.9.4/dist/leaflet.css');
    await loadScript('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js');
    const L = window.L;
    const map = L.map(el, {center:[start.lat,start.lng], zoom:start.zoom, zoomControl:false, attributionControl:true,
      zoomSnap:0, zoomAnimation:false, fadeAnimation:true, dragging:false, scrollWheelZoom:false, doubleClickZoom:false,
      boxZoom:false, keyboard:false, touchZoom:false, minZoom:7, maxZoom:18});
    map.attributionControl.setPrefix(false);
    // Esri's light gray canvas: keyless, quiet, and close to the Google style. Fine for previews;
    // a public launch should use the Google key (or an ArcGIS account under Esri's terms).
    const esri = 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/';
    L.tileLayer(esri + 'World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      {maxZoom:16, attribution:'Basemap &copy; Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
    // Satellite imagery for the wide opening view; it fades out as the camera zooms in to the first dot.
    const imagery = L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {maxZoom:18, opacity:0, attribution:'Imagery &copy; Esri, Maxar, Earthstar Geographics'}).addTo(map);
    const labels = L.tileLayer(esri + 'World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {maxZoom:16, opacity:.8}).addTo(map);
    let imageryA = -1;
    el.classList.add('is-leaflet');
    const svg = makeSvg();
    Object.assign(svg.style, {left:0, top:0, zIndex:450});
    el.appendChild(svg);
    const listeners = [];
    const sync = () => { const s = map.getSize(); svg.setAttribute('width', s.x); svg.setAttribute('height', s.y); svg.setAttribute('viewBox', `0 0 ${s.x} ${s.y}`); listeners.forEach(fn => fn()); };
    map.on('move zoom resize viewreset', sync);
    await new Promise(r => setTimeout(r, 50));
    sync();
    return {
      kind:'leaflet', svg, maxZoomStory:15.3,
      project(lat,lng){ const p = map.latLngToContainerPoint([lat,lng]); return {x:p.x, y:p.y}; },
      setCamera(lat,lng,zoom){ map.setView([lat,lng], zoom, {animate:false}); },
      getCamera(){ const c = map.getCenter(); return {lat:c.lat, lng:c.lng, zoom:map.getZoom()}; },
      setInteractive(on){ on ? map.dragging.enable() : map.dragging.disable(); },
      setImagery(a){ a = Math.round(a * 100) / 100; if (a === imageryA) return; imageryA = a; imagery.setOpacity(a); labels.setOpacity(.8 * (1 - a)); },
      size(){ const s = map.getSize(); return {w:s.x, h:s.y}; },
      onChange(fn){ listeners.push(fn); },
      onUserMove(fn){ map.on('dragstart', fn); },
      fractionalZoom: true
    };
  }

  window.createMapEngine = async function(el, cfg, start){
    if (cfg.googleMapsKey) {
      try { return await google(el, cfg, start); }
      catch (e) {
        console.warn('Google Maps did not load, using the OpenStreetMap basemap instead.', e);
        el.innerHTML = ''; el.removeAttribute('style');
      }
    }
    return leaflet(el, cfg, start);
  };
})();
