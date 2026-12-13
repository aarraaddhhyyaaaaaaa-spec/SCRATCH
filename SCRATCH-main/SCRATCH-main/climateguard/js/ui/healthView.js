/**
 * Smart Health & Hydration Assistant View
 * Clean, big-font front cards with minimal text + dedicated corner "Read more" drawer
 * for deep details on any specific topic.
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});
  const MAX_OPEN_READ_MORE_PANELS = 3;
  const openReadMoreIds = new Set();
  const readMorePositions = new Map();
  let readMoreZIndex = 1450;

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openReadMoreIds.size) {
      const lastId = [...openReadMoreIds].pop();
      openReadMoreIds.delete(lastId);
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
    if (!openReadMoreIds.size) return '';

    const panels = [...openReadMoreIds]
      .map((id) => recommendations.find((r) => r.id === id))
      .filter(Boolean)
      .map((item) => {
        const badgeClass =
          item.severity === 'High Risk'
            ? 'badge-high-risk'
            : item.severity === 'Caution'
              ? 'badge-caution'
              : 'badge-normal';

        return `
        <div class="readmore-panel" data-readmore-panel-id="${CG.utils.escapeHtml(item.id)}" role="dialog" aria-labelledby="readMoreTitle-${CG.utils.escapeHtml(item.id)}">
          <div class="readmore-panel-header" data-readmore-drag>
            <span class="badge ${badgeClass}" style="font-size:0.84rem; padding:0.32rem 0.8rem;">
              ${CG.utils.escapeHtml(item.category)} &middot; ${CG.utils.escapeHtml(item.severity)}
            </span>
            <button type="button" class="readmore-drag-handle" data-readmore-drag-handle aria-label="Drag details panel" title="Drag to move">⠿</button>
            <button type="button" class="icon-btn-outline" data-readmore-close-id="${CG.utils.escapeHtml(item.id)}" aria-label="Close details">✕</button>
          </div>

          <h3 id="readMoreTitle-${CG.utils.escapeHtml(item.id)}">${CG.utils.escapeHtml(item.title)}</h3>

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
            <button type="button" class="btn btn-secondary" data-readmore-ask-id="${CG.utils.escapeHtml(item.id)}">💬 Ask ClimateGuard AI</button>
            <button type="button" class="btn btn-primary" data-readmore-close-id="${CG.utils.escapeHtml(item.id)}">Got it</button>
          </div>
        </div>
      `;
      })
      .join('');

    return `<div id="healthReadMoreBackdrop" class="readmore-backdrop">${panels}</div>`;
  }

  function gridClassForCount(count) {
    if (count === 2 || count === 4) return 'grid-2';
    if (count === 3) return 'grid-3';
    return 'stack-md';
  }

  function bindReadMoreDrag(panel, id, index) {
    const handle = panel.querySelector('[data-readmore-drag-handle]');
    if (!handle) return;

    const savedPosition = readMorePositions.get(id);
    if (savedPosition) {
      panel.style.left = `${savedPosition.left}px`;
      panel.style.top = `${savedPosition.top}px`;
      panel.style.bottom = 'auto';
    } else {
      const rect = panel.getBoundingClientRect();
      const offset = index * 24;
      const maxLeft = Math.max(0, window.innerWidth - rect.width);
      const maxTop = Math.max(0, window.innerHeight - rect.height);
      const initialPosition = {
        left: Math.min(maxLeft, rect.left + offset),
        top: Math.min(maxTop, rect.top + offset)
      };
      readMorePositions.set(id, initialPosition);
      panel.style.left = `${initialPosition.left}px`;
      panel.style.top = `${initialPosition.top}px`;
      panel.style.bottom = 'auto';
    }

    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      readMoreZIndex += 1;
      panel.style.zIndex = String(readMoreZIndex);
      const rect = panel.getBoundingClientRect();
      const offsetX = e.clientX - rect.left;
      const offsetY = e.clientY - rect.top;
      handle.setPointerCapture(e.pointerId);

      const onMove = (moveEvent) => {
        const maxLeft = Math.max(0, window.innerWidth - rect.width);
        const maxTop = Math.max(0, window.innerHeight - rect.height);
        const left = Math.min(maxLeft, Math.max(0, moveEvent.clientX - offsetX));
        const top = Math.min(maxTop, Math.max(0, moveEvent.clientY - offsetY));

        readMorePositions.set(id, { left, top });
        panel.style.left = `${left}px`;
        panel.style.top = `${top}px`;
        panel.style.bottom = 'auto';
      };

      const onEnd = (endEvent) => {
        if (handle.hasPointerCapture(endEvent.pointerId)) {
          handle.releasePointerCapture(endEvent.pointerId);
        }
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', onEnd);
        handle.removeEventListener('pointercancel', onEnd);
      };

      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onEnd);
      handle.addEventListener('pointercancel', onEnd);
    });
  }

  function bindReadMorePanels() {
    document.querySelectorAll('[data-readmore-panel-id]').forEach((panel, index) => {
      const id = panel.dataset.readmorePanelId;
      bindReadMoreDrag(panel, id, index);
    });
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
          const id = btn.dataset.readmoreId;
          if (openReadMoreIds.has(id)) {
            openReadMoreIds.delete(id);
          } else if (openReadMoreIds.size >= MAX_OPEN_READ_MORE_PANELS) {
            const oldestId = openReadMoreIds.values().next().value;
            openReadMoreIds.delete(oldestId);
          }
          openReadMoreIds.add(id);
          CG.healthView.render();
        });
      });

      const closePanel = (id) => {
        openReadMoreIds.delete(id);
        CG.healthView.render();
      };

      document.querySelectorAll('[data-readmore-close-id]').forEach((btn) => {
        btn.addEventListener('click', () => closePanel(btn.dataset.readmoreCloseId));
      });
      bindReadMorePanels();
      document.querySelectorAll('[data-readmore-ask-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.readmoreAskId;
          const item = result.recommendations.find((r) => r.id === id);
          closePanel(id);
          CG.chatView?.toggle(true);
          if (item) {
            CG.chatView?.submitQuery(`Tell me more about ${item.category} in ${location.name} today`);
          }
        });
      });
    }
  };
})(window);
