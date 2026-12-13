/**
 * ClimateGuard Application Bootstrap & Event Orchestrator
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});
  let globalSearchTimer = null;

  function showBanner(message, type = 'info') {
    const el = document.getElementById('globalStatusBanner');
    if (!el) return;
    el.className = `status-banner ${type}`;
    el.innerHTML = `
      <span>${CG.utils.escapeHtml(message)}</span>
      <button type="button" class="btn btn-ghost" style="padding:0.2rem 0.5rem;" aria-label="Dismiss message">Dismiss</button>
    `;
    el.querySelector('button').addEventListener('click', () => el.classList.add('hidden'));
  }

  function hideBanner() {
    const el = document.getElementById('globalStatusBanner');
    if (el) el.classList.add('hidden');
  }

  function applyTheme(theme) {
    CG.state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('cg_theme', theme);
    } catch (_) {}

    const sun = document.getElementById('themeIconSun');
    const moon = document.getElementById('themeIconMoon');
    if (sun && moon) {
      sun.classList.toggle('hidden', theme === 'light');
      moon.classList.toggle('hidden', theme === 'dark');
    }
  }

  function applyUnit(unit) {
    CG.state.unit = unit;
    try {
      localStorage.setItem('cg_unit', unit);
    } catch (_) {}
    document.getElementById('unitBtnC')?.classList.toggle('active', unit === 'C');
    document.getElementById('unitBtnF')?.classList.toggle('active', unit === 'F');
  }

  function applyUiMode(mode) {
    CG.state.uiMode = mode;
    try {
      localStorage.setItem('cg_ui_mode', mode);
    } catch (_) {}
    document.getElementById('modeBtnSimple')?.classList.toggle('active', mode === 'simple');
    document.getElementById('modeBtnDetailed')?.classList.toggle('active', mode === 'detailed');
  }

  function renderWorldChips() {
    const container = document.getElementById('worldQuickChips');
    if (!container) return;
    const hubs = CG.CONFIG.WORLD_HUBS || CG.CONFIG.GLOBAL_HUBS || [];
    const activeName = CG.state.location ? CG.state.location.name : '';
    container.innerHTML = hubs.map(
      (hub) => `
      <button type="button" class="chip ${hub.name === activeName ? 'active' : ''}" data-hub-name="${CG.utils.escapeHtml(hub.name)}">
        ${CG.utils.escapeHtml(hub.name.split(' ')[0] === 'New' ? hub.name : hub.name.split(' ')[0])}
      </button>
    `
    ).join('');

    container.querySelectorAll('[data-hub-name]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hub = hubs.find((h) => h.name === btn.dataset.hubName);
        if (hub) CG.selectLocation(hub);
      });
    });
  }

  function renderActiveView() {
    const tab = CG.state.activeTab;
    if (tab === 'dashboard') {
      CG.dashboardView.render();
    } else if (tab === 'detailed') {
      CG.detailedView?.render();
    } else if (tab === 'health') {
      CG.healthView.render();
    } else if (tab === 'vacation') {
      CG.vacationView.render();
    }
  }

  CG.switchTab = function (tabName) {
    CG.state.activeTab = tabName;
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== `tab-${tabName}`);
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });

    if (tabName === 'dashboard') {
      CG.dashboardView.render();
      CG.mapView.invalidate();
    } else if (tabName === 'detailed') {
      CG.detailedView?.render();
    } else if (tabName === 'health') {
      CG.healthView.render();
    } else if (tabName === 'vacation') {
      if (!CG.state.vacation.assessment && !CG.state.vacation.loading) {
        CG.vacationView.runEvaluation();
      } else {
        CG.vacationView.render();
      }
    }
    CG.chatView?.render();
  };

  CG.loadLocationData = async function (location) {
    CG.state.location = { ...location };
    CG.state.loadingDashboard = true;
    renderWorldChips();

    if (CG.state.activeTab === 'dashboard') {
      CG.dashboardView.render();
    }

    try {
      const [weather, airQuality, dhmStatus] = await Promise.all([
        CG.api.fetchWeatherForecast(location.latitude, location.longitude),
        CG.api.fetchAirQuality(location.latitude, location.longitude).catch(() => null),
        CG.dhm.fetchOfficialNepalStatus(location)
      ]);

      CG.state.weather = weather;
      CG.state.airQuality = airQuality;
      CG.state.dhmStatus = dhmStatus;
      if (
        (CG.state.location.elevation === null || CG.state.location.elevation === undefined) &&
        weather &&
        weather.elevation !== null &&
        weather.elevation !== undefined
      ) {
        CG.state.location.elevation = Number(weather.elevation);
      }
      CG.state.lastUpdated = new Date().toISOString();
      if (weather && weather._cacheStatus === 'stale') {
        showBanner(
          `Live API limit reached for ${location.name}. Showing the most recently saved weather data.`,
          'info'
        );
      } else {
        hideBanner();
      }
    } catch (err) {
      showBanner(`Unable to fetch live weather for ${location.name}: ${err.message}`, 'error');
    } finally {
      CG.state.loadingDashboard = false;
      renderActiveView();
      CG.chatView?.render();
    }
  };

  CG.selectLocation = function (location) {
    const searchInput = document.getElementById('globalLocationSearch');
    const dropdown = document.getElementById('globalSearchResults');
    if (searchInput) searchInput.value = '';
    if (dropdown) dropdown.classList.add('hidden');
    CG.loadLocationData(location);
  };

  CG.inspectCoordinates = async function (lat, lon) {
    showBanner(`Looking up live weather for ${lat.toFixed(3)}°, ${lon.toFixed(3)}°...`, 'info');
    const resolved = await CG.api.reverseGeocode(lat, lon);
    await CG.loadLocationData(resolved);
  };

  function setupGlobalSearch() {
    const input = document.getElementById('globalLocationSearch');
    const dropdown = document.getElementById('globalSearchResults');
    if (!input || !dropdown) return;

    input.addEventListener('input', (e) => {
      const q = e.target.value.trim();
      clearTimeout(globalSearchTimer);
      if (q.length < 2) {
        dropdown.classList.add('hidden');
        return;
      }

      globalSearchTimer = setTimeout(async () => {
        try {
          const results = await CG.api.searchLocations(q);
          if (!results.length) {
            dropdown.innerHTML = `<div class="search-item"><span class="search-item-sub">No matching cities found.</span></div>`;
          } else {
            dropdown.innerHTML = results
              .map(
                (loc, idx) => `
                <button type="button" class="search-item" data-global-idx="${idx}">
                  <div>
                    <div class="search-item-main">${CG.utils.escapeHtml(loc.name)}</div>
                    <div class="search-item-sub">${CG.utils.escapeHtml([loc.admin1, loc.country].filter(Boolean).join(', '))}</div>
                  </div>
                  <span class="search-item-meta">${loc.elevation ? `${Math.round(loc.elevation)} m` : ''}</span>
                </button>
              `
              )
              .join('');

            dropdown.querySelectorAll('[data-global-idx]').forEach((btn) => {
              btn.addEventListener('click', () => {
                const chosen = results[Number(btn.dataset.globalIdx)];
                if (chosen) CG.selectLocation(chosen);
              });
            });
          }
          dropdown.classList.remove('hidden');
        } catch (err) {
          dropdown.innerHTML = `<div class="search-item"><span class="search-item-sub">Search failed: ${CG.utils.escapeHtml(err.message)}</span></div>`;
          dropdown.classList.remove('hidden');
        }
      }, 280);
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search-wrap')) {
        dropdown.classList.add('hidden');
      }
      const vacDropdown = document.getElementById('vacSearchDropdown');
      if (vacDropdown && !e.target.closest('#vacDestSearch') && !e.target.closest('#vacSearchDropdown')) {
        vacDropdown.classList.add('hidden');
      }
      const vacOriginDropdown = document.getElementById('vacOriginDropdown');
      if (
        vacOriginDropdown &&
        !e.target.closest('#vacOriginSearch') &&
        !e.target.closest('#vacOriginDropdown')
      ) {
        vacOriginDropdown.classList.add('hidden');
      }
    });
  }

  function setupGeolocation() {
    const geoBtn = document.getElementById('geoLocateBtn');
    if (!geoBtn) return;

    geoBtn.addEventListener('click', () => {
      if (!navigator.geolocation) {
        showBanner('Geolocation is not supported by your browser.', 'error');
        return;
      }
      showBanner('Requesting location permission from your browser...', 'info');
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const { latitude, longitude } = pos.coords;
          const loc = await CG.api.reverseGeocode(latitude, longitude);
          await CG.loadLocationData(loc);
        },
        (err) => {
          showBanner(`Could not access your location (${err.message}). You can search any city or click on the map.`, 'error');
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
      );
    });
  }

  function setupControls() {
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => CG.switchTab(btn.dataset.tab));
    });

    document.getElementById('brandHomeLink')?.addEventListener('click', (e) => {
      e.preventDefault();
      CG.switchTab('dashboard');
    });

    document.getElementById('modeBtnSimple')?.addEventListener('click', () => {
      applyUiMode('simple');
      renderActiveView();
    });

    document.getElementById('modeBtnDetailed')?.addEventListener('click', () => {
      applyUiMode('detailed');
      renderActiveView();
    });

    document.getElementById('unitBtnC')?.addEventListener('click', () => {
      applyUnit('C');
      renderActiveView();
    });

    document.getElementById('unitBtnF')?.addEventListener('click', () => {
      applyUnit('F');
      renderActiveView();
    });

    document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
      applyTheme(CG.state.theme === 'dark' ? 'light' : 'dark');
      renderActiveView();
    });

    document.getElementById('refreshDataBtn')?.addEventListener('click', async () => {
      await CG.loadLocationData(CG.state.location);
      if (CG.state.activeTab === 'vacation') {
        CG.vacationView.runEvaluation();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme(CG.state.theme);
    applyUnit(CG.state.unit);
    applyUiMode(CG.state.uiMode);
    renderWorldChips();
    setupGlobalSearch();
    setupGeolocation();
    setupControls();
    CG.chatView?.init();
    CG.loadLocationData(CG.state.location);
  });
})(window);
