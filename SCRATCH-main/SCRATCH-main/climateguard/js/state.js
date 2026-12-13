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
    chatContext: {
      lastLocation: null,
      lastIntent: null,
      history: []
    },
    vacation: {
      origin: { ...CG.CONFIG.NEPAL_HUBS[0] },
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

    formatPrecip(mm, decimals = 1) {
      if (mm === null || mm === undefined || Number.isNaN(Number(mm))) return '--';
      return `${Number(mm).toFixed(decimals)} mm`;
    },

    formatWindDirection(deg) {
      if (deg === null || deg === undefined || Number.isNaN(Number(deg))) return '--';
      const norm = ((Number(deg) % 360) + 360) % 360;
      const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
      const compass = dirs[Math.round(norm / 22.5) % 16];
      return `${compass} (${Math.round(norm)}°)`;
    },

    formatPressure(hpa) {
      if (hpa === null || hpa === undefined || Number.isNaN(Number(hpa))) return '--';
      return `${Number(hpa).toFixed(1)} hPa`;
    },

    formatVisibility(meters) {
      if (meters === null || meters === undefined || Number.isNaN(Number(meters))) return '--';
      const m = Number(meters);
      if (m >= 1000) return `${(m / 1000).toFixed(1)} km`;
      return `${Math.round(m)} m`;
    },

    formatDurationSeconds(sec) {
      if (sec === null || sec === undefined || Number.isNaN(Number(sec))) return '--';
      const totalMins = Math.round(Number(sec) / 60);
      const hrs = Math.floor(totalMins / 60);
      const mins = totalMins % 60;
      return `${hrs}h ${String(mins).padStart(2, '0')}m`;
    },

    getElevation(location, weather) {
      if (location && location.elevation !== null && location.elevation !== undefined && !Number.isNaN(Number(location.elevation))) {
        return Number(location.elevation);
      }
      if (weather && weather.elevation !== null && weather.elevation !== undefined && !Number.isNaN(Number(weather.elevation))) {
        return Number(weather.elevation);
      }
      return null;
    },

    localDateIso(weather, offsetDays = 0) {
      const baseStr = weather && weather.current && weather.current.time
        ? weather.current.time.slice(0, 10)
        : CG.utils.isoDateOffset(0);
      if (offsetDays === 0) return baseStr;
      const [y, m, d] = baseStr.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
      return dt.toISOString().slice(0, 10);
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
