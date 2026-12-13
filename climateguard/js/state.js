/**
 * ClimateGuard State Management & Formatting Utilities
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  const savedUnit = (() => {
    try {
      return localStorage.getItem('cg_unit') === 'F' ? 'F' : 'C';
    } catch (_) {
      return 'C';
    }
  })();

  const savedTheme = (() => {
    try {
      return localStorage.getItem('cg_theme') === 'dark' ? 'dark' : 'light';
    } catch (_) {
      return 'light';
    }
  })();

  const savedUiMode = (() => {
    try {
      return localStorage.getItem('cg_ui_mode') === 'detailed' ? 'detailed' : 'simple';
    } catch (_) {
      return 'simple';
    }
  })();

  CG.state = {
    activeTab: 'dashboard',
    unit: savedUnit,
    theme: savedTheme,
    uiMode: savedUiMode, // 'simple' | 'detailed'
    activityLevel: 'moderate', // 'light' | 'moderate' | 'strenuous'
    location: { ...CG.CONFIG.NEPAL_HUBS[0] },
    weather: null,
    airQuality: null,
    dhmStatus: null,
    climateHistory: null,
    climateLocationKey: null,
    vacation: {
      destination: { ...CG.CONFIG.NEPAL_HUBS[1] }, // Default Pokhara for travel exploration
      arrivalDate: null,
      departureDate: null,
      assessment: null,
      loading: false,
      error: null
    },
    lastUpdated: null,
    loadingDashboard: false,
    loadingClimate: false
  };

  CG.utils = {
    toFahrenheit(c) {
      return (c * 9) / 5 + 32;
    },

    convertTemp(c) {
      if (c === null || c === undefined || Number.isNaN(Number(c))) return null;
      return CG.state.unit === 'F' ? CG.utils.toFahrenheit(Number(c)) : Number(c);
    },

    formatTemp(c, decimals = 1) {
      const val = CG.utils.convertTemp(c);
      if (val === null) return '--';
      return `${val.toFixed(decimals)}°${CG.state.unit}`;
    },

    formatTempDelta(deltaC, decimals = 2) {
      if (deltaC === null || deltaC === undefined || Number.isNaN(Number(deltaC))) return '--';
      const val = CG.state.unit === 'F' ? Number(deltaC) * (9 / 5) : Number(deltaC);
      const sign = val >= 0 ? '+' : '';
      return `${sign}${val.toFixed(decimals)}°${CG.state.unit}`;
    },

    formatWind(kmh) {
      if (kmh === null || kmh === undefined || Number.isNaN(Number(kmh))) return '--';
      if (CG.state.unit === 'F') {
        return `${(Number(kmh) * 0.621371).toFixed(1)} mph`;
      }
      return `${Number(kmh).toFixed(1)} km/h`;
    },

    formatPrecip(mm) {
      if (mm === null || mm === undefined || Number.isNaN(Number(mm))) return '--';
      return `${Number(mm).toFixed(1)} mm`;
    },

    formatTime(isoString) {
      if (!isoString) return '--';
      const parts = isoString.split('T');
      return parts[1] ? parts[1].slice(0, 5) : isoString;
    },

    formatDayShort(dateStr) {
      const [y, m, d] = dateStr.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      return dt.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC'
      });
    },

    formatLocationName(loc) {
      if (!loc) return 'Unknown Location';
      const parts = [loc.name];
      if (loc.admin1 && loc.admin1 !== loc.name) parts.push(loc.admin1);
      if (loc.country) parts.push(loc.country);
      return parts.join(', ');
    },

    locationKey(loc) {
      return `${Number(loc.latitude).toFixed(3)},${Number(loc.longitude).toFixed(3)}`;
    },

    escapeHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    },

    isoDateOffset(days) {
      const dt = new Date();
      dt.setDate(dt.getDate() + days);
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    },

    diffDaysInclusive(startIso, endIso) {
      const s = new Date(`${startIso}T00:00:00Z`);
      const e = new Date(`${endIso}T00:00:00Z`);
      return Math.round((e - s) / 86400000) + 1;
    }
  };
})(window);
