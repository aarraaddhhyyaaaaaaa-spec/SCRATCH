/**
 * Smart Health & Hydration Assistant View
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  CG.healthView = {
    render() {
      const container = document.getElementById('healthContent');
      if (!container) return;

      const { location, weather, airQuality, activityLevel } = CG.state;
      const result = CG.healthEngine.evaluate(weather, airQuality, activityLevel);

      if (!result) {
        container.innerHTML = `
          <div class="card">
            <h2>Waiting for live weather telemetry</h2>
            <p class="card-subtitle">Load a location on the Dashboard first to generate contextual health &amp; hydration guidance.</p>
          </div>
        `;
        return;
      }

      const cur = weather.current;
      const uvNow = CG.api.resolveCurrentUv(weather, airQuality);
      const usAqi = airQuality && airQuality.current ? airQuality.current.us_aqi : null;

      const overallBadgeClass =
        result.overallSeverity === 'High Risk'
          ? 'badge-high-risk'
          : result.overallSeverity === 'Caution'
            ? 'badge-caution'
            : 'badge-normal';

      const cardsHtml = result.recommendations
        .map((rec) => {
          const sevClass =
            rec.severity === 'High Risk'
              ? 'sev-high-risk'
              : rec.severity === 'Caution'
                ? 'sev-caution'
                : 'sev-normal';
          const badgeClass =
            rec.severity === 'High Risk'
              ? 'badge-high-risk'
              : rec.severity === 'Caution'
                ? 'badge-caution'
                : 'badge-normal';

          return `
            <article class="card health-card ${sevClass}">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; flex-wrap:wrap;">
                <span style="font-size:0.78rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:var(--text-muted);">
                  ${CG.utils.escapeHtml(rec.category)}
                </span>
                <span class="badge ${badgeClass}">${CG.utils.escapeHtml(rec.severity)}</span>
              </div>
              <h3 style="font-size:1.02rem;">${CG.utils.escapeHtml(rec.title)}</h3>
              <p style="font-size:0.9rem; color:var(--text-primary);">${CG.utils.escapeHtml(rec.advice)}</p>
              <div class="why-box">
                <strong>Why this was generated:</strong> ${CG.utils.escapeHtml(rec.why)}
              </div>
            </article>
          `;
        })
        .join('');

      container.innerHTML = `
        <div class="stack-lg">
          <article class="card" id="healthHeading">
            <div class="card-header" style="flex-wrap:wrap;">
              <div>
                <h1 class="card-title" style="font-size:1.35rem;">Smart Health &amp; Hydration Assistant</h1>
                <p class="card-subtitle">
                  Contextual precautions for <strong>${CG.utils.escapeHtml(CG.utils.formatLocationName(location))}</strong> based on live temperature, apparent heat, humidity, UV, and air quality.
                </p>
              </div>
              <span class="badge ${overallBadgeClass}" style="font-size:0.84rem; padding:0.38rem 0.85rem;">
                Overall Status: ${CG.utils.escapeHtml(result.overallSeverity)}
              </span>
            </div>

            <div class="grid-2" style="align-items:end; margin-bottom:1rem;">
              <div class="form-group">
                <label class="form-label" for="healthActivitySelect">Planned Outdoor Activity Intensity</label>
                <select id="healthActivitySelect" class="form-select">
                  <option value="light" ${activityLevel === 'light' ? 'selected' : ''}>Light — Casual walk, commute, errands</option>
                  <option value="moderate" ${activityLevel === 'moderate' ? 'selected' : ''}>Moderate — Sightseeing, day hike, cycling</option>
                  <option value="strenuous" ${activityLevel === 'strenuous' ? 'selected' : ''}>Strenuous — Running, mountain trekking, heavy labor</option>
                </select>
              </div>
              <div class="callout callout-info" style="margin:0;">
                <div class="callout-title">Live Inputs Evaluated</div>
                <div style="font-size:0.82rem; color:var(--text-secondary);">
                  Temp: <strong>${CG.utils.formatTemp(cur.temperature_2m)}</strong> &middot;
                  Feels Like: <strong>${CG.utils.formatTemp(cur.apparent_temperature)}</strong> &middot;
                  Humidity: <strong>${cur.relative_humidity_2m}%</strong> &middot;
                  UV: <strong>${uvNow !== null ? uvNow.toFixed(1) : '--'}</strong> &middot;
                  US AQI: <strong>${usAqi !== null && usAqi !== undefined ? Math.round(usAqi) : '--'}</strong>
                </div>
              </div>
            </div>

            <div class="callout callout-caution">
              <div class="callout-title">💧 Individual Hydration Context (Not a Fixed Medical Prescription)</div>
              <p>${CG.utils.escapeHtml(result.hydrationDisclaimer)}</p>
            </div>
          </article>

          <div class="grid-2">
            ${cardsHtml}
          </div>
        </div>
      `;

      const selectEl = document.getElementById('healthActivitySelect');
      if (selectEl) {
        selectEl.addEventListener('change', (e) => {
          CG.state.activityLevel = e.target.value;
          CG.healthView.render();
        });
      }
    }
  };
})(window);
