/**
 * DHM Nepal & Live Severe Weather Hazard Synthesizer
 * Attempts live official Nepal alert retrieval where CORS permits and pairs it
 * with transparent live-model severe weather detection from Open-Meteo data.
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  CG.dhm = {
    async fetchOfficialNepalStatus(location) {
      const isNepal =
        location &&
        ((location.country_code || '').toUpperCase() === 'NP' ||
          (location.country || '').toLowerCase() === 'nepal');

      const base = {
        isNepal,
        portalUrl: CG.CONFIG.APIS.DHM_MFD,
        dhmMainUrl: CG.CONFIG.APIS.DHM_MAIN,
        hotline: '1155',
        feedStatus: 'not_applicable', // 'live' | 'cors_or_unavailable' | 'not_applicable'
        officialAlerts: [],
        checkedAt: new Date().toISOString()
      };

      if (!isNepal) {
        return base;
      }

      // Attempt live public Nepal disaster/meteorological alert feed (BIPAD Portal / NDRRMA)
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(CG.CONFIG.APIS.BIPAD_ALERTS, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const items = Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : [];
        const weatherRelated = items
          .filter((item) => {
            const text = `${item.title || ''} ${item.description || ''} ${item.hazard_name || ''}`.toLowerCase();
            return /rain|weather|flood|storm|wind|snow|cold|heat|dhm|lightning|hail|landslide/.test(text);
          })
          .slice(0, 4)
          .map((item) => ({
            title: item.title || 'Nepal Weather / Hazard Alert',
            description: item.description || '',
            published: item.created_on || item.started_on || null,
            source: 'Nepal BIPAD / DHM Public Feed'
          }));

        return {
          ...base,
          feedStatus: 'live',
          officialAlerts: weatherRelated
        };
      } catch (_) {
        return {
          ...base,
          feedStatus: 'cors_or_unavailable'
        };
      } finally {
        clearTimeout(timer);
      }
    },

    /**
     * Synthesizes live severe weather & environmental alerts directly from observed/forecast Open-Meteo data.
     */
    analyzeLiveHazards(weather, airQuality) {
      const alerts = [];
      if (!weather || !weather.current) return alerts;

      const cur = weather.current;
      const daily = weather.daily || {};
      const wmo = CG.getWmoInfo(cur.weather_code, cur.is_day);
      const aqi = airQuality && airQuality.current ? airQuality.current.us_aqi : null;
      const uv = CG.api.resolveCurrentUv(weather, airQuality);

      if (wmo.severe) {
        alerts.push({
          severity: 'high-risk',
          title: `Active Severe Weather: ${wmo.label}`,
          detail: `Live WMO weather code (${cur.weather_code}) indicates ${wmo.label.toLowerCase()}. Avoid exposed ridges, open water, and non-essential travel.`
        });
      }

      if (cur.wind_gusts_10m >= 60 || cur.wind_speed_10m >= 45) {
        alerts.push({
          severity: 'high-risk',
          title: 'Strong Wind / Gale Gusts',
          detail: `Current wind ${CG.utils.formatWind(cur.wind_speed_10m)} with gusts up to ${CG.utils.formatWind(cur.wind_gusts_10m)}.`
        });
      }

      if (Array.isArray(daily.precipitation_sum) && daily.precipitation_sum[0] >= 40) {
        alerts.push({
          severity: 'high-risk',
          title: 'Heavy Daily Rainfall Potential',
          detail: `Today's forecast precipitation total reaches ${CG.utils.formatPrecip(daily.precipitation_sum[0])}, raising localized flooding or landslide risk on steep slopes.`
        });
      }

      if (cur.apparent_temperature >= 38) {
        alerts.push({
          severity: 'high-risk',
          title: 'Extreme Heat Stress Conditions',
          detail: `Feels-like temperature is ${CG.utils.formatTemp(cur.apparent_temperature)}. Limit strenuous midday outdoor exertion.`
        });
      } else if (cur.temperature_2m <= -5) {
        alerts.push({
          severity: 'caution',
          title: 'Sub-Freezing / Cold Exposure Risk',
          detail: `Air temperature is ${CG.utils.formatTemp(cur.temperature_2m)}. Wear insulated layered protection and watch for icy trails.`
        });
      }

      if (aqi !== null && aqi >= 151) {
        const cls = CG.classifyAqi(aqi);
        alerts.push({
          severity: 'high-risk',
          title: `Air Quality Alert: ${cls.label} (US AQI ${Math.round(aqi)})`,
          detail: `Elevated particulate pollution can irritate airways during outdoor activity. Consider N95/KN95 protection and indoor ventilation.`
        });
      }

      if (uv !== null && uv >= 8) {
        alerts.push({
          severity: 'caution',
          title: `Very High / Extreme UV Exposure (UV ${uv.toFixed(1)})`,
          detail: `Unprotected skin and eyes face rapid UV damage, especially at higher Himalayan elevations.`
        });
      }

      const visibility = CG.api.resolveCurrentVisibility(weather);
      if (visibility !== null && visibility < 500) {
        alerts.push({
          severity: 'caution',
          title: `Low Visibility / Dense Fog (${CG.utils.formatVisibility(visibility)})`,
          detail: `Current surface visibility is ${CG.utils.formatVisibility(visibility)}. Allow extra braking distance and watch for flight or mountain road delays.`
        });
      }

      // Check next 12 hours for imminent severe storms if current sky is not already severe
      if (!wmo.severe && weather.hourly && Array.isArray(weather.hourly.time)) {
        const startIdx = CG.api.resolveCurrentHourIndex(weather);
        const endIdx = Math.min(weather.hourly.time.length, startIdx + 12);
        let imminentSevere = null;
        let maxGust12h = 0;
        let maxGustTime = null;
        for (let i = startIdx + 1; i < endIdx; i += 1) {
          const hCode = weather.hourly.weather_code?.[i];
          const hWmo = CG.getWmoInfo(hCode, 1);
          if (hWmo.severe && !imminentSevere) {
            imminentSevere = { time: weather.hourly.time[i], label: hWmo.label, code: hCode };
          }
          const hGust = Number(weather.hourly.wind_gusts_10m?.[i] || 0);
          if (hGust > maxGust12h) {
            maxGust12h = hGust;
            maxGustTime = weather.hourly.time[i];
          }
        }
        if (imminentSevere) {
          alerts.push({
            severity: 'caution',
            title: `Upcoming Severe Weather (~${CG.utils.formatTime(imminentSevere.time)}): ${imminentSevere.label}`,
            detail: `Hourly forecast indicates ${imminentSevere.label.toLowerCase()} (WMO ${imminentSevere.code}) developing within the next 12 hours.`
          });
        } else if (maxGust12h >= 60 && (cur.wind_gusts_10m || 0) < 60 && maxGustTime) {
          alerts.push({
            severity: 'caution',
            title: `Upcoming Gale Gusts (~${CG.utils.formatTime(maxGustTime)})`,
            detail: `Wind gusts are forecast to reach ${CG.utils.formatWind(maxGust12h)} within the next 12 hours.`
          });
        }
      }

      return alerts;
    }
  };
})(window);
