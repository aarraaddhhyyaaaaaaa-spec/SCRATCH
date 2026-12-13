/**
 * Vacation Destination Checker View (Friendly Plain-English + Detailed Mode)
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

  function friendlyTravelHeadline(assessment) {
    if (assessment.severeOverride) {
      return `Hold on — severe weather risks detected for ${assessment.destination.name} during these dates.`;
    }
    if (assessment.rating === 'Good') {
      return `Great travel window! Conditions in ${assessment.destination.name} look comfortable overall.`;
    }
    if (assessment.rating === 'Mixed') {
      return `Mixed weather ahead — ${assessment.destination.name} is visitable, just pack for a few compromises.`;
    }
    return `Challenging weather expected — consider adjusting your dates or packing extra protection.`;
  }

  CG.vacationView = {
    render() {
      const container = document.getElementById('vacationContent');
      if (!container) return;

      ensureDefaultDates();
      const { destination, arrivalDate, departureDate, assessment, loading, error } = CG.state.vacation;
      const isDetailed = CG.state.uiMode === 'detailed';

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
          <section class="plain-summary-card" id="vacationHeading">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.75rem; flex-wrap:wrap;">
              <div>
                <div style="font-size:0.76rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:var(--brand-primary); margin-bottom:0.2rem;">
                  Trip Suitability Checker
                </div>
                <h1 class="plain-summary-headline" style="font-size:1.28rem;">
                  Is your destination a good place to visit on your travel dates?
                </h1>
                <p class="card-subtitle" style="margin-top:0.25rem;">
                  Pick any city and dates below. We score comfort across temperature, rain, air quality, sun (UV), and wind—and warn you if severe weather is expected.
                </p>
              </div>
              <button type="button" id="vacSyncLocBtn" class="btn btn-secondary">Use My Current City</button>
            </div>
            <div class="quick-chips" style="flex-wrap:wrap;">
              <span class="quick-label" style="align-self:center;">Popular Nepal Trips:</span>
              ${quickDestChips}
            </div>
          </section>

          <div class="grid-vacation-layout">
            <!-- Left Controls -->
            <article class="card stack-md">
              <h2 class="card-title">Where &amp; When?</h2>

              <div class="form-group" style="position:relative;">
                <label class="form-label" for="vacDestSearch">1. Choose Destination</label>
                <input
                  type="search"
                  id="vacDestSearch"
                  class="form-input"
                  value="${CG.utils.escapeHtml(CG.utils.formatLocationName(destination))}"
                  placeholder="Type a city (e.g. Pokhara, Kyoto, Bali)..."
                  autocomplete="off"
                />
                <div id="vacSearchDropdown" class="search-dropdown hidden"></div>
              </div>

              <div class="form-group">
                <span class="form-label">2. Quick Date Presets</span>
                <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
                  <button type="button" class="chip" id="vacPresetWeekend">This Weekend</button>
                  <button type="button" class="chip" id="vacPreset5Days">Next 5 Days</button>
                  <button type="button" class="chip" id="vacPresetNextMonth">Next Month (History)</button>
                </div>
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
                ${loading ? 'Checking Destination...' : 'Check My Trip'}
              </button>

              <div class="callout callout-info" style="font-size:0.8rem;">
                <strong>How dates work:</strong> Trips within the next ${CG.CONFIG.FORECAST_WINDOW_DAYS} days use live forecasts. Farther dates automatically show past 5-year seasonal averages as helpful context (not a prediction).
              </div>
            </article>

            <!-- Right Results -->
            <div id="vacResultsPanel" class="stack-md">
              ${this._renderResults(assessment, loading, error, isDetailed)}
            </div>
          </div>
        </div>
      `;

      this._bindEvents();

      if (assessment && !loading && !error && isDetailed) {
        CG.charts.renderVacationChart(assessment);
      }
      const vacDetails = document.getElementById('vacDailyDetails');
      if (assessment && !loading && !error && vacDetails) {
        vacDetails.addEventListener('toggle', () => {
          if (vacDetails.open) {
            CG.charts.renderVacationChart(assessment);
          }
        });
      }
    },

    _renderResults(assessment, loading, error, isDetailed) {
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
            <div class="callout-title">Could not check destination</div>
            <p>${CG.utils.escapeHtml(error)}</p>
          </div>
        `;
      }

      if (!assessment) {
        return `
          <div class="card">
            <h2 class="card-title">Ready to Check Your Trip</h2>
            <p class="card-subtitle">Choose your destination and dates on the left, then click Check My Trip.</p>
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
              <div class="callout-title">📅 Beyond Live Forecast — Showing Typical Past Weather (${assessment.yearsUsed.join(', ')})</div>
              <p>
                Your trip is outside the live ${CG.CONFIG.FORECAST_WINDOW_DAYS}-day forecast window.
                These numbers show <strong>5-year historical seasonal averages</strong> to give you general context—<strong>this is NOT a prediction of future weather</strong>.
              </p>
            </div>
          `
          : `
            <div class="callout callout-good">
              <div class="callout-title">📡 Based on Live Forecast (${assessment.arrivalDate} to ${assessment.departureDate})</div>
              <p>Scored using live daily weather and air-quality forecasts for your ${assessment.tripDays}-day trip.</p>
            </div>
          `;

      const overrideBanner = assessment.severeOverride
        ? `
          <div class="callout callout-danger">
            <div class="callout-title">⚠️ Severe Weather Alert — Rated Unfavourable</div>
            <p>
              Even though other factors averaged ${assessment.rawScore}/100, severe weather risks during these dates automatically mark this trip as <strong>Unfavourable</strong>:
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
              <span>${CG.utils.escapeHtml(f.label)} <span style="color:var(--text-muted); font-weight:500;">(${f.weight})</span></span>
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
              <div style="display:flex; align-items:center; gap:0.6rem; flex-wrap:wrap; margin-bottom:0.35rem;">
                <h2 style="font-size:1.22rem;">${CG.utils.escapeHtml(CG.utils.formatLocationName(assessment.destination))}</h2>
                <span class="badge ${ratingBadge}" style="font-size:0.84rem;">${assessment.rating}</span>
              </div>
              <p style="font-size:0.95rem; font-weight:600; color:var(--text-primary); margin-bottom:0.45rem;">
                ${CG.utils.escapeHtml(friendlyTravelHeadline(assessment))}
              </p>
              <ul style="margin:0 0 0 1.15rem; padding:0; font-size:0.85rem; color:var(--text-secondary);">
                ${assessment.reasons.map((r) => `<li style="margin-bottom:0.2rem;">${CG.utils.escapeHtml(r)}</li>`).join('')}
              </ul>
            </div>
          </div>

          <div class="callout" style="font-size:0.81rem; color:var(--text-secondary);">
            <strong>Safety Reminder:</strong> ${CG.utils.escapeHtml(assessment.disclaimer)}
          </div>
        </article>

        <article class="card stack-md">
          <h3 class="card-title">How Each Weather Factor Scored</h3>
          <div class="stack-md">
            ${factorsHtml}
          </div>
        </article>

        <details class="friendly-details" id="vacDailyDetails" ${isDetailed ? 'open' : ''}>
          <summary>📅 Daily Forecast Chart &amp; Day-by-Day Table (${assessment.tripDays} days)</summary>
          <div class="friendly-details-body stack-md">
            <article class="card">
              <div class="card-header">
                <div>
                  <h3 class="card-title">${assessment.mode === 'forecast' ? 'Trip Weather Outlook' : 'Historical Seasonal Daily Profile'}</h3>
                  <p class="card-subtitle">Daily temperatures and rainfall across your dates</p>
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
          </div>
        </details>
      `;
    },

    _bindEvents() {
      const searchInput = document.getElementById('vacDestSearch');
      const dropdown = document.getElementById('vacSearchDropdown');
      const arrivalEl = document.getElementById('vacArrival');
      const departureEl = document.getElementById('vacDeparture');
      const evalBtn = document.getElementById('vacEvaluateBtn');
      const syncBtn = document.getElementById('vacSyncLocBtn');

      document.getElementById('vacPresetWeekend')?.addEventListener('click', () => {
        const now = new Date();
        const daysUntilSat = (6 - now.getDay() + 7) % 7 || 7;
        CG.state.vacation.arrivalDate = CG.utils.isoDateOffset(daysUntilSat);
        CG.state.vacation.departureDate = CG.utils.isoDateOffset(daysUntilSat + 1);
        this.runEvaluation();
      });

      document.getElementById('vacPreset5Days')?.addEventListener('click', () => {
        CG.state.vacation.arrivalDate = CG.utils.isoDateOffset(1);
        CG.state.vacation.departureDate = CG.utils.isoDateOffset(5);
        this.runEvaluation();
      });

      document.getElementById('vacPresetNextMonth')?.addEventListener('click', () => {
        CG.state.vacation.arrivalDate = CG.utils.isoDateOffset(30);
        CG.state.vacation.departureDate = CG.utils.isoDateOffset(34);
        this.runEvaluation();
      });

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
