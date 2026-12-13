/**
 * Vacation Destination Checker View
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});
  let searchTimer = null;

  function ensureDefaultDates() {
    if (!CG.state.vacation.arrivalDate) {
      CG.state.vacation.arrivalDate = CG.utils.isoDateOffset(1);
    }
    if (!CG.state.vacation.departureDate) {
      CG.state.vacation.departureDate = CG.utils.isoDateOffset(5);
    }
  }

  CG.vacationView = {
    render() {
      const container = document.getElementById('vacationContent');
      if (!container) return;

      ensureDefaultDates();
      const { destination, arrivalDate, departureDate, assessment, loading, error } = CG.state.vacation;

      const quickDestChips = CG.CONFIG.NEPAL_HUBS.slice(0, 5)
        .map(
          (hub) => `
          <button type="button" class="chip ${destination && destination.name === hub.name ? 'active' : ''}" data-vac-hub="${CG.utils.escapeHtml(hub.name)}">
            ${CG.utils.escapeHtml(hub.name)}
          </button>
        `
        )
        .join('');

      container.innerHTML = `
        <div class="stack-lg">
          <article class="card" id="vacationHeading">
            <div class="card-header">
              <div>
                <h1 class="card-title" style="font-size:1.35rem;">Vacation Destination Checker</h1>
                <p class="card-subtitle">
                  Evaluate any destination worldwide using our weighted suitability model (Temp 30%, Rain 25%, Air Quality 20%, UV 10%, Wind 15%) with severe-weather override.
                </p>
              </div>
              <button type="button" id="vacSyncLocBtn" class="btn btn-secondary">Use Dashboard Location</button>
            </div>
            <div class="quick-chips" style="flex-wrap:wrap;">
              <span class="quick-label" style="align-self:center;">Popular Nepal Trips:</span>
              ${quickDestChips}
            </div>
          </article>

          <div class="grid-vacation-layout">
            <!-- Left Controls -->
            <article class="card stack-md">
              <h2 class="card-title">Trip Parameters</h2>

              <div class="form-group" style="position:relative;">
                <label class="form-label" for="vacDestSearch">Destination City / Region</label>
                <input
                  type="search"
                  id="vacDestSearch"
                  class="form-input"
                  value="${CG.utils.escapeHtml(CG.utils.formatLocationName(destination))}"
                  placeholder="Search destination (e.g. Pokhara, Kyoto, Bali)..."
                  autocomplete="off"
                />
                <div id="vacSearchDropdown" class="search-dropdown hidden"></div>
              </div>

              <div class="grid-2">
                <div class="form-group">
                  <label class="form-label" for="vacArrival">Arrival Date</label>
                  <input type="date" id="vacArrival" class="form-input" value="${arrivalDate}" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="vacDeparture">Departure Date</label>
                  <input type="date" id="vacDeparture" class="form-input" value="${departureDate}" />
                </div>
              </div>

              <button type="button" id="vacEvaluateBtn" class="btn btn-primary" ${loading ? 'disabled' : ''}>
                ${loading ? 'Evaluating Destination...' : 'Evaluate Travel Suitability'}
              </button>

              <div class="callout callout-info" style="font-size:0.8rem;">
                <strong>Forecast Horizon Note:</strong> Live forecasts cover the next ${CG.CONFIG.FORECAST_WINDOW_DAYS} days
                (${CG.utils.isoDateOffset(0)} to ${CG.utils.isoDateOffset(CG.CONFIG.FORECAST_WINDOW_DAYS - 1)}).
                Dates beyond that automatically switch to <strong>5-year historical seasonal context</strong> (not a prediction of future weather).
              </div>
            </article>

            <!-- Right Results -->
            <div id="vacResultsPanel" class="stack-md">
              ${this._renderResults(assessment, loading, error)}
            </div>
          </div>
        </div>
      `;

      this._bindEvents();

      if (assessment && !loading && !error) {
        CG.charts.renderVacationChart(assessment);
      }
    },

    _renderResults(assessment, loading, error) {
      if (loading) {
        return `
          <div class="card stack-md">
            <div class="skeleton" style="height:110px;"></div>
            <div class="skeleton" style="height:240px;"></div>
          </div>
        `;
      }

      if (error) {
        return `
          <div class="card callout callout-danger">
            <div class="callout-title">Could not evaluate destination</div>
            <p>${CG.utils.escapeHtml(error)}</p>
          </div>
        `;
      }

      if (!assessment) {
        return `
          <div class="card">
            <h2 class="card-title">Ready to Assess Your Trip</h2>
            <p class="card-subtitle">Select your destination and arrival/departure dates, then click Evaluate Travel Suitability.</p>
          </div>
        `;
      }

      const ratingSlug = assessment.rating.toLowerCase();
      const ratingBadge =
        assessment.rating === 'Good'
          ? 'badge-good'
          : assessment.rating === 'Mixed'
            ? 'badge-mixed'
            : 'badge-unfavourable';

      const modeBanner =
        assessment.mode === 'historical'
          ? `
            <div class="callout callout-caution">
              <div class="callout-title">📅 Dates Outside Live Forecast Range — Historical Seasonal Context Only</div>
              <p>
                Your travel dates extend beyond the live ${CG.CONFIG.FORECAST_WINDOW_DAYS}-day forecast window.
                These figures summarize <strong>5-year historical seasonal averages (${assessment.yearsUsed.join(', ')})</strong>
                from Open-Meteo ERA5 reanalysis to illustrate typical climate patterns—<strong>they are NOT a prediction of future weather</strong>.
              </p>
            </div>
          `
          : `
            <div class="callout callout-good">
              <div class="callout-title">📡 Live Forecast Assessment (${assessment.arrivalDate} to ${assessment.departureDate})</div>
              <p>Scored directly from live Open-Meteo daily forecast and air-quality projections for your ${assessment.tripDays}-day travel window.</p>
            </div>
          `;

      const overrideBanner = assessment.severeOverride
        ? `
          <div class="callout callout-danger">
            <div class="callout-title">⚠️ Severe Weather Override Active — Rated Unfavourable</div>
            <p>
              Even if other days look mild (unadjusted weighted score: ${assessment.rawScore}/100), severe conditions detected during this period override the final rating to <strong>Unfavourable</strong>:
            </p>
            <ul style="margin:0.4rem 0 0 1.2rem; padding:0;">
              ${assessment.severeReasons.map((r) => `<li>${CG.utils.escapeHtml(r)}</li>`).join('')}
            </ul>
          </div>
        `
        : '';

      const factorsHtml = assessment.factors
        .map(
          (f) => `
          <div class="factor-row">
            <div class="factor-header">
              <span>${CG.utils.escapeHtml(f.label)} <span style="color:var(--text-muted); font-weight:500;">(Weight ${f.weight})</span></span>
              <span>${f.score} / 100</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${f.score}%; background:${f.color};"></div>
            </div>
            <div style="font-size:0.8rem; color:var(--text-secondary);">${CG.utils.escapeHtml(f.detail)}</div>
          </div>
        `
        )
        .join('');

      const rowsHtml = assessment.days
        .map(
          (d) => `
          <tr>
            <td>${CG.utils.formatDayShort(d.date)}</td>
            <td>${d.wmo.icon} ${CG.utils.escapeHtml(d.wmo.label)}</td>
            <td><strong>${CG.utils.formatTemp(d.tMax, 0)}</strong> / ${CG.utils.formatTemp(d.tMin, 0)}</td>
            <td>${d.rainProb}% (${CG.utils.formatPrecip(d.precipMm)})</td>
            <td>${d.windMax !== null ? CG.utils.formatWind(d.windMax) : '--'}</td>
            <td>${d.uvMax !== null ? d.uvMax.toFixed(1) : 'N/A'}</td>
            <td>${d.aqi !== null ? Math.round(d.aqi) : 'N/A'}</td>
          </tr>
        `
        )
        .join('');

      return `
        ${modeBanner}
        ${overrideBanner}

        <article class="card stack-md">
          <div class="score-hero">
            <div class="score-circle rating-${ratingSlug}">
              <span class="score-number">${assessment.score}</span>
              <span class="score-denom">/ 100</span>
            </div>
            <div style="flex:1; min-width:220px;">
              <div style="display:flex; align-items:center; gap:0.6rem; flex-wrap:wrap; margin-bottom:0.3rem;">
                <h2 style="font-size:1.25rem;">${CG.utils.escapeHtml(CG.utils.formatLocationName(assessment.destination))}</h2>
                <span class="badge ${ratingBadge}" style="font-size:0.84rem;">${assessment.rating}</span>
              </div>
              <p style="font-size:0.86rem; color:var(--text-secondary); margin-bottom:0.5rem;">
                ${assessment.tripDays}-day window (${assessment.arrivalDate} to ${assessment.departureDate}) &middot;
                Source: ${assessment.mode === 'forecast' ? 'Live Forecast' : '5-Year Historical Seasonal Context'}
              </p>
              <ul style="margin:0 0 0 1.15rem; padding:0; font-size:0.86rem; color:var(--text-primary);">
                ${assessment.reasons.map((r) => `<li style="margin-bottom:0.2rem;">${CG.utils.escapeHtml(r)}</li>`).join('')}
              </ul>
            </div>
          </div>

          <div class="callout" style="font-size:0.81rem; color:var(--text-secondary);">
            <strong>Important Safety Disclaimer:</strong> ${CG.utils.escapeHtml(assessment.disclaimer)}
          </div>
        </article>

        <article class="card stack-md">
          <h3 class="card-title">Weighted Factor Breakdown</h3>
          <div class="stack-md">
            ${factorsHtml}
          </div>
        </article>

        <article class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${assessment.mode === 'forecast' ? 'Trip Weather Outlook' : 'Historical Seasonal Daily Profile'}</h3>
              <p class="card-subtitle">Daily temperatures and precipitation across your selected dates</p>
            </div>
          </div>
          <div class="chart-container">
            <canvas id="vacationTrendChart"></canvas>
          </div>
        </article>

        <article class="card">
          <h3 class="card-title" style="margin-bottom:0.75rem;">Day-by-Day ${assessment.mode === 'forecast' ? 'Forecast' : 'Historical Averages'}</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Condition</th>
                  <th>High / Low</th>
                  <th>${assessment.mode === 'forecast' ? 'Rain Prob (Total)' : 'Wet Day % (Mean)'}</th>
                  <th>Max Wind</th>
                  <th>Peak UV</th>
                  <th>Peak US AQI</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </article>
      `;
    },

    _bindEvents() {
      const searchInput = document.getElementById('vacDestSearch');
      const dropdown = document.getElementById('vacSearchDropdown');
      const arrivalEl = document.getElementById('vacArrival');
      const departureEl = document.getElementById('vacDeparture');
      const evalBtn = document.getElementById('vacEvaluateBtn');
      const syncBtn = document.getElementById('vacSyncLocBtn');

      document.querySelectorAll('[data-vac-hub]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const hub = CG.CONFIG.NEPAL_HUBS.find((h) => h.name === btn.dataset.vacHub);
          if (hub) {
            CG.state.vacation.destination = { ...hub };
            this.runEvaluation();
          }
        });
      });

      if (syncBtn) {
        syncBtn.addEventListener('click', () => {
          CG.state.vacation.destination = { ...CG.state.location };
          this.runEvaluation();
        });
      }

      if (arrivalEl) {
        arrivalEl.addEventListener('change', (e) => {
          CG.state.vacation.arrivalDate = e.target.value;
          if (CG.state.vacation.departureDate < e.target.value) {
            CG.state.vacation.departureDate = e.target.value;
            if (departureEl) departureEl.value = e.target.value;
          }
        });
      }

      if (departureEl) {
        departureEl.addEventListener('change', (e) => {
          CG.state.vacation.departureDate = e.target.value;
        });
      }

      if (evalBtn) {
        evalBtn.addEventListener('click', () => {
          this.runEvaluation();
        });
      }

      if (searchInput && dropdown) {
        searchInput.addEventListener('input', (e) => {
          const q = e.target.value.trim();
          clearTimeout(searchTimer);
          if (q.length < 2) {
            dropdown.classList.add('hidden');
            return;
          }
          searchTimer = setTimeout(async () => {
            try {
              const results = await CG.api.searchLocations(q);
              if (!results.length) {
                dropdown.innerHTML = `<div class="search-item"><span class="search-item-sub">No matching destinations found.</span></div>`;
              } else {
                dropdown.innerHTML = results
                  .map(
                    (loc, idx) => `
                    <button type="button" class="search-item" data-vac-idx="${idx}">
                      <div>
                        <div class="search-item-main">${CG.utils.escapeHtml(loc.name)}</div>
                        <div class="search-item-sub">${CG.utils.escapeHtml([loc.admin1, loc.country].filter(Boolean).join(', '))}</div>
                      </div>
                      <span class="search-item-meta">${loc.elevation ? `${Math.round(loc.elevation)} m` : ''}</span>
                    </button>
                  `
                  )
                  .join('');
                dropdown.querySelectorAll('[data-vac-idx]').forEach((itemBtn) => {
                  itemBtn.addEventListener('click', () => {
                    const chosen = results[Number(itemBtn.dataset.vacIdx)];
                    if (chosen) {
                      CG.state.vacation.destination = chosen;
                      searchInput.value = CG.utils.formatLocationName(chosen);
                      dropdown.classList.add('hidden');
                      this.runEvaluation();
                    }
                  });
                });
              }
              dropdown.classList.remove('hidden');
            } catch (_) {
              dropdown.classList.add('hidden');
            }
          }, 280);
        });
      }
    },

    async runEvaluation() {
      ensureDefaultDates();
      CG.state.vacation.loading = true;
      CG.state.vacation.error = null;
      this.render();

      try {
        const result = await CG.vacationScorer.evaluateDestination(
          CG.state.vacation.destination,
          CG.state.vacation.arrivalDate,
          CG.state.vacation.departureDate
        );
        CG.state.vacation.assessment = result;
      } catch (err) {
        CG.state.vacation.error = err.message || 'Failed to evaluate vacation suitability.';
      } finally {
        CG.state.vacation.loading = false;
        this.render();
      }
    }
  };
})(window);
