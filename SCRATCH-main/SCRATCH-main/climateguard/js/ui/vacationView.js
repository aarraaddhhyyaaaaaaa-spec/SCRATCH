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

  function buildPackingChecklist(assessment) {
    if (!assessment || !assessment.days || !assessment.days.length) return [];
    const days = assessment.days;
    const minLow = Math.min(...days.map((d) => d.tMin));
    const maxHigh = Math.max(...days.map((d) => d.tMax));
    const maxRainProb = Math.max(...days.map((d) => d.rainProb || 0));
    const maxPrecip = Math.max(...days.map((d) => d.precipMm || 0));
    const maxWind = Math.max(...days.map((d) => d.windMax || 0));
    const uvVals = days.map((d) => d.uvMax).filter((v) => v !== null && v !== undefined);
    const maxUv = uvVals.length ? Math.max(...uvVals) : null;
    const aqiVals = days.map((d) => d.aqi).filter((v) => v !== null && v !== undefined);
    const maxAqi = aqiVals.length ? Math.max(...aqiVals) : null;

    const items = [];
    if (minLow <= 5) {
      items.push({ icon: '🧥', label: 'Warm coat & thermal layers', detail: `Nights drop to ${CG.utils.formatTemp(minLow, 0)}` });
    } else if (minLow <= 14) {
      items.push({ icon: '🧶', label: 'Light jacket or sweater', detail: `Cool mornings/evenings (${CG.utils.formatTemp(minLow, 0)})` });
    }
    if (maxHigh >= 28) {
      items.push({ icon: '👕', label: 'Breathable, light clothing', detail: `Afternoon highs up to ${CG.utils.formatTemp(maxHigh, 0)}` });
    } else if (minLow > 14 && maxHigh < 28) {
      items.push({ icon: '👕', label: 'Comfortable layered outfits', detail: `Mild range ${CG.utils.formatTemp(minLow, 0)}–${CG.utils.formatTemp(maxHigh, 0)}` });
    }

    if (maxRainProb >= 35 || maxPrecip >= 2) {
      items.push({ icon: '☔', label: 'Umbrella & waterproof shell', detail: `Up to ${Math.round(maxRainProb)}% rain chance (${CG.utils.formatPrecip(maxPrecip)})` });
    } else {
      items.push({ icon: '👟', label: 'Standard walking shoes', detail: 'Mostly dry skies expected' });
    }

    if (maxUv !== null && maxUv >= 4) {
      items.push({ icon: '🧴', label: 'SPF 30+ sunscreen & sunglasses', detail: `UV reaches ${maxUv.toFixed(1)}` });
    }
    if (maxWind >= 25) {
      items.push({ icon: '💨', label: 'Windproof outer layer', detail: `Peak winds ~${CG.utils.formatWind(maxWind)}` });
    }
    if (maxAqi !== null && maxAqi >= 101) {
      items.push({ icon: '😷', label: 'N95/KN95 travel mask', detail: `Air quality peaks near AQI ${Math.round(maxAqi)}` });
    }

    items.push({ icon: '💧', label: 'Reusable water bottle', detail: 'Stay hydrated at your own pace' });
    return items;
  }

  CG.vacationView = {
    render() {
      const container = document.getElementById('vacationContent');
      if (!container) return;

      ensureDefaultDates();
      const { origin, destination, arrivalDate, departureDate, assessment, loading, error } = CG.state.vacation;
      const isDetailed = CG.state.uiMode === 'detailed';

      const popularTrips = [
        CG.CONFIG.NEPAL_HUBS[1], // Pokhara
        CG.CONFIG.NEPAL_HUBS[0], // Kathmandu
        ...(CG.CONFIG.WORLD_HUBS || []).slice(0, 4)
      ].filter(Boolean);

      const quickDestChips = popularTrips
        .map(
          (hub) => `
          <button type="button" class="chip ${destination && destination.name === hub.name ? 'active' : ''}" data-vac-hub="${CG.utils.escapeHtml(hub.name)}">
            ${CG.utils.escapeHtml(hub.name)}
          </button>
        `
        )
        .join('');

      const packingItems = buildPackingChecklist(assessment);
      const packingCardHtml = assessment && !loading && !error
        ? `
          <article class="card stack-md">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem;">
              <h3 class="card-title">🎒 Smart Packing Checklist</h3>
              <span class="badge badge-info">${assessment.tripDays} days</span>
            </div>
            <p class="card-subtitle" style="margin-top:-0.5rem;">
              Tailored for ${CG.utils.escapeHtml(assessment.destination.name)} (${assessment.arrivalDate} to ${assessment.departureDate})
            </p>
            <div class="stack-md" style="gap:0.6rem;">
              ${packingItems
                .map(
                  (it) => `
                  <div style="display:flex; align-items:flex-start; gap:0.65rem; padding:0.55rem 0.7rem; border-radius:var(--radius-sm); background:var(--bg-surface-muted); border:1px solid var(--border-subtle);">
                    <span style="font-size:1.15rem; line-height:1.2;">${it.icon}</span>
                    <div>
                      <div style="font-size:0.86rem; font-weight:700; color:var(--text-primary);">${CG.utils.escapeHtml(it.label)}</div>
                      <div style="font-size:0.78rem; color:var(--text-secondary);">${CG.utils.escapeHtml(it.detail)}</div>
                    </div>
                  </div>
                `
                )
                .join('')}
            </div>
            <button type="button" id="vacAskPackingBtn" class="btn btn-secondary">💬 Ask AI What to Pack</button>
          </article>
        `
        : '';

      const scoringGuideHtml = `
        <article class="card stack-md">
          <h3 class="card-title">⚖️ How Your Trip Score Works</h3>
          <p class="card-subtitle" style="margin-top:-0.5rem;">
            Every trip is scored out of 100 using five weighted weather factors:
          </p>
          <div style="display:grid; grid-template-columns:1fr auto; gap:0.4rem 0.75rem; font-size:0.83rem; color:var(--text-secondary);">
            <span>🌡️ Temperature Comfort</span><strong>30%</strong>
            <span>🌧️ Rainfall &amp; Wet Weather</span><strong>25%</strong>
            <span>🫁 Air Quality (US AQI)</span><strong>20%</strong>
            <span>💨 Wind Conditions</span><strong>15%</strong>
            <span>☀️ Sun / UV Conditions</span><strong>10%</strong>
          </div>
          <div class="callout callout-caution" style="font-size:0.79rem;">
            <strong>Severe Override:</strong> Storms, heavy downpours (≥40 mm), extreme heat/cold, gale gusts, or Hazardous AQI automatically mark the trip <strong>Unfavourable</strong>.
          </div>
        </article>
      `;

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
              <button type="button" id="vacSyncLocBtn" class="btn btn-secondary">Use My Current City as From</button>
            </div>
            <div class="quick-chips" style="flex-wrap:wrap;">
              <span class="quick-label" style="align-self:center;">Popular Trips:</span>
              ${quickDestChips}
            </div>
          </section>

          <div class="grid-vacation-layout">
            <!-- Left Controls + Useful Trip Insights -->
            <div class="stack-md">
              <article class="card stack-md">
                <h2 class="card-title">Where &amp; When?</h2>

                <div class="form-group" style="position:relative;">
                  <label class="form-label" for="vacOriginSearch">1. From</label>
                  <input
                    type="search"
                    id="vacOriginSearch"
                    class="form-input"
                    value="${CG.utils.escapeHtml(CG.utils.formatLocationName(origin || CG.state.location))}"
                    placeholder="Starting city (e.g. Kathmandu)..."
                    autocomplete="off"
                  />
                  <div id="vacOriginDropdown" class="search-dropdown hidden"></div>
                </div>

                <div class="form-group" style="position:relative;">
                  <label class="form-label" for="vacDestSearch">2. To / Destination</label>
                  <input
                    type="search"
                    id="vacDestSearch"
                    class="form-input"
                    value="${CG.utils.escapeHtml(CG.utils.formatLocationName(destination))}"
                    placeholder="Type a city (e.g. Pokhara, Tokyo, Zurich)..."
                    autocomplete="off"
                  />
                  <div id="vacSearchDropdown" class="search-dropdown hidden"></div>
                </div>

                <div class="form-group">
                  <span class="form-label">3. Quick Date Presets</span>
                  <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
                    <button type="button" class="chip" id="vacPresetWeekend">This Weekend</button>
                    <button type="button" class="chip" id="vacPreset5Days">Next 5 Days</button>
                    <button type="button" class="chip" id="vacPresetNextMonth">Next Month (History)</button>
                  </div>
                </div>

                <div class="grid-2">
                  <div class="form-group">
                    <label class="form-label" for="vacDeparture">Departure Date</label>
                    <input type="date" id="vacDeparture" class="form-input" value="${departureDate}" />
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="vacArrival">Arrival Date</label>
                    <input type="date" id="vacArrival" class="form-input" value="${arrivalDate}" />
                  </div>
                </div>

                <button type="button" id="vacEvaluateBtn" class="btn btn-primary" ${loading ? 'disabled' : ''}>
                  ${loading ? 'Checking Destination...' : 'Check My Trip'}
                </button>

                <div class="callout callout-info" style="font-size:0.8rem;">
                  <strong>How dates work:</strong> Trips within the next ${CG.CONFIG.FORECAST_WINDOW_DAYS} days use live forecasts. Farther dates automatically show past 5-year seasonal averages as helpful context (not a prediction).
                </div>
              </article>

              ${packingCardHtml}
              ${scoringGuideHtml}
            </div>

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
              <div class="callout-title">📅 Beyond Live Forecast — Showing 5-Year Climate Context (${assessment.yearsUsed.join(', ')})</div>
              <p>
                Your trip is outside the live ${CG.CONFIG.FORECAST_WINDOW_DAYS}-day forecast window.
                These numbers summarize <strong>${assessment.sampleObservations || 0} daily historical ERA5 observations</strong> across 5 years—<strong>this is NOT a prediction of future weather</strong>.
              </p>
            </div>
          `
          : assessment.mode === 'hybrid'
            ? `
              <div class="callout callout-info">
                <div class="callout-title">📡 + 📅 Blended Assessment (${assessment.liveDaysCount}d Live Forecast + ${assessment.historicalDaysCount}d 5-Yr History)</div>
                <p>
                  Your trip crosses the ${CG.CONFIG.FORECAST_WINDOW_DAYS}-day forecast horizon. The first ${assessment.liveDaysCount} day(s) use live forecasts and the remaining ${assessment.historicalDaysCount} day(s) use 5-year historical seasonal averages (${assessment.yearsUsed.join(', ')}).
                </p>
              </div>
            `
            : `
              <div class="callout callout-good">
                <div class="callout-title">📡 Based on Live Forecast (${assessment.arrivalDate} to ${assessment.departureDate})</div>
                <p>Scored using live daily weather and hourly air-quality forecasts for your ${assessment.tripDays}-day trip.</p>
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
            <td><strong>${CG.utils.formatTemp(d.tMax, 1)}</strong> / ${CG.utils.formatTemp(d.tMin, 1)}</td>
            <td>${d.rainProb}% (${CG.utils.formatPrecip(d.precipMm)})</td>
            <td>${d.windMax !== null ? CG.utils.formatWind(d.windMax) : '--'}${d.gustMax ? ` <span style="color:var(--text-muted); font-size:0.76rem;">(gust ${CG.utils.formatWind(d.gustMax)})</span>` : ''}</td>
            <td>${d.uvMax !== null ? d.uvMax.toFixed(1) : 'N/A'}</td>
            <td>${d.aqi !== null ? `${d.aqiMean ? `${Math.round(d.aqiMean)} avg / ` : ''}${Math.round(d.aqi)} peak` : 'N/A'}</td>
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
      const originInput = document.getElementById('vacOriginSearch');
      const originDropdown = document.getElementById('vacOriginDropdown');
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
          const allPools = [...CG.CONFIG.NEPAL_HUBS, ...(CG.CONFIG.WORLD_HUBS || [])];
          const hub = allPools.find((h) => h.name === btn.dataset.vacHub);
          if (hub) {
            CG.state.vacation.destination = { ...hub };
            this.runEvaluation();
          }
        });
      });

      document.getElementById('vacAskPackingBtn')?.addEventListener('click', () => {
        const origin = CG.state.vacation.origin;
        const dest = CG.state.vacation.destination;
        const arr = CG.state.vacation.arrivalDate;
        const dep = CG.state.vacation.departureDate;
        CG.chatView?.toggle(true);
        if (dest && arr && dep) {
          CG.chatView?.submitQuery(
            `Should I travel from ${origin?.name || 'my current city'} to ${dest.name}, departing ${dep} and arriving ${arr}, and what should I pack?`
          );
        }
      });

      if (syncBtn) {
        syncBtn.addEventListener('click', () => {
          CG.state.vacation.origin = { ...CG.state.location };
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

      if (originInput && originDropdown) {
        originInput.addEventListener('input', (e) => {
          const q = e.target.value.trim();
          clearTimeout(searchTimer);
          if (q.length < 2) {
            originDropdown.classList.add('hidden');
            return;
          }
          searchTimer = setTimeout(async () => {
            try {
              const results = await CG.api.searchLocations(q);
              if (!results.length) {
                originDropdown.innerHTML = `<div class="search-item"><span class="search-item-sub">No matching starting cities found.</span></div>`;
              } else {
                originDropdown.innerHTML = results
                  .map(
                    (loc, idx) => `
                    <button type="button" class="search-item" data-vac-origin-idx="${idx}">
                      <div>
                        <div class="search-item-main">${CG.utils.escapeHtml(loc.name)}</div>
                        <div class="search-item-sub">${CG.utils.escapeHtml([loc.admin1, loc.country].filter(Boolean).join(', '))}</div>
                      </div>
                      <span class="search-item-meta">${loc.elevation ? `${Math.round(loc.elevation)} m` : ''}</span>
                    </button>
                  `
                  )
                  .join('');
                originDropdown.querySelectorAll('[data-vac-origin-idx]').forEach((itemBtn) => {
                  itemBtn.addEventListener('click', () => {
                    const chosen = results[Number(itemBtn.dataset.vacOriginIdx)];
                    if (chosen) {
                      CG.state.vacation.origin = chosen;
                      originInput.value = CG.utils.formatLocationName(chosen);
                      originDropdown.classList.add('hidden');
                      this.render();
                    }
                  });
                });
              }
              originDropdown.classList.remove('hidden');
            } catch (_) {
              originDropdown.classList.add('hidden');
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
