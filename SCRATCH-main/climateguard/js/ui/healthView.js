/**
 * Smart Health & Hydration Assistant View
 * Clean, big-font front cards with minimal text + dedicated corner "Read more" drawer
 * for deep details on any specific topic.
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});
  let activeReadMoreId = null;

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeReadMoreId) {
      activeReadMoreId = null;
      CG.healthView.render();
    }
  });

  function renderHealthCard(rec) {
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
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; flex-wrap:wrap;">
          <span style="font-size:0.82rem; font-weight:700; text-transform:uppercase; letter-spacing:0.05em; color:var(--text-muted);">
            ${CG.utils.escapeHtml(rec.category)}
          </span>
          <span class="badge ${badgeClass}" style="font-size:0.82rem; padding:0.3rem 0.78rem;">${CG.utils.escapeHtml(rec.severity)}</span>
        </div>
        <h3 class="health-card-title">${CG.utils.escapeHtml(rec.title)}</h3>
        <p class="health-card-summary">${CG.utils.escapeHtml(rec.shortSummary)}</p>
        <div class="health-card-footer">
          <button type="button" class="read-more-btn" data-readmore-id="${CG.utils.escapeHtml(rec.id)}">
            Read more &rarr;
          </button>
        </div>
      </article>
    `;
  }

  function renderReadMoreModal(recommendations, hydrationDisclaimer) {
    if (!activeReadMoreId) return '';
    const item = recommendations.find((r) => r.id === activeReadMoreId);
    if (!item) return '';

    const badgeClass =
      item.severity === 'High Risk'
        ? 'badge-high-risk'
        : item.severity === 'Caution'
          ? 'badge-caution'
          : 'badge-normal';

    return `
      <div id="healthReadMoreBackdrop" class="readmore-backdrop" role="dialog" aria-modal="true" aria-labelledby="readMoreTitle">
        <div class="readmore-panel">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem;">
            <span class="badge ${badgeClass}" style="font-size:0.84rem; padding:0.32rem 0.8rem;">
              ${CG.utils.escapeHtml(item.category)} &middot; ${CG.utils.escapeHtml(item.severity)}
            </span>
            <button type="button" id="closeReadMoreBtn" class="icon-btn-outline" aria-label="Close details">✕</button>
          </div>

          <h3 id="readMoreTitle">${CG.utils.escapeHtml(item.title)}</h3>

          <div>
            <div style="font-size:0.8rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:var(--text-muted); margin-bottom:0.3rem;">
              What You Should Do
            </div>
            <p>${CG.utils.escapeHtml(item.advice)}</p>
          </div>

          <div class="why-box">
            <strong>Why this applies right now:</strong><br />
            ${CG.utils.escapeHtml(item.why)}
          </div>

          ${
            item.extraTip
              ? `
            <div class="callout callout-info" style="font-size:0.93rem; line-height:1.6;">
              <strong>Good to know:</strong> ${CG.utils.escapeHtml(item.extraTip)}
            </div>
          `
              : ''
          }

          ${
            item.id === 'hydration'
              ? `
            <div class="callout callout-caution" style="font-size:0.88rem; line-height:1.6;">
              <strong>Important Hydration Note:</strong> ${CG.utils.escapeHtml(hydrationDisclaimer)}
            </div>
          `
              : ''
          }

          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; flex-wrap:wrap; padding-top:0.4rem;">
            <button type="button" id="askAiTopicBtn" class="btn btn-secondary">💬 Ask ClimateGuard AI</button>
            <button type="button" id="doneReadMoreBtn" class="btn btn-primary">Got it</button>
          </div>
        </div>
      </div>
    `;
  }

  function gridClassForCount(count) {
    if (count === 2 || count === 4) return 'grid-2';
    if (count === 3) return 'grid-3';
    return 'stack-md';
  }

  CG.healthView = {
    render() {
      const container = document.getElementById('healthContent');
      if (!container) return;

      const { location, weather, airQuality, activityLevel } = CG.state;
      const result = CG.healthEngine.evaluate(weather, airQuality, activityLevel, location);

      if (!result) {
        container.innerHTML = `
          <div class="card">
            <h2>Waiting for live weather data</h2>
            <p class="card-subtitle">Select a city first to see easy-to-follow health and hydration tips.</p>
          </div>
        `;
        return;
      }

      const cur = weather.current;
      const uvNow = CG.api.resolveCurrentUv(weather, airQuality);
      const usAqi = airQuality && airQuality.current ? airQuality.current.us_aqi : null;

      const verdictText =
        result.overallSeverity === 'High Risk'
          ? 'Be extra careful outdoors right now'
          : result.overallSeverity === 'Caution'
            ? 'Okay to go out — take a few simple precautions'
            : 'Great conditions to be outdoors!';

      const overallBadgeClass =
        result.overallSeverity === 'High Risk'
          ? 'badge-high-risk'
          : result.overallSeverity === 'Caution'
            ? 'badge-caution'
            : 'badge-normal';

      const severityOrder = { 'High Risk': 0, Caution: 1, Normal: 2 };
      const sorted = [...result.recommendations].sort(
        (a, b) => (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9)
      );

      const attentionItems = sorted.filter((r) => r.severity !== 'Normal');
      const normalItems = sorted.filter((r) => r.severity === 'Normal');

      const attentionSection = attentionItems.length
        ? `
          <section class="section-group" aria-label="Conditions needing attention">
            <div class="section-group-header">
              <h2 class="section-group-title" style="font-size:1.22rem;">⚠️ Needs Attention (${attentionItems.length})</h2>
              <span class="section-group-sub">Click <strong>Read more</strong> on any card for full details</span>
            </div>
            <div class="${gridClassForCount(attentionItems.length)}">
              ${attentionItems.map(renderHealthCard).join('')}
            </div>
          </section>
        `
        : '';

      const normalSection = normalItems.length
        ? `
          <section class="section-group" aria-label="Normal conditions">
            <div class="section-group-header">
              <h2 class="section-group-title" style="font-size:1.22rem;">✅ Looking Good (${normalItems.length})</h2>
              <span class="section-group-sub">Comfortable right now — tap <strong>Read more</strong> if you want extra info</span>
            </div>
            <div class="${gridClassForCount(normalItems.length)}">
              ${normalItems.map(renderHealthCard).join('')}
            </div>
          </section>
        `
        : '';

      container.innerHTML = `
        <div class="stack-lg">
          <section class="plain-summary-card" id="healthHeading" style="padding:1.5rem 1.65rem; gap:1.15rem;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; flex-wrap:wrap;">
              <div>
                <div style="font-size:0.82rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:var(--brand-primary); margin-bottom:0.25rem;">
                  Outdoor Health Check &middot; ${CG.utils.escapeHtml(location.name)}
                </div>
                <h1 class="plain-summary-headline" style="font-size:1.45rem;">${verdictText}</h1>
              </div>
              <span class="badge ${overallBadgeClass}" style="font-size:0.92rem; padding:0.45rem 1rem;">
                Status: ${CG.utils.escapeHtml(result.overallSeverity)}
              </span>
            </div>

            <div class="grid-2" style="align-items:end;">
              <div class="form-group">
                <label class="form-label" for="healthActivitySelect" style="font-size:0.88rem;">What are you planning to do?</label>
                <select id="healthActivitySelect" class="form-select" style="font-size:0.96rem; padding:0.62rem 0.85rem;">
                  <option value="light" ${activityLevel === 'light' ? 'selected' : ''}>🚶 Easy walk, errands, or commute</option>
                  <option value="moderate" ${activityLevel === 'moderate' ? 'selected' : ''}>🥾 Sightseeing, day hike, or casual cycling</option>
                  <option value="strenuous" ${activityLevel === 'strenuous' ? 'selected' : ''}>🏃 Running, mountain trekking, or hard physical work</option>
                </select>
              </div>
              <div class="quick-checklist">
                <span class="checklist-pill" style="font-size:0.9rem;">🌡️ Feels like ${CG.utils.formatTemp(cur.apparent_temperature)}</span>
                <span class="checklist-pill" style="font-size:0.9rem;">💧 Dew pt ${CG.utils.formatTemp(cur.dew_point_2m)}</span>
                <span class="checklist-pill" style="font-size:0.9rem;">☀️ UV ${uvNow !== null ? uvNow.toFixed(1) : '--'}</span>
                <span class="checklist-pill" style="font-size:0.9rem;">🫁 Air: ${CG.classifyAqi(usAqi).label}${usAqi !== null ? ` (${Math.round(usAqi)})` : ''}</span>
                ${result.bestWindow ? `<span class="checklist-pill" style="font-size:0.9rem;">⏰ Best hour: ~${CG.utils.escapeHtml(result.bestWindow.hourLabel)}</span>` : ''}
                ${result.metrics?.elevationM !== null && result.metrics?.elevationM !== undefined ? `<span class="checklist-pill" style="font-size:0.9rem;">🏔️ ${Math.round(result.metrics.elevationM)} m</span>` : ''}
              </div>
            </div>
          </section>

          ${attentionSection}
          ${normalSection}

          <div class="callout callout-caution" style="padding:1.1rem 1.35rem; font-size:0.94rem; line-height:1.6;">
            <strong>💧 Hydration note:</strong> Fluid needs vary by person, activity, and altitude—drink steadily rather than following a fixed number.
          </div>
        </div>

        ${renderReadMoreModal(result.recommendations, result.hydrationDisclaimer)}
      `;

      const selectEl = document.getElementById('healthActivitySelect');
      if (selectEl) {
        selectEl.addEventListener('change', (e) => {
          CG.state.activityLevel = e.target.value;
          CG.healthView.render();
        });
      }

      document.querySelectorAll('[data-readmore-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeReadMoreId = btn.dataset.readmoreId;
          CG.healthView.render();
        });
      });

      const closeModal = () => {
        activeReadMoreId = null;
        CG.healthView.render();
      };

      document.getElementById('closeReadMoreBtn')?.addEventListener('click', closeModal);
      document.getElementById('doneReadMoreBtn')?.addEventListener('click', closeModal);
      document.getElementById('healthReadMoreBackdrop')?.addEventListener('click', (e) => {
        if (e.target.id === 'healthReadMoreBackdrop') closeModal();
      });
      document.getElementById('askAiTopicBtn')?.addEventListener('click', () => {
        const item = result.recommendations.find((r) => r.id === activeReadMoreId);
        activeReadMoreId = null;
        CG.healthView.render();
        CG.chatView?.toggle(true);
        if (item) {
          CG.chatView?.submitQuery(`Tell me more about ${item.category} in ${location.name} today`);
        }
      });
    }
  };
})(window);
