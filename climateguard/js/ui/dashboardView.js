/**
 * Home Dashboard View Renderer (Friendly Plain-English + Detailed Mode)
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  function buildPlainSummary(cur, daily, uvNow, usAqi, wmo, locationName) {
    const t = Number(cur.temperature_2m);
    const feels = Number(cur.apparent_temperature);
    const rainProbToday = Array.isArray(daily.precipitation_probability_max) ? Number(daily.precipitation_probability_max[0] || 0) : 0;
    const wind = Number(cur.wind_speed_10m || 0);

    const tempWord =
      feels >= 33 ? 'very hot' :
      feels >= 26 ? 'warm' :
      feels >= 17 ? 'comfortable and mild' :
      feels >= 8 ? 'cool' : 'cold';

    const airWord =
      usAqi === null ? '' :
      usAqi <= 50 ? 'Air quality is clean.' :
      usAqi <= 100 ? 'Air quality is moderate (acceptable for most people).' :
      'Air is polluted — sensitive groups should take it easy outdoors.';

    const rainWord =
      Number(cur.precipitation || 0) > 0 || rainProbToday >= 55
        ? 'Keep an umbrella or rain jacket handy.'
        : 'Little to no rain expected today.';

    const headline = `Right now in ${locationName}: ${tempWord} (${wmo.label.toLowerCase()}). ${rainWord} ${airWord}`.trim();

    const pills = [];
    if (feels <= 8) pills.push('🧥 Wear warm layers / coat');
    else if (feels <= 17) pills.push('🧶 Light sweater or jacket');
    else if (feels >= 30) pills.push('👕 Loose, breathable clothes');
    else pills.push('👕 Comfortable everyday wear');

    if (Number(cur.precipitation || 0) > 0 || rainProbToday >= 45) {
      pills.push('☔ Carry an umbrella');
    } else {
      pills.push('🌤️ Dry conditions');
    }

    if (uvNow !== null && uvNow >= 6) pills.push('🧴 Sunscreen & sunglasses');
    else if (uvNow !== null && uvNow >= 3) pills.push('🕶️ Sunglasses recommended');

    if (usAqi !== null && usAqi >= 151) pills.push('😷 Wear N95 mask outdoors');
    else if (usAqi !== null && usAqi >= 101) pills.push('🫁 Sensitive groups: pace exertion');
    else if (usAqi !== null && usAqi <= 50) pills.push('🌿 Clean fresh air');

    if (wind >= 35) pills.push('💨 Windy — hold hats & gear');

    return { headline, pills };
  }

  function friendlyHumidityNote(h) {
    if (h === null || h === undefined) return 'Moisture in the air';
    if (h < 30) return 'Dry air — keep sipping water';
    if (h <= 65) return 'Comfortable air moisture';
    return 'Humid / muggy feel';
  }

  function friendlyWindNote(kmh) {
    if (kmh < 12) return 'Calm to light breeze';
    if (kmh < 25) return 'Gentle noticeable breeze';
    if (kmh < 40) return 'Breezy — cool wind chill';
    return 'Strong wind — take care outdoors';
  }

  function friendlyPmNote(val, threshold, label) {
    if (val === null) return `${label} reading unavailable`;
    return val <= threshold ? `Safe level (within WHO ${threshold} µg/m³ guide)` : `Above WHO ${threshold} µg/m³ guide`;
  }

  CG.dashboardView = {
    render() {
      const container = document.getElementById('dashboardContent');
      if (!container) return;

      CG.mapView.destroyForDomReset();

      const { location, weather, airQuality, dhmStatus, lastUpdated, loadingDashboard, uiMode } = CG.state;
      const isDetailed = uiMode === 'detailed';

      if (loadingDashboard && !weather) {
        container.innerHTML = `
          <div class="stack-lg">
            <div class="card skeleton" style="height: 110px;"></div>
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
      const plain = buildPlainSummary(cur, daily, uvNow, usAqi, wmo, location.name);

      const elevText = location.elevation ? ` &middot; ${Math.round(location.elevation)} m elevation` : '';
      const updatedText = lastUpdated ? `Updated ${new Date(lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '';

      const forecastCardsHtml = (daily.time || [])
        .slice(0, 7)
        .map((dateStr, idx) => {
          const dayWmo = CG.getWmoInfo(daily.weather_code[idx], 1);
          const tMax = daily.temperature_2m_max[idx];
          const tMin = daily.temperature_2m_min[idx];
          const rainProb = daily.precipitation_probability_max[idx];
          const uvMax = daily.uv_index_max[idx];
          const windMax = Array.isArray(daily.wind_speed_10m_max) ? daily.wind_speed_10m_max[idx] : null;
          return `
            <div class="forecast-day ${idx === 0 ? 'today' : ''}">
              <div class="forecast-day-name">${idx === 0 ? 'Today' : CG.utils.formatDayShort(dateStr)}</div>
              <div class="forecast-day-icon" title="${CG.utils.escapeHtml(dayWmo.label)}">${dayWmo.icon}</div>
              <div class="forecast-temps">
                <span>${CG.utils.formatTemp(tMax, 0)}</span>
                <span class="low">${CG.utils.formatTemp(tMin, 0)}</span>
              </div>
              <div class="forecast-desc">${CG.utils.escapeHtml(dayWmo.label)}</div>
              <div class="forecast-stats">
                <div class="forecast-stat-row">
                  <span>💧 Rain</span>
                  <strong>${rainProb !== null && rainProb !== undefined ? Math.round(rainProb) : 0}%</strong>
                </div>
                <div class="forecast-stat-row">
                  <span>☀️ Max UV</span>
                  <strong>${uvMax !== null && uvMax !== undefined ? uvMax.toFixed(1) : '--'}</strong>
                </div>
                <div class="forecast-stat-row">
                  <span>💨 Wind</span>
                  <strong>${windMax !== null && windMax !== undefined ? CG.utils.formatWind(windMax) : '--'}</strong>
                </div>
              </div>
            </div>
          `;
        })
        .join('');

      const hazardsHtml = this._renderAlertsSection(hazards, dhmStatus, isDetailed);

      container.innerHTML = `
        <div class="stack-lg">
          <!-- Friendly Quick-Answer Banner -->
          <section class="plain-summary-card" aria-label="Plain English weather summary">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.75rem; flex-wrap:wrap;">
              <div>
                <div style="font-size:0.76rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:var(--brand-primary); margin-bottom:0.2rem;">
                  Quick Takeaway
                </div>
                <p class="plain-summary-headline">${CG.utils.escapeHtml(plain.headline)}</p>
              </div>
              <button type="button" class="btn btn-secondary" id="askAiFromDashBtn">💬 Ask AI About ${CG.utils.escapeHtml(location.name)}</button>
            </div>
            <div class="quick-checklist">
              ${plain.pills.map((p) => `<span class="checklist-pill">${CG.utils.escapeHtml(p)}</span>`).join('')}
            </div>
          </section>

          <!-- 3-Question Friendly Navigator -->
          <div class="guide-grid" aria-label="What would you like to check?">
            <button type="button" class="guide-btn" id="guideForecastBtn">
              <strong>1. 7-Day Weather &amp; Air</strong>
              <span>See temperatures, rain chances, sunrise/sunset &amp; air quality below.</span>
            </button>
            <button type="button" class="guide-btn" id="guideHealthBtn">
              <strong>2. Can I Go Outside Safely?</strong>
              <span>Get simple hydration, sun &amp; breathing tips tailored to today.</span>
            </button>
            <button type="button" class="guide-btn" id="guideTripBtn">
              <strong>3. Should I Visit a Destination?</strong>
              <span>Check if your travel dates have good weather or storm risks.</span>
            </button>
          </div>

          <!-- Hero + Interactive Map -->
          <div class="grid-dashboard-main">
            <article class="card hero-weather" id="dashboardHeading">
              <div class="hero-top">
                <div>
                  <span class="badge" style="background: rgba(255,255,255,0.18); color: #fff; margin-bottom: 0.45rem;">
                    Live Weather Right Now
                  </span>
                  <h1>${CG.utils.escapeHtml(CG.utils.formatLocationName(location))}</h1>
                  <div class="hero-location-meta">
                    ${isDetailed ? `${Number(location.latitude).toFixed(3)}°N, ${Number(location.longitude).toFixed(3)}°E` : 'Live local conditions'}${elevText}
                    ${updatedText ? ` &middot; ${updatedText}` : ''}
                  </div>
                </div>
                <div style="text-align: right;">
                  <span class="badge ${aqiCls.badge}" style="background: rgba(255,255,255,0.92);">
                    Air: ${aqiCls.label}${usAqi !== null ? ` (${Math.round(usAqi)})` : ''}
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
                    Clouds ${cur.cloud_cover ?? '--'}%
                  </div>
                </div>
              </div>

              <div class="hero-sun-strip">
                <div>🌅 Sunrise: <strong>${sunrise}</strong></div>
                <div>🌇 Sunset: <strong>${sunset}</strong></div>
                <div>💨 Wind: <strong>${CG.utils.formatWind(cur.wind_speed_10m)}</strong></div>
                <div>🌧️ Rain now: <strong>${CG.utils.formatPrecip(cur.precipitation)}</strong></div>
              </div>
            </article>

            <article class="card">
              <div class="card-header" style="flex-wrap:wrap;">
                <div>
                  <h2 class="card-title">Interactive World &amp; Nepal Map</h2>
                  <p class="card-subtitle">Tap any city dot or anywhere on the map to check weather there.</p>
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
                <span id="mapCursorCoords">Tap anywhere on the map to check</span>
              </div>
            </article>
          </div>

          <!-- ClimateGuard AI Chatbot (Prominent Inline Position) -->
          <section id="dashboardInlineChat" aria-label="ClimateGuard AI Chatbot"></section>

          <!-- 7-Day Forecast Strip (Elongated) -->
          <article class="card" id="sevenDaySection">
            <div class="card-header">
              <div>
                <h2 class="card-title">Next 7 Days at a Glance</h2>
                <p class="card-subtitle">Daily high &amp; low temperatures, chance of rain, sun strength (UV), and wind</p>
              </div>
            </div>
            <div class="forecast-strip">
              ${forecastCardsHtml}
            </div>
          </article>

          <!-- Organized Plain-English Metric Groups (Moved Down Below AI & Forecast) -->
          <section class="section-group" aria-label="Sky, wind and moisture conditions">
            <div class="section-group-header">
              <h2 class="section-group-title">Sky, Wind &amp; Moisture</h2>
              <span class="section-group-sub">How the air feels and what to expect outside today</span>
            </div>
            <div class="kpi-grid">
              <div class="kpi-tile">
                <span class="kpi-label">Humidity (Moisture)</span>
                <span class="kpi-value">${cur.relative_humidity_2m ?? '--'}%</span>
                <span class="kpi-note">${friendlyHumidityNote(cur.relative_humidity_2m)}</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">Wind Speed</span>
                <span class="kpi-value">${CG.utils.formatWind(cur.wind_speed_10m)}</span>
                <span class="kpi-note">${friendlyWindNote(cur.wind_speed_10m)} (gusts ${CG.utils.formatWind(cur.wind_gusts_10m)})</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">Rain / Precipitation</span>
                <span class="kpi-value">${CG.utils.formatPrecip(cur.precipitation)}</span>
                <span class="kpi-note">Expected today: ${Array.isArray(daily.precipitation_sum) ? CG.utils.formatPrecip(daily.precipitation_sum[0]) : '--'}</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">Today's Low / High</span>
                <span class="kpi-value">${Array.isArray(daily.temperature_2m_min) ? `${CG.utils.formatTemp(daily.temperature_2m_min[0], 0)} / ${CG.utils.formatTemp(daily.temperature_2m_max[0], 0)}` : '--'}</span>
                <span class="kpi-note">Coolest &amp; warmest points today</span>
              </div>
            </div>
          </section>

          <section class="section-group" aria-label="Air quality and sun safety">
            <div class="section-group-header">
              <h2 class="section-group-title">Air Quality &amp; Sun Safety</h2>
              <span class="section-group-sub">Cleanliness of the air you breathe and UV sun intensity</span>
            </div>
            <div class="kpi-grid">
              <div class="kpi-tile">
                <span class="kpi-label">Air Quality (US AQI)</span>
                <span class="kpi-value">${usAqi !== null ? Math.round(usAqi) : '--'}</span>
                <span class="kpi-note"><span class="badge ${aqiCls.badge}">${aqiCls.label}</span> &middot; Lower is cleaner</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">Fine Dust (PM2.5)</span>
                <span class="kpi-value">${pm25 !== null ? `${pm25.toFixed(1)} µg/m³` : '--'}</span>
                <span class="kpi-note">${friendlyPmNote(pm25, 15, 'Fine dust')}</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">Coarse Dust (PM10)</span>
                <span class="kpi-value">${pm10 !== null ? `${pm10.toFixed(1)} µg/m³` : '--'}</span>
                <span class="kpi-note">${friendlyPmNote(pm10, 45, 'Coarse dust')}</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">Sun Strength (UV)</span>
                <span class="kpi-value">${uvNow !== null ? uvNow.toFixed(1) : '--'}</span>
                <span class="kpi-note"><span class="badge ${uvCls.badge}">${uvCls.label}</span> &middot; Peak today: ${Array.isArray(daily.uv_index_max) && daily.uv_index_max[0] !== null && daily.uv_index_max[0] !== undefined ? daily.uv_index_max[0].toFixed(1) : '--'}</span>
              </div>
            </div>
          </section>

          <!-- Warnings & Advisories -->
          ${hazardsHtml}

          <!-- Collapsible Visual Graphs -->
          <details class="friendly-details" ${isDetailed ? 'open' : ''} id="dashboardChartsDetails">
            <summary>📊 Weather &amp; Air Quality Graphs (7-Day Trend &amp; Next 24 Hours)</summary>
            <div class="friendly-details-body grid-2">
              <article class="card">
                <div class="card-header">
                  <div>
                    <h3 class="card-title">7-Day Temperature &amp; Rain Chance</h3>
                    <p class="card-subtitle">Warmest/coolest temperatures and rain likelihood</p>
                  </div>
                </div>
                <div class="chart-container">
                  <canvas id="dashboardForecastChart"></canvas>
                </div>
              </article>

              <article class="card">
                <div class="card-header">
                  <div>
                    <h3 class="card-title">Next 24 Hours: Air Quality &amp; Sun (UV)</h3>
                    <p class="card-subtitle">Pick the cleanest, coolest hours to go outside</p>
                  </div>
                </div>
                <div class="chart-container">
                  <canvas id="dashboardAqiUvChart"></canvas>
                </div>
              </article>
            </div>
          </details>
        </div>
      `;

      CG.mapView.renderOrUpdate(location, weather, airQuality);
      CG.chatView?.renderInline();
      document.getElementById('mapWorldBtn')?.addEventListener('click', () => CG.mapView.setWorldView());
      document.getElementById('mapNepalBtn')?.addEventListener('click', () => CG.mapView.setNepalView());
      document.getElementById('mapCenterBtn')?.addEventListener('click', () => CG.mapView.centerActive());
      document.getElementById('mapExpandBtn')?.addEventListener('click', () => CG.mapView.toggleExpand());

      document.getElementById('guideForecastBtn')?.addEventListener('click', () => {
        document.getElementById('sevenDaySection')?.scrollIntoView({ behavior: 'smooth' });
      });
      document.getElementById('guideHealthBtn')?.addEventListener('click', () => CG.switchTab('health'));
      document.getElementById('guideTripBtn')?.addEventListener('click', () => CG.switchTab('vacation'));
      document.getElementById('askAiFromDashBtn')?.addEventListener('click', () => CG.chatView?.toggle(true));

      const chartsDetails = document.getElementById('dashboardChartsDetails');
      if (isDetailed) {
        CG.charts.renderForecastTrend(weather);
        CG.charts.renderHourlyAqiUv(weather, airQuality);
      } else if (chartsDetails) {
        chartsDetails.addEventListener('toggle', () => {
          if (chartsDetails.open) {
            CG.charts.renderForecastTrend(weather);
            CG.charts.renderHourlyAqiUv(weather, airQuality);
          }
        });
      }
    },

    _renderAlertsSection(hazards, dhmStatus, isDetailed) {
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
              <span class="badge badge-good">All Clear</span>
              <span>No severe weather alerts right now</span>
            </div>
            <p>Temperature, wind, rain, and air levels look safe for normal daily routines.</p>
          </div>
        `;

      let dhmPanel = '';
      if (dhmStatus && dhmStatus.isNepal) {
        if (dhmStatus.feedStatus === 'live' && dhmStatus.officialAlerts.length > 0) {
          dhmPanel = `
            <div class="callout callout-info">
              <div class="callout-title">🇳🇵 Official Nepal Weather Bulletins (DHM / BIPAD)</div>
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
        } else if (isDetailed || hazards.length > 0) {
          dhmPanel = `
            <div class="callout callout-info">
              <div class="callout-title">🇳🇵 Official Nepal Forecasts (DHM)</div>
              <p>
                For official Nepal government warnings, check
                <a href="${CG.CONFIG.APIS.DHM_MFD}" target="_blank" rel="noopener noreferrer">DHM Nepal (dhm.gov.np/mfd)</a>,
                <a href="https://bipadportal.gov.np/" target="_blank" rel="noopener noreferrer">BIPAD Portal</a>, or call toll-free <strong>1155</strong>.
              </p>
            </div>
          `;
        }
      }

      return `
        <article class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Safety &amp; Weather Alerts</h2>
              <p class="card-subtitle">Automatic checks for storms, strong winds, extreme heat, and unhealthy air</p>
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
