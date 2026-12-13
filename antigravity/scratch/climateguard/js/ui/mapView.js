/**
 * ClimateGuard Interactive World & Nepal Map Explorer
 * Brand-new multi-layer global map with:
 * - Zero API keys & zero tile.openstreetmap.org / CARTO watermarks
 * - Automatic tileerror fallback chain across keyless Esri & OSM-HOT providers
 * - Lat/Lon meteorological graticule lines (Equator, Tropics, Meridians)
 * - Interactive Nepal Hubs + Global Reference Cities + click-anywhere weather lookup
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  let map = null;
  let activeMarker = null;
  let hubLayer = null;
  let globalHubLayer = null;
  let graticuleLayer = null;
  let baseLayers = null;
  let lastCoords = null;
  let isExpanded = false;

  function createBaseLayers() {
    const esriStreet = global.L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri &mdash; World Street Map'
      }
    );

    const esriTopo = global.L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 18,
        attribution: 'Tiles &copy; Esri &mdash; World Topo &amp; Relief'
      }
    );

    const esriPhysical = global.L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 8,
        attribution: 'Tiles &copy; Esri &mdash; US National Park Service'
      }
    );

    const esriSatellite = global.L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 18,
        attribution: 'Tiles &copy; Esri &mdash; World Imagery'
      }
    );

    const osmHot = global.L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors, Humanitarian OpenStreetMap Team'
    });

    return {
      'World Street Map': esriStreet,
      'Terrain & Relief': esriTopo,
      'Physical Geography': esriPhysical,
      Satellite: esriSatellite,
      'OSM Humanitarian': osmHot
    };
  }

  function buildGraticuleLayer() {
    const group = global.L.layerGroup();
    // Equator & Tropics
    const parallels = [
      { lat: 0, color: 'rgba(14, 116, 144, 0.35)', dash: null },
      { lat: 23.436, color: 'rgba(217, 119, 6, 0.25)', dash: '4 4' },
      { lat: -23.436, color: 'rgba(217, 119, 6, 0.25)', dash: '4 4' },
      { lat: 60, color: 'rgba(100, 116, 139, 0.18)', dash: '3 5' },
      { lat: -60, color: 'rgba(100, 116, 139, 0.18)', dash: '3 5' }
    ];
    parallels.forEach((p) => {
      global.L.polyline(
        [
          [p.lat, -180],
          [p.lat, 180]
        ],
        { color: p.color, weight: 1, dashArray: p.dash, interactive: false }
      ).addTo(group);
    });

    // Meridians every 30°
    for (let lon = -150; lon <= 180; lon += 30) {
      global.L.polyline(
        [
          [-85, lon],
          [85, lon]
        ],
        {
          color: lon === 0 ? 'rgba(14, 116, 144, 0.3)' : 'rgba(100, 116, 139, 0.14)',
          weight: 1,
          dashArray: lon === 0 ? null : '3 5',
          interactive: false
        }
      ).addTo(group);
    }
    return group;
  }

  function addHubMarkers() {
    hubLayer = global.L.layerGroup().addTo(map);
    globalHubLayer = global.L.layerGroup().addTo(map);

    CG.CONFIG.NEPAL_HUBS.forEach((hub) => {
      const marker = global.L.circleMarker([hub.latitude, hub.longitude], {
        radius: 6,
        color: '#0f766e',
        fillColor: '#14b8a6',
        fillOpacity: 0.92,
        weight: 2
      }).addTo(hubLayer);

      marker.bindTooltip(`${hub.name}, Nepal`, { direction: 'top' });
      marker.on('click', (ev) => {
        global.L.DomEvent.stopPropagation(ev);
        if (typeof CG.selectLocation === 'function') {
          CG.selectLocation(hub);
        }
      });
    });

    (CG.CONFIG.GLOBAL_HUBS || []).forEach((city) => {
      const marker = global.L.circleMarker([city.latitude, city.longitude], {
        radius: 5.5,
        color: '#0369a1',
        fillColor: '#38bdf8',
        fillOpacity: 0.88,
        weight: 1.8
      }).addTo(globalHubLayer);

      marker.bindTooltip(`${city.name}, ${city.country}`, { direction: 'top' });
      marker.on('click', (ev) => {
        global.L.DomEvent.stopPropagation(ev);
        if (typeof CG.selectLocation === 'function') {
          CG.selectLocation(city);
        }
      });
    });
  }

  CG.mapView = {
    renderOrUpdate(location, weather, airQuality) {
      const el = document.getElementById('climateMap');
      if (!el || typeof global.L === 'undefined') return;

      el.classList.toggle('expanded', isExpanded);

      const lat = Number(location.latitude);
      const lon = Number(location.longitude);
      lastCoords = [lat, lon];

      if (!map) {
        map = global.L.map(el, {
          zoomControl: true,
          minZoom: 2,
          maxBounds: [
            [-85, -180],
            [85, 180]
          ],
          maxBoundsViscosity: 0.6,
          worldCopyJump: true
        }).setView([lat, lon], 5);

        baseLayers = createBaseLayers();
        const fallbackOrder = [
          baseLayers['World Street Map'],
          baseLayers['Terrain & Relief'],
          baseLayers['OSM Humanitarian']
        ];
        let activeIdx = 0;
        fallbackOrder[0].addTo(map);

        fallbackOrder.forEach((layer, idx) => {
          let errCount = 0;
          layer.on('tileerror', () => {
            errCount += 1;
            if (idx === activeIdx && errCount >= 3 && activeIdx + 1 < fallbackOrder.length) {
              if (map && map.hasLayer(layer)) map.removeLayer(layer);
              activeIdx += 1;
              fallbackOrder[activeIdx].addTo(map);
            }
          });
        });

        graticuleLayer = buildGraticuleLayer().addTo(map);

        global.L.control
          .layers(
            baseLayers,
            {
              'Lat/Lon Grid': graticuleLayer
            },
            { position: 'topright' }
          )
          .addTo(map);

        addHubMarkers();

        map.on('mousemove', (ev) => {
          const coordEl = document.getElementById('mapCursorCoords');
          if (coordEl) {
            const wrapped = ev.latlng.wrap();
            coordEl.textContent = `Cursor: ${wrapped.lat.toFixed(2)}°, ${wrapped.lng.toFixed(2)}°`;
          }
        });

        map.on('click', (ev) => {
          const wrapped = ev.latlng.wrap();
          if (typeof CG.inspectCoordinates === 'function') {
            CG.inspectCoordinates(wrapped.lat, wrapped.lng);
          }
        });
      } else {
        map.setView([lat, lon], Math.max(map.getZoom(), 5), { animate: true });
      }

      if (activeMarker) {
        activeMarker.remove();
      }

      const cur = weather && weather.current ? weather.current : null;
      const aqi = airQuality && airQuality.current ? airQuality.current.us_aqi : null;
      const wmo = cur ? CG.getWmoInfo(cur.weather_code, cur.is_day) : null;

      const popupHtml = cur
        ? `
          <div style="font-family: Inter, sans-serif; min-width: 175px;">
            <strong>${CG.utils.escapeHtml(location.name)}</strong><br/>
            <span>${wmo.icon} ${CG.utils.escapeHtml(wmo.label)}</span><br/>
            <strong>${CG.utils.formatTemp(cur.temperature_2m)}</strong> (Feels ${CG.utils.formatTemp(cur.apparent_temperature)})<br/>
            <span>Humidity: ${cur.relative_humidity_2m}% &middot; Wind: ${CG.utils.formatWind(cur.wind_speed_10m)}</span><br/>
            <span>US AQI: ${aqi !== null && aqi !== undefined ? Math.round(aqi) : '--'}</span>
          </div>
        `
        : `<strong>${CG.utils.escapeHtml(location.name)}</strong>`;

      activeMarker = global.L.marker([lat, lon]).addTo(map).bindPopup(popupHtml).openPopup();

      setTimeout(() => {
        if (map) map.invalidateSize();
      }, 120);
    },

    setWorldView() {
      if (map) {
        map.setView([20, 10], 2, { animate: true });
      }
    },

    setNepalView() {
      if (map) {
        map.setView([28.1, 84.1], 7, { animate: true });
      }
    },

    centerActive() {
      if (map && lastCoords) {
        map.setView(lastCoords, 8, { animate: true });
      }
    },

    toggleExpand() {
      isExpanded = !isExpanded;
      const el = document.getElementById('climateMap');
      const btn = document.getElementById('mapExpandBtn');
      if (el) el.classList.toggle('expanded', isExpanded);
      if (btn) btn.textContent = isExpanded ? 'Collapse' : 'Expand';
      if (map) {
        setTimeout(() => map.invalidateSize(), 240);
      }
    },

    invalidate() {
      if (map) {
        setTimeout(() => map.invalidateSize(), 100);
      }
    },

    destroyForDomReset() {
      if (map) {
        map.remove();
        map = null;
        activeMarker = null;
        hubLayer = null;
        globalHubLayer = null;
        graticuleLayer = null;
        baseLayers = null;
      }
    }
  };
})(window);
