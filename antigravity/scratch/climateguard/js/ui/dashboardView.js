/**
 * Home Dashboard View Renderer
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  CG.dashboardView = {
    render() {
      const container = document.getElementById('dashboardContent');
      if (!container) return;

      CG.mapView.destroyForDomReset();

      const { location, weather, airQuality, dhmStatus, lastUpdated, loadingDashboard } = CG.state;

      if (loadingDashboard && !weather) {
        container.innerHTML = `
          <div class="stack-lg">
            <div class="card skeleton" style="height: 210px;"></div>
            <div class="kpi-grid">
              <div class="kpi-tile skeleton" style="height: 92px;"></div>
              <div class="kpi-tile skeleton" style="height: 92px;"></div>
              <div class="kpi-tile skeleton" style="height: 92px;"></div>
              <div class="kpi-tile skeleton" style="height: 92px;"></div>
            </div>
          </div>
        `;
        return;
      }

      if (!weather || !weather.current) {
        container.innerHTML = `
          <div class="card">
            <h2>Unable to load live weather data</h2>
            <p class="card-subtitle">Please check your internet connection and click Refresh.</p>
          </div>
        `;
        return;
      }

      const cur = weather.current;
      const daily = weather.daily || {};
      const wmo = CG.getWmoInfo(cur.weather_code, cur.is_day);
      const uvNow = CG.api.resolveCurrentUv(weather, airQuality);
      const uvCls = CG.classifyUv(uvNow);

      const aqCur = airQuality && airQuality.current ? airQuality.current : {};
      const usAqi = aqCur.us_aqi !== null && aqCur.us_aqi !== undefined ? Number(aqCur.us_aqi) : null;
      const pm25 = aqCur.pm2_5 !== null && aqCur.pm2_5 !== undefined ? Number(aqCur.pm2_5) : null;
      const pm10 = aqCur.pm10 !== null && aqCur.pm10 !== undefined ? Number(aqCur.pm10) : null;
      const aqiCls = CG.classifyAqi(usAqi);

      const sunrise = Array.isArray(daily.sunrise) ? CG.utils.formatTime(daily.sunrise[0]) : '--';
      const sunset = Array.isArray(daily.sunset) ? CG.utils.formatTime(daily.sunset[0]) : '--';
      const hazards = CG.dhm.analyzeLiveHazards(weather, airQuality);

      const elevText = location.elevation ? ` &middot; Elevation ${Math.round(location.elevation)} m` : '';
      const updatedText = lastUpdated ? `Updated ${new Date(lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '';

      const forecastCardsHtml = (daily.time || [])
        .slice(0, 7)
        .map((dateStr, idx) => {
          const dayWmo = CG.getWmoInfo(daily.weather_code[idx], 1);
          const tMax = daily.temperature_2m_max[idx];
          const tMin = daily.temperature_2m_min[idx];
          const rainProb = daily.precipitation_probability_max[idx];
          const uvMax = daily.uv_index_max[idx];
          return `
            <div class="forecast-day ${idx === 0 ? 'today' : ''}">
              <div class="forecast-day-name">${idx === 0 ? 'Today' : CG.utils.formatDayShort(dateStr)}</div>
              <div class="forecast-day-icon" title="${CG.utils.escapeHtml(dayWmo.label)}">${dayWmo.icon}</div>
              <div class="forecast-temps">
                <span>${CG.utils.formatTemp(tMax, 0)}</span>
                <span class="low">${CG.utils.formatTemp(tMin, 0)}</span>
              </div>
              <div class="forecast-meta">
                <div>${CG.utils.escapeHtml(dayWmo.label)}</div>
                <div>💧 ${rainProb !== null && rainProb !== undefined ? Math.round(rainProb) : 0}% &middot; ☀️ UV ${uvMax !== null && uvMax !== undefined ? uvMax.toFixed(1) : '--'}</div>
              </div>
            </div>
          `;
        })
        .join('');

      const hazardsHtml = this._renderAlertsSection(hazards, dhmStatus);

      container.innerHTML = `
        <div class="stack-lg">
          <!-- Hero + Interactive Map -->
          <div class="grid-dashboard-main">
            <article class="card hero-weather" id="dashboardHeading">
              <div class="hero-top">
                <div>
                  <span class="badge" style="background: rgba(255,255,255,0.18); color: #fff; margin-bottom: 0.45rem;">
                    Live Weather &amp; Environmental Telemetry
                  </span>
                  <h1>${CG.utils.escapeHtml(CG.utils.formatLocationName(location))}</h1>
                  <div class="hero-location-meta">
                    ${Number(location.latitude).toFixed(3)}°N, ${Number(location.longitude).toFixed(3)}°E${elevText}
                    ${updatedText ? ` &middot; ${updatedText}` : ''}
                  </div>
                </div>
                <div style="text-align: right;">
                  <span class="badge ${aqiCls.badge}" style="background: rgba(255,255,255,0.92);">
                    US AQI: ${usAqi !== null ? Math.round(usAqi) : '--'} (${aqiCls.label})
                  </span>
                </div>
              </div>

              <div class="hero-temp-row">
                <div class="hero-temp-main">${CG.utils.formatTemp(cur.temperature_2m)}</div>
                <div class="hero-condition-box">
                  <div class="hero-condition-label">
                    <span>${wmo.icon}</span>
                    <span>${CG.utils.escapeHtml(wmo.label)}</span>
                  </div>
                  <div class="hero-feels">
                    Feels like <strong>${CG.utils.formatTemp(cur.apparent_temperature)}</strong> &middot;
                    Cloud cover ${cur.cloud_cover ?? '--'}%
                  </div>
                </div>
              </div>

              <div class="hero-sun-strip">
                <div>🌅 Sunrise: <strong>${sunrise}</strong></div>
                <div>🌇 Sunset: <strong>${sunset}</strong></div>
                <div>💨 Wind: <strong>${CG.utils.formatWind(cur.wind_speed_10m)}</strong> (gusts ${CG.utils.formatWind(cur.wind_gusts_10m)})</div>
                <div>🌧️ Precip: <strong>${CG.utils.formatPrecip(cur.precipitation)}</strong></div>
              </div>
            </article>

            <article class="card">
              <div class="card-header" style="flex-wrap:wrap;">
                <div>
                  <h2 class="card-title">Interactive World &amp; Nepal Map</h2>
                  <p class="card-subtitle">Click any global city, Nepal hub, or coordinate on Earth to load live weather.</p>
                </div>
                <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
                  <button type="button" class="chip" id="mapWorldBtn">🌍 World</button>
                  <button type="button" class="chip" id="mapNepalBtn">🇳🇵 Nepal</button>
                  <button type="button" class="chip" id="mapCenterBtn">📍 Selected</button>
                  <button type="button" class="chip" id="mapExpandBtn">Expand</button>
                </div>
              </div>
              <div id="climateMap" class="map-box" aria-label="Interactive world weather map"></div>
              <div class="map-meta-bar">
                <div class="map-legend">
                  <span><span class="legend-dot" style="background:#14b8a6;"></span>Nepal Hubs</span>
                  <span><span class="legend-dot" style="background:#38bdf8;"></span>Global Cities</span>
                </div>
                <span id="mapCursorCoords">Click anywhere on the map to inspect</span>
              </div>
            </article>
          </div>

          <!-- Core Metrics Grid -->
          <div class="kpi-grid" aria-label="Current weather and air quality metrics">
            <div class="kpi-tile">
              <span class="kpi-label">Relative Humidity</span>
              <span class="kpi-value">${cur.relative_humidity_2m ?? '--'}%</span>
              <span class="kpi-note">Moisture level affects apparent heat &amp; sweat evaporation</span>
            </div>
            <div class="kpi-tile">
              <span class="kpi-label">Wind Speed</span>
              <span class="kpi-value">${CG.utils.formatWind(cur.wind_speed_10m)}</span>
              <span class="kpi-note">Gusts up to ${CG.utils.formatWind(cur.wind_gusts_10m)}</span>
            </div>
            <div class="kpi-tile">
              <span class="kpi-label">Current Precipitation</span>
              <span class="kpi-value">${CG.utils.formatPrecip(cur.precipitation)}</span>
              <span class="kpi-note">Today's forecast total: ${Array.isArray(daily.precipitation_sum) ? CG.utils.formatPrecip(daily.precipitation_sum[0]) : '--'}</span>
            </div>
            <div class="kpi-tile">
              <span class="kpi-label">UV Index</span>
              <span class="kpi-value">${uvNow !== null ? uvNow.toFixed(1) : '--'}</span>
              <span class="kpi-note"><span class="badge ${uvCls.badge}">${uvCls.label}</span> &middot; Peak today: ${Array.isArray(daily.uv_index_max) && daily.uv_index_max[0] !== null && daily.uv_index_max[0] !== undefined ? daily.uv_index_max[0].toFixed(1) : '--'}</span>
            </div>
            <div class="kpi-tile">
              <span class="kpi-label">Air Quality (US AQI)</span>
              <span class="kpi-value">${usAqi !== null ? Math.round(usAqi) : '--'}</span>
              <span class="kpi-note"><span class="badge ${aqiCls.badge}">${aqiCls.label}</span></span>
            </div>
            <div class="kpi-tile">
              <span class="kpi-label">PM2.5 Fine Particles</span>
              <span class="kpi-value">${pm25 !== null ? `${pm25.toFixed(1)} µg/m³` : '--'}</span>
              <span class="kpi-note">WHO 24h guideline: 15 µg/m³</span>
            </div>
            <div class="kpi-tile">
              <span class="kpi-label">PM10 Coarse Particles</span>
              <span class="kpi-value">${pm10 !== null ? `${pm10.toFixed(1)} µg/m³` : '--'}</span>
              <span class="kpi-note">WHO 24h guideline: 45 µg/m³</span>
            </div>
            <div class="kpi-tile">
              <span class="kpi-label">Today's Temperature Range</span>
              <span class="kpi-value">${Array.isArray(daily.temperature_2m_min) ? `${CG.utils.formatTemp(daily.temperature_2m_min[0], 0)} / ${CG.utils.formatTemp(daily.temperature_2m_max[0], 0)}` : '--'}</span>
              <span class="kpi-note">Daily minimum / maximum</span>
            </div>
          </div>

          <!-- DHM Nepal & Live Hazard Advisories -->
          ${hazardsHtml}

          <!-- 7-Day Forecast Strip -->
          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">7-Day Weather Outlook</h2>
                <p class="card-subtitle">Daily min/max temperature, precipitation probability, and peak UV index</p>
              </div>
            </div>
            <div class="forecast-strip">
              ${forecastCardsHtml}
            </div>
          </article>

          <!-- Charts -->
          <div class="grid-2">
            <article class="card">
              <div class="card-header">
                <div>
                  <h2 class="card-title">7-Day Temperature &amp; Rain Probability</h2>
                  <p class="card-subtitle">Daily thermal spread and likelihood of precipitation</p>
                </div>
              </div>
              <div class="chart-container">
                <canvas id="dashboardForecastChart"></canvas>
              </div>
            </article>

            <article class="card">
              <div class="card-header">
                <div>
                  <h2 class="card-title">Next 24 Hours: Air Quality (AQI) &amp; UV Index</h2>
                  <p class="card-subtitle">Hourly exposure timing for outdoor planning</p>
                </div>
              </div>
              <div class="chart-container">
                <canvas id="dashboardAqiUvChart"></canvas>
              </div>
            </article>
          </div>
        </div>
      `;

      CG.mapView.renderOrUpdate(location, weather, airQuality);
      document.getElementById('mapWorldBtn')?.addEventListener('click', () => CG.mapView.setWorldView());
      document.getElementById('mapNepalBtn')?.addEventListener('click', () => CG.mapView.setNepalView());
      document.getElementById('mapCenterBtn')?.addEventListener('click', () => CG.mapView.centerActive());
      document.getElementById('mapExpandBtn')?.addEventListener('click', () => CG.mapView.toggleExpand());
      CG.charts.renderForecastTrend(weather);
      CG.charts.renderHourlyAqiUv(weather, airQuality);
    },

    _renderAlertsSection(hazards, dhmStatus) {
      const hazardCards = hazards.length
        ? hazards
            .map(
              (h) => `
              <div class="callout ${h.severity === 'high-risk' ? 'callout-danger' : 'callout-caution'}">
                <div class="callout-title">
                  <span class="badge ${h.severity === 'high-risk' ? 'badge-high-risk' : 'badge-caution'}">${h.severity === 'high-risk' ? 'High Risk' : 'Caution'}</span>
                  <span>${CG.utils.escapeHtml(h.title)}</span>
                </div>
                <p>${CG.utils.escapeHtml(h.detail)}</p>
              </div>
            `
            )
            .join('')
        : `
          <div class="callout callout-good">
            <div class="callout-title">
              <span class="badge badge-good">Normal</span>
              <span>No immediate severe weather hazards detected in live Open-Meteo telemetry</span>
            </div>
            <p>Conditions remain within standard thresholds for temperature, wind, precipitation, and air quality.</p>
          </div>
        `;

      let dhmPanel = '';
      if (dhmStatus && dhmStatus.isNepal) {
        if (dhmStatus.feedStatus === 'live' && dhmStatus.officialAlerts.length > 0) {
          dhmPanel = `
            <div class="callout callout-info">
              <div class="callout-title">🇳🇵 Official Nepal Hazard Feed (DHM / BIPAD Portal)</div>
              <div class="stack-md" style="margin-top: 0.45rem;">
                ${dhmStatus.officialAlerts
                  .map(
                    (a) => `
                    <div>
                      <strong>${CG.utils.escapeHtml(a.title)}</strong>
                      ${a.description ? `<div style="font-size:0.82rem; color: var(--text-secondary);">${CG.utils.escapeHtml(a.description.slice(0, 220))}</div>` : ''}
                    </div>
                  `
                  )
                  .join('')}
              </div>
            </div>
          `;
        } else {
          dhmPanel = `
            <div class="callout callout-info">
              <div class="callout-title">🇳🇵 DHM Nepal Official Advisories</div>
              <p>
                ${
                  dhmStatus.feedStatus === 'cors_or_unavailable'
                    ? 'Direct browser access to DHM/BIPAD public warning feeds is restricted by cross-origin policy (CORS) or temporarily unreachable, so official bulletins are not mirrored automatically here.'
                    : 'No active weather bulletins returned from the public feed.'
                }
                Verify official Nepal warnings directly at
                <a href="${CG.CONFIG.APIS.DHM_MFD}" target="_blank" rel="noopener noreferrer">DHM Meteorological Forecasting Division (dhm.gov.np/mfd)</a>,
                <a href="https://bipadportal.gov.np/" target="_blank" rel="noopener noreferrer">BIPAD Portal</a>, or call Nepal Weather Hotline <strong>1155</strong>.
              </p>
            </div>
          `;
        }
      }

      return `
        <article class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Warnings &amp; Hazard Advisories</h2>
              <p class="card-subtitle">Live model-derived threshold alerts paired with official DHM Nepal references</p>
            </div>
          </div>
          <div class="stack-md">
            ${hazardCards}
            ${dhmPanel}
          </div>
        </article>
      `;
    }
  };
})(window);
