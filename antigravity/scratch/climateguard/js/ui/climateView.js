/**
 * Climate History & Climate Change View
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  CG.climateView = {
    async loadForCurrentLocation(force = false) {
      const loc = CG.state.location;
      const locKey = CG.utils.locationKey(loc);
      if (!force && CG.state.climateHistory && CG.state.climateLocationKey === locKey) {
        this.render();
        return;
      }

      CG.state.loadingClimate = true;
      this.render();

      try {
        const analysis = await CG.climateEngine.analyzeLocation(loc);
        CG.state.climateHistory = analysis;
        CG.state.climateLocationKey = locKey;
      } catch (err) {
        CG.state.climateHistory = { error: err.message || 'Unable to retrieve 30-year archive data.' };
        CG.state.climateLocationKey = locKey;
      } finally {
        CG.state.loadingClimate = false;
        this.render();
      }
    },

    render() {
      const container = document.getElementById('climateContent');
      if (!container) return;

      const { location, climateHistory, loadingClimate } = CG.state;

      const weatherVsClimateHtml = `
        <article class="card" id="climateHeading">
          <div class="card-header">
            <div>
              <h1 class="card-title" style="font-size:1.35rem;">Climate History &amp; Climate Change</h1>
              <p class="card-subtitle">
                Understanding the difference between short-term weather and 30-year climate shifts for
                <strong>${CG.utils.escapeHtml(CG.utils.formatLocationName(location))}</strong>
              </p>
            </div>
            <button type="button" id="reloadClimateBtn" class="btn btn-secondary" ${loadingClimate ? 'disabled' : ''}>
              ${loadingClimate ? 'Analyzing 30 Years...' : 'Refresh 30-Year Archive'}
            </button>
          </div>

          <div class="grid-2">
            <div class="callout callout-info">
              <div class="callout-title">🌦️ What is Weather? (Minutes to Days)</div>
              <p>
                <strong>Weather</strong> is the day-to-day state of the atmosphere—today’s temperature, afternoon monsoon shower in Pokhara, valley fog in Kathmandu, or a sudden mountain gust in Mustang. Weather fluctuates rapidly and can be forecasted reliably up to ~1–2 weeks ahead.
              </p>
            </div>
            <div class="callout callout-caution">
              <div class="callout-title">🌍 What is Climate? (30+ Years of Patterns)</div>
              <p>
                <strong>Climate</strong> is the long-term statistical average and variability of weather over decades (typically 30 years). Studying 30-year trends reveals baseline shifts such as rising Himalayan temperatures, earlier snowmelt, or shifting monsoon rainfall intensity.
              </p>
            </div>
          </div>
        </article>
      `;

      if (loadingClimate) {
        container.innerHTML = `
          <div class="stack-lg">
            ${weatherVsClimateHtml}
            <div class="card skeleton" style="height:340px;"></div>
            <div class="card skeleton" style="height:300px;"></div>
          </div>
        `;
        this._bindEvents();
        return;
      }

      if (!climateHistory || climateHistory.error) {
        container.innerHTML = `
          <div class="stack-lg">
            ${weatherVsClimateHtml}
            <div class="card callout callout-danger">
              <div class="callout-title">Climate Archive Unavailable</div>
              <p>${CG.utils.escapeHtml(climateHistory ? climateHistory.error : 'Click Refresh 30-Year Archive to load historical climate records.')}</p>
            </div>
          </div>
        `;
        this._bindEvents();
        return;
      }

      const seasonRows = climateHistory.seasonalComparison
        .map((s) => {
          const sign = s.changePct >= 0 ? '+' : '';
          return `
            <tr>
              <td><strong>${CG.utils.escapeHtml(s.label)}</strong></td>
              <td>${Math.round(s.baselineMm)} mm</td>
              <td>${Math.round(s.recentMm)} mm</td>
              <td><span class="badge ${Math.abs(s.changePct) >= 10 ? 'badge-caution' : 'badge-info'}">${sign}${s.changePct.toFixed(1)}%</span></td>
            </tr>
          `;
        })
        .join('');

      container.innerHTML = `
        <div class="stack-lg">
          ${weatherVsClimateHtml}

          <div class="kpi-grid">
            <div class="kpi-tile">
              <span class="kpi-label">Warming Trend (${climateHistory.startYear}–${climateHistory.endYear})</span>
              <span class="kpi-value">${CG.utils.formatTempDelta(climateHistory.warmingPerDecadeC)} / decade</span>
              <span class="kpi-note">Linear regression slope over ${climateHistory.years.length} years</span>
            </div>
            <div class="kpi-tile">
              <span class="kpi-label">15-Year Temp Shift</span>
              <span class="kpi-value">${CG.utils.formatTempDelta(climateHistory.tempAnomalyC)}</span>
              <span class="kpi-note">${climateHistory.recentLabel} (${CG.utils.formatTemp(climateHistory.recentMeanTempC)}) vs ${climateHistory.baselineLabel} (${CG.utils.formatTemp(climateHistory.baselineMeanTempC)})</span>
            </div>
            <div class="kpi-tile">
              <span class="kpi-label">Warmest &amp; Coolest Years</span>
              <span class="kpi-value">${climateHistory.warmestYear.year} / ${climateHistory.coolestYear.year}</span>
              <span class="kpi-note">High: ${CG.utils.formatTemp(climateHistory.warmestYear.tempC)} &middot; Low: ${CG.utils.formatTemp(climateHistory.coolestYear.tempC)}</span>
            </div>
            <div class="kpi-tile">
              <span class="kpi-label">Annual Rainfall Shift</span>
              <span class="kpi-value">${Math.round(climateHistory.recentPrecipMm)} mm/yr</span>
              <span class="kpi-note">Baseline (${climateHistory.baselineLabel}): ${Math.round(climateHistory.baselinePrecipMm)} mm/yr</span>
            </div>
          </div>

          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">30-Year Historical Temperature Trend</h2>
                <p class="card-subtitle">Annual mean air temperature and long-term linear trend from Open-Meteo ERA5 Historical Reanalysis</p>
              </div>
            </div>
            <div class="chart-container-tall">
              <canvas id="climateTempTrendChart"></canvas>
            </div>
          </article>

          <div class="grid-2">
            <article class="card">
              <div class="card-header">
                <div>
                  <h2 class="card-title">Seasonal Rainfall Patterns</h2>
                  <p class="card-subtitle">Comparing ${climateHistory.baselineLabel} vs ${climateHistory.recentLabel} across meteorological seasons</p>
                </div>
              </div>
              <div class="chart-container">
                <canvas id="climateSeasonalRainChart"></canvas>
              </div>
            </article>

            <article class="card">
              <div class="card-header">
                <div>
                  <h2 class="card-title">Seasonal Precipitation Summary</h2>
                  <p class="card-subtitle">Average seasonal rainfall totals (mm)</p>
                </div>
              </div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Season</th>
                      <th>${climateHistory.baselineLabel}</th>
                      <th>${climateHistory.recentLabel}</th>
                      <th>Shift</th>
                    </tr>
                  </thead>
                  <tbody>${seasonRows}</tbody>
                </table>
              </div>
            </article>
          </div>
        </div>
      `;

      this._bindEvents();
      CG.charts.renderClimateCharts(climateHistory);
    },

    _bindEvents() {
      const btn = document.getElementById('reloadClimateBtn');
      if (btn) {
        btn.addEventListener('click', () => this.loadForCurrentLocation(true));
      }
    }
  };
})(window);
