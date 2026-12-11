/* Site settings.
   googleMapsKey: a Google Maps Platform browser key with the "Maps JavaScript API" enabled. When set, the
   story plays on a styled Google map. Leave it empty and the page still works on a free light gray basemap
   from Esri and OpenStreetMap (fine for previews; use the Google key for a public launch).

   mapId (optional): a Google Cloud map style ID. With one, Google draws a vector map with smooth,
   in-between zoom levels, styled in Google Cloud Console instead of by the style list in js/engine.js.

   This repository may be public, so don't put the key here. For local testing, copy
   js/config.local.example.js to js/config.local.js and put the key there. That file is git-ignored. */
window.TCF_MAP_CONFIG = {
  googleMapsKey: '',
  mapId: ''
};
