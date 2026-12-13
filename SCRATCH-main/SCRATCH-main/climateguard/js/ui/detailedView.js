/**
 * Detailed Data & Interactive AI View
 * Houses all technical meteorological metrics, air quality pollutants, trace gases,
 * 12-hour precision table, visual trend charts, and interactive metric-to-AI buttons.
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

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

  CG.detailedView = {
    render() {
      const container = document.getElementById('detailedContent');
      if (!container) return;

      const { location, weather, airQuality, loadingDashboard } = CG.state;

      if (loadingDashboard && !weather) {
        container.innerHTML = `
          <div class="stack-lg">
            <div class="card skeleton" style="height: 110px;"></div>
            <div class="kpi-grid">
              <div class="kpi-tile skeleton" style="height: 100px;"></div>
              <div class="kpi-tile skeleton" style="height: 100px;"></div>
              <div class="kpi-tile skeleton" style="height: 100px;"></div>
              <div class="kpi-tile skeleton" style="height: 100px;"></div>
            </div>
          </div>
        `;
        return;
      }

      if (!weather || !weather.current) {
        container.innerHTML = `
          <div class="card">
            <h2>Waiting for live telemetry</h2>
            <p class="card-subtitle">Select any city from the World Data bar or search box above.</p>
          </div>
        `;
        return;
      }

      const cur = weather.current;
      const daily = weather.daily || {};
      const aqCur = airQuality && airQuality.current ? airQuality.current : {};
      const usAqi = aqCur.us_aqi !== null && aqCur.us_aqi !== undefined ? Number(aqCur.us_aqi) : null;
      const euAqi = aqCur.european_aqi !== null && aqCur.european_aqi !== undefined ? Number(aqCur.european_aqi) : null;
      const pm25 = aqCur.pm2_5 !== null && aqCur.pm2_5 !== undefined ? Number(aqCur.pm2_5) : null;
      const pm10 = aqCur.pm10 !== null && aqCur.pm10 !== undefined ? Number(aqCur.pm10) : null;
      const ozone = aqCur.ozone !== null && aqCur.ozone !== undefined ? Number(aqCur.ozone) : null;
      const no2 = aqCur.nitrogen_dioxide !== null && aqCur.nitrogen_dioxide !== undefined ? Number(aqCur.nitrogen_dioxide) : null;
      const so2 = aqCur.sulphur_dioxide !== null && aqCur.sulphur_dioxide !== undefined ? Number(aqCur.sulphur_dioxide) : null;
      const co = aqCur.carbon_monoxide !== null && aqCur.carbon_monoxide !== undefined ? Number(aqCur.carbon_monoxide) : null;
      const dust = aqCur.dust !== null && aqCur.dust !== undefined ? Number(aqCur.dust) : null;
      const aqiCls = CG.classifyAqi(usAqi);
      const uvNow = CG.api.resolveCurrentUv(weather, airQuality);
      const uvCls = CG.classifyUv(uvNow);
      const visibilityM = CG.api.resolveCurrentVisibility(weather);
      const elevationM = CG.utils.getElevation(location, weather);
      const healthPreview = CG.healthEngine.evaluate(weather, airQuality, CG.state.activityLevel, location);

      const startHourIdx = CG.api.resolveCurrentHourIndex(weather);
      const aqHourlyTimes = airQuality?.hourly?.time || [];
      const hourlyRowsHtml = (weather.hourly?.time || [])
        .slice(startHourIdx, startHourIdx + 12)
        .map((t, offset) => {
          const idx = startHourIdx + offset;
          const hWmo = CG.getWmoInfo(weather.hourly.weather_code?.[idx], weather.hourly.is_day?.[idx]);
          const aqIdx = aqHourlyTimes.indexOf(t);
          const hAqi = aqIdx >= 0 ? airQuality.hourly.us_aqi?.[aqIdx] : null;
          return `
            <tr>
              <td><strong>${CG.utils.formatTime(t)}</strong></td>
              <td>${hWmo.icon} ${CG.utils.escapeHtml(hWmo.label)}</td>
              <td>${CG.utils.formatTemp(weather.hourly.temperature_2m?.[idx], 1)} (${CG.utils.formatTemp(weather.hourly.apparent_temperature?.[idx], 1)})</td>
              <td>${CG.utils.formatTemp(weather.hourly.dew_point_2m?.[idx], 1)}</td>
              <td>${Math.round(weather.hourly.precipitation_probability?.[idx] || 0)}% (${CG.utils.formatPrecip(weather.hourly.precipitation?.[idx])})</td>
              <td>${CG.utils.formatWind(weather.hourly.wind_speed_10m?.[idx])} ${CG.utils.formatWindDirection(weather.hourly.wind_direction_10m?.[idx])}</td>
              <td>${weather.hourly.uv_index?.[idx] !== null && weather.hourly.uv_index?.[idx] !== undefined ? Number(weather.hourly.uv_index[idx]).toFixed(1) : '--'}</td>
              <td>${hAqi !== null && hAqi !== undefined ? Math.round(hAqi) : '--'}</td>
            </tr>
          `;
        })
        .join('');

      container.innerHTML = `
        <div class="stack-lg">
          <!-- Header Banner -->
          <section class="plain-summary-card" id="detailedHeading">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.75rem; flex-wrap:wrap;">
              <div>
                <div style="font-size:0.78rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:var(--brand-primary); margin-bottom:0.2rem;">
                  Precision Telemetry &amp; Deep-Dive Explorer
                </div>
                <h1 class="plain-summary-headline" style="font-size:1.35rem;">
                  Detailed Atmospheric &amp; Air Quality Data — ${CG.utils.escapeHtml(CG.utils.formatLocationName(location))}
                </h1>
                <p class="card-subtitle" style="margin-top:0.25rem; font-size:0.9rem;">
                  ${Number(location.latitude).toFixed(4)}°N, ${Number(location.longitude).toFixed(4)}°E
                  ${elevationM !== null ? ` &middot; ${Math.round(elevationM)} m elevation` : ''}
                  ${weather.timezone ? ` &middot; ${CG.utils.escapeHtml(weather.timezone)}` : ''}
                </p>
              </div>
              <div style="display:flex; gap:0.45rem; flex-wrap:wrap;">
                <button type="button" class="chip" data-ask-detail="Explain the dew point, barometric pressure, and visibility in ${CG.utils.escapeHtml(location.name)}">💬 Ask AI: Sky &amp; Pressure</button>
                <button type="button" class="chip" data-ask-detail="Break down PM2.5, PM10, ozone, and NO2 air quality in ${CG.utils.escapeHtml(location.name)}">💬 Ask AI: Pollutants</button>
                <button type="button" class="chip" data-ask-detail="What is the best hour to go outside today in ${CG.utils.escapeHtml(location.name)}?">💬 Ask AI: Best Hour</button>
              </div>
            </div>
          </section>

          <!-- Sky, Wind & Moisture -->
          <section class="section-group" aria-label="Sky, wind and moisture conditions">
            <div class="section-group-header">
              <div>
                <h2 class="section-group-title">Sky, Wind &amp; Moisture</h2>
                <span class="section-group-sub">Exact humidity, dew point, wind bearing, visibility, and pressure</span>
              </div>
              <button type="button" class="chip" data-ask-detail="Explain how today's humidity, dew point, and wind affect comfort in ${CG.utils.escapeHtml(location.name)}">Ask AI about these metrics &rarr;</button>
            </div>
            <div class="kpi-grid">
              <div class="kpi-tile">
                <span class="kpi-label">Humidity &amp; Dew Point</span>
                <span class="kpi-value">${cur.relative_humidity_2m ?? '--'}%</span>
                <span class="kpi-note">Dew point: <strong>${CG.utils.formatTemp(cur.dew_point_2m)}</strong> &middot; ${friendlyHumidityNote(cur.relative_humidity_2m)}</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">Wind &amp; Direction</span>
                <span class="kpi-value">${CG.utils.formatWind(cur.wind_speed_10m)}</span>
                <span class="kpi-note">${friendlyWindNote(cur.wind_speed_10m)} &middot; ${CG.utils.formatWindDirection(cur.wind_direction_10m)} &middot; Gusts ${CG.utils.formatWind(cur.wind_gusts_10m)}</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">Rain &amp; Visibility</span>
                <span class="kpi-value">${CG.utils.formatPrecip(cur.precipitation)}</span>
                <span class="kpi-note">Today: ${Array.isArray(daily.precipitation_sum) ? CG.utils.formatPrecip(daily.precipitation_sum[0]) : '--'} (${Array.isArray(daily.precipitation_probability_max) ? Math.round(daily.precipitation_probability_max[0] || 0) : 0}%) &middot; Vis ${CG.utils.formatVisibility(visibilityM)}</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">Today's Low / High &amp; Pressure</span>
                <span class="kpi-value">${Array.isArray(daily.temperature_2m_min) ? `${CG.utils.formatTemp(daily.temperature_2m_min[0], 1)} / ${CG.utils.formatTemp(daily.temperature_2m_max[0], 1)}` : '--'}</span>
                <span class="kpi-note">MSL ${CG.utils.formatPressure(cur.pressure_msl)} &middot; Surface ${CG.utils.formatPressure(cur.surface_pressure)}</span>
              </div>
            </div>
          </section>

          <!-- Air Quality & Sun Safety -->
          <section class="section-group" aria-label="Air quality and sun safety">
            <div class="section-group-header">
              <div>
                <h2 class="section-group-title">Air Quality &amp; Sun Safety</h2>
                <span class="section-group-sub">Particulate matter, trace gases, and UV radiation telemetry</span>
              </div>
              <button type="button" class="chip" data-ask-detail="How safe is the air quality right now in ${CG.utils.escapeHtml(location.name)} and when is the cleanest hour?">Ask AI about air safety &rarr;</button>
            </div>
            <div class="kpi-grid">
              <div class="kpi-tile">
                <span class="kpi-label">Air Quality (US / EU AQI)</span>
                <span class="kpi-value">${usAqi !== null ? Math.round(usAqi) : '--'}${euAqi !== null ? ` / ${Math.round(euAqi)}` : ''}</span>
                <span class="kpi-note"><span class="badge ${aqiCls.badge}">${aqiCls.label}</span> &middot; ${healthPreview?.primaryPollutant ? `Main: ${healthPreview.primaryPollutant.name}` : 'Lower is cleaner'}</span>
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

            <div class="kpi-grid">
              <div class="kpi-tile">
                <span class="kpi-label">Ozone (O₃)</span>
                <span class="kpi-value">${ozone !== null ? `${ozone.toFixed(1)} µg/m³` : '--'}</span>
                <span class="kpi-note">WHO 8-hr guide: 100 µg/m³</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">Nitrogen Dioxide (NO₂)</span>
                <span class="kpi-value">${no2 !== null ? `${no2.toFixed(1)} µg/m³` : '--'}</span>
                <span class="kpi-note">WHO 24-hr guide: 25 µg/m³</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">SO₂ &amp; Carbon Monoxide</span>
                <span class="kpi-value">${so2 !== null ? `${so2.toFixed(1)}` : '--'} / ${co !== null ? `${Math.round(co)}` : '--'}</span>
                <span class="kpi-note">SO₂ / CO in µg/m³</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">Mineral Dust</span>
                <span class="kpi-value">${dust !== null ? `${dust.toFixed(1)} µg/m³` : '--'}</span>
                <span class="kpi-note">Airborne mineral dust concentration</span>
              </div>
            </div>
          </section>

          <!-- Interactive Full-Width AI Section Right Inside Detailed Data -->
          <section id="detailedInlineChat" aria-label="Interactive Detailed Data AI"></section>

          <!-- Visual Charts -->
          <div class="grid-2">
            <article class="card">
              <div class="card-header">
                <div>
                  <h3 class="card-title">7-Day Temperature &amp; Rain Chance</h3>
                  <p class="card-subtitle">Daily max/min temperatures and rain likelihood</p>
                </div>
              </div>
              <div class="chart-container">
                <canvas id="detailedForecastChart"></canvas>
              </div>
            </article>

            <article class="card">
              <div class="card-header">
                <div>
                  <h3 class="card-title">Next 24 Hours: Air Quality &amp; Sun (UV)</h3>
                  <p class="card-subtitle">Hourly air quality and UV curve to pick safer outdoor hours</p>
                </div>
              </div>
              <div class="chart-container">
                <canvas id="detailedAqiUvChart"></canvas>
              </div>
            </article>
          </div>

          <!-- Next 12 Hours Table -->
          ${
            hourlyRowsHtml
              ? `
            <article class="card">
              <div class="card-header">
                <div>
                  <h3 class="card-title">Next 12 Hours — Hour-by-Hour Precision</h3>
                  <p class="card-subtitle">Hourly temperature, feels-like, dew point, rain probability &amp; mm, wind, UV, and US AQI</p>
                </div>
                <button type="button" class="chip" data-ask-detail="Summarize the next 12 hours forecast and tell me if it will rain in ${CG.utils.escapeHtml(location.name)}">Ask AI about next 12h &rarr;</button>
              </div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Condition</th>
                      <th>Temp (Feels)</th>
                      <th>Dew Pt</th>
                      <th>Rain % (mm)</th>
                      <th>Wind</th>
                      <th>UV</th>
                      <th>US AQI</th>
                    </tr>
                  </thead>
                  <tbody>${hourlyRowsHtml}</tbody>
                </table>
              </div>
            </article>
          `
              : ''
          }
        </div>
      `;

      container.querySelectorAll('[data-ask-detail]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const prompt = btn.dataset.askDetail;
          const chatEl = document.getElementById('detailedInlineChat');
          chatEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (prompt) CG.chatView?.submitQuery(prompt);
        });
      });

      CG.charts.renderForecastTrend(weather, 'detailedForecastChart');
      CG.charts.renderHourlyAqiUv(weather, airQuality, 'detailedAqiUvChart');
      CG.chatView?.renderInline();
    }
  };
})(window);
