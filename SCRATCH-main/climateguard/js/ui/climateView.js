/**
 * Climate History & Climate Change View (Friendly Plain-English + Detailed Mode)
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  function buildClimateStory(data) {
    const warmingDir =
      data.tempAnomalyC >= 0.25 ? 'noticeably warmer' :
      data.tempAnomalyC <= -0.25 ? 'slightly cooler' : 'fairly steady in temperature';

    const rainDiff = data.recentPrecipMm - data.baselinePrecipMm;
    const rainDir =
      rainDiff >= 50 ? 'wetter overall' :
      rainDiff <= -50 ? 'drier overall' : 'similar in total yearly rainfall';

    return `In simple terms: over the past 30 years (${data.startYear}–${data.endYear}), ${data.location.name} has become ${warmingDir} (${CG.utils.formatTempDelta(data.tempAnomalyC)} comparing recent 15 years vs. the earlier 15 years) and ${rainDir}.`;
  }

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

      const { location, climateHistory, loadingClimate, uiMode } = CG.state;
      const isDetailed = uiMode === 'detailed';

      const weatherVsClimateHtml = `
        <article class="card" id="climateHeading">
          <div class="card-header">
            <div>
              <h1 class="card-title" style="font-size:1.35rem;">Climate Over Time</h1>
              <p class="card-subtitle">
                Easy-to-read 30-year weather &amp; climate story for <strong>${CG.utils.escapeHtml(CG.utils.formatLocationName(location))}</strong>
              </p>
            </div>
            <button type="button" id="reloadClimateBtn" class="btn btn-secondary" ${loadingClimate ? 'disabled' : ''}>
              ${loadingClimate ? 'Loading 30 Years...' : 'Refresh 30-Year Data'}
            </button>
          </div>

          <div class="callout callout-info" style="margin-bottom:0.9rem;">
            <strong>Easy Rule of Thumb:</strong> <em>Weather</em> is what outfit you pick today; <em>Climate</em> is every outfit in your closet across the whole year.
          </div>

          <div class="grid-2">
            <div class="callout callout-good">
              <div class="callout-title">🌦️ Weather (Hours to Days)</div>
              <p>
                Short-term ups and downs—like a sudden rain shower in Pokhara or chilly morning fog in Kathmandu. Weather changes fast and can only be forecasted ~1–2 weeks ahead.
              </p>
            </div>
            <div class="callout callout-caution">
              <div class="callout-title">🌍 Climate (30+ Years of Patterns)</div>
              <p>
                The long-term average over decades. Looking at 30 years shows bigger trends, such as warmer summers, milder winters, or shifting monsoon rain seasons.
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
              <p>${CG.utils.escapeHtml(climateHistory ? climateHistory.error : 'Click Refresh 30-Year Data to load historical records.')}</p>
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

      const decadeRows = (climateHistory.decades || [])
        .map(
          (dec) => `
            <tr>
              <td><strong>${CG.utils.escapeHtml(dec.label)}</strong></td>
              <td>${CG.utils.formatTemp(dec.meanTempC, 2)}</td>
              <td>${Math.round(dec.meanPrecipMm)} mm/yr</td>
            </tr>
          `
        )
        .join('');

      const ciText = climateHistory.warmingCi95PerDecadeC !== undefined
        ? `±${(CG.state.unit === 'F' ? climateHistory.warmingCi95PerDecadeC * 1.8 : climateHistory.warmingCi95PerDecadeC).toFixed(2)}°${CG.state.unit}`
        : '';

      container.innerHTML = `
        <div class="stack-lg">
          ${weatherVsClimateHtml}

          <section class="plain-summary-card">
            <div style="font-size:0.76rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:var(--brand-primary);">
              30-Year Story in Plain English (${climateHistory.validObservationDays ? climateHistory.validObservationDays.toLocaleString() : '10,950+'} daily records)
            </div>
            <p class="plain-summary-headline">${CG.utils.escapeHtml(buildClimateStory(climateHistory))}</p>
          </section>

          <div class="kpi-grid">
            <div class="kpi-tile">
              <span class="kpi-label">Warming Pace (95% CI)</span>
              <span class="kpi-value">${CG.utils.formatTempDelta(climateHistory.warmingPerDecadeC)} / 10 yrs</span>
              <span class="kpi-note">${ciText ? `${ciText} · R² = ${climateHistory.rSquared.toFixed(2)}` : 'Average temperature rise per decade'}</span>
            </div>
            <div class="kpi-tile">
              <span class="kpi-label">Day vs. Night Trend</span>
              <span class="kpi-value">${CG.utils.formatTempDelta(climateHistory.tmaxWarmingPerDecadeC)} / ${CG.utils.formatTempDelta(climateHistory.tminWarmingPerDecadeC)}</span>
              <span class="kpi-note">Daytime highs (Tmax) vs. night lows (Tmin) per decade</span>
            </div>
            <div class="kpi-tile">
              <span class="kpi-label">Recent vs. Earlier 15 Years</span>
              <span class="kpi-value">${CG.utils.formatTempDelta(climateHistory.tempAnomalyC)}</span>
              <span class="kpi-note">${CG.utils.formatTemp(climateHistory.recentMeanTempC, 2)} recently vs ${CG.utils.formatTemp(climateHistory.baselineMeanTempC, 2)} earlier</span>
            </div>
            <div class="kpi-tile">
              <span class="kpi-label">Warmest &amp; Coolest Year</span>
              <span class="kpi-value">${climateHistory.warmestYear.year} / ${climateHistory.coolestYear.year}</span>
              <span class="kpi-note">Warmest: ${CG.utils.formatTemp(climateHistory.warmestYear.tempC, 2)} &middot; Coolest: ${CG.utils.formatTemp(climateHistory.coolestYear.tempC, 2)}</span>
            </div>
          </div>

          ${
            climateHistory.extremes
              ? `
            <div class="kpi-grid">
              <div class="kpi-tile">
                <span class="kpi-label">Hot Days (≥30°C / 86°F)</span>
                <span class="kpi-value">${climateHistory.extremes.hotDaysRecent.toFixed(1)} days/yr</span>
                <span class="kpi-note">Earlier 15-yr baseline: ${climateHistory.extremes.hotDaysBaseline.toFixed(1)} days/yr</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">Frost Days (≤0°C / 32°F)</span>
                <span class="kpi-value">${climateHistory.extremes.frostDaysRecent.toFixed(1)} days/yr</span>
                <span class="kpi-note">Earlier 15-yr baseline: ${climateHistory.extremes.frostDaysBaseline.toFixed(1)} days/yr</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">Heavy Rain Days (≥20 mm)</span>
                <span class="kpi-value">${climateHistory.extremes.heavyRainDaysRecent.toFixed(1)} days/yr</span>
                <span class="kpi-note">Earlier 15-yr baseline: ${climateHistory.extremes.heavyRainDaysBaseline.toFixed(1)} days/yr</span>
              </div>
              <div class="kpi-tile">
                <span class="kpi-label">Yearly Rainfall Now</span>
                <span class="kpi-value">${Math.round(climateHistory.recentPrecipMm)} mm/yr</span>
                <span class="kpi-note">Earlier average (${climateHistory.baselineLabel}): ${Math.round(climateHistory.baselinePrecipMm)} mm/yr</span>
              </div>
            </div>
          `
              : ''
          }

          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">30-Year Temperature Trend</h2>
                <p class="card-subtitle">Blue = annual mean &middot; Teal = 5-year rolling mean &middot; Red dashed = OLS linear trend</p>
              </div>
            </div>
            <div class="chart-container-tall">
              <canvas id="climateTempTrendChart"></canvas>
            </div>
          </article>

          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Seasonal Rain Comparison</h2>
                <p class="card-subtitle">How rain across Winter, Spring/Pre-Monsoon, Monsoon, and Autumn changed between ${climateHistory.baselineLabel} and ${climateHistory.recentLabel}</p>
              </div>
            </div>
            <div class="chart-container">
              <canvas id="climateSeasonalRainChart"></canvas>
            </div>
          </article>

          <details class="friendly-details" ${isDetailed ? 'open' : ''}>
            <summary>📋 View Decadal &amp; Seasonal Rainfall Precision Tables</summary>
            <div class="friendly-details-body stack-md">
              ${
                decadeRows
                  ? `
                <div class="table-wrap">
                  <table class="data-table">
                    <thead>
                      <tr>
                        <th>Decade Window</th>
                        <th>Mean Annual Temp</th>
                        <th>Mean Annual Precipitation</th>
                      </tr>
                    </thead>
                    <tbody>${decadeRows}</tbody>
                  </table>
                </div>
              `
                  : ''
              }
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Season</th>
                      <th>${climateHistory.baselineLabel}</th>
                      <th>${climateHistory.recentLabel}</th>
                      <th>Change</th>
                    </tr>
                  </thead>
                  <tbody>${seasonRows}</tbody>
                </table>
              </div>
            </div>
          </details>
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
