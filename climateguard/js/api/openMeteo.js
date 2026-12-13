/**
 * Open-Meteo Live API Client
 * Forecast, Air Quality, Historical Archive, Geocoding & Reverse Geocoding
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  async function fetchJson(url, timeoutMs = 12000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        let detail = `HTTP ${response.status}`;
        try {
          const errJson = await response.json();
          if (errJson && errJson.reason) detail = errJson.reason;
        } catch (_) {
          // ignore non-JSON body
        }
        throw new Error(detail);
      }
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  CG.api = {
    async searchLocations(query) {
      const q = (query || '').trim();
      if (q.length < 2) return [];
      const url = `${CG.CONFIG.APIS.GEOCODING}?name=${encodeURIComponent(q)}&count=8&language=en&format=json`;
      const data = await fetchJson(url, 8000);
      return Array.isArray(data.results) ? data.results : [];
    },

    async reverseGeocode(lat, lon) {
      try {
        const url = `${CG.CONFIG.APIS.REVERSE_GEOCODE}?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`;
        const data = await fetchJson(url, 6000);
        const addr = data.address || {};
        const name =
          addr.city ||
          addr.town ||
          addr.village ||
          addr.municipality ||
          addr.county ||
          data.name ||
          'Current Location';
        return {
          name,
          admin1: addr.state || addr.region || addr.province || '',
          country: addr.country || '',
          country_code: (addr.country_code || '').toUpperCase(),
          latitude: Number(lat),
          longitude: Number(lon)
        };
      } catch (_) {
        return {
          name: 'Current Location',
          admin1: `${Number(lat).toFixed(2)}°, ${Number(lon).toFixed(2)}°`,
          country: '',
          country_code: '',
          latitude: Number(lat),
          longitude: Number(lon)
        };
      }
    },

    async fetchWeatherForecast(lat, lon) {
      const params = new URLSearchParams({
        latitude: String(lat),
        longitude: String(lon),
        timezone: 'auto',
        forecast_days: String(CG.CONFIG.FORECAST_WINDOW_DAYS),
        current: [
          'temperature_2m',
          'relative_humidity_2m',
          'apparent_temperature',
          'is_day',
          'precipitation',
          'rain',
          'weather_code',
          'cloud_cover',
          'wind_speed_10m',
          'wind_direction_10m',
          'wind_gusts_10m'
        ].join(','),
        hourly: [
          'temperature_2m',
          'relative_humidity_2m',
          'apparent_temperature',
          'precipitation_probability',
          'precipitation',
          'weather_code',
          'wind_speed_10m',
          'uv_index'
        ].join(','),
        daily: [
          'weather_code',
          'temperature_2m_max',
          'temperature_2m_min',
          'apparent_temperature_max',
          'apparent_temperature_min',
          'sunrise',
          'sunset',
          'uv_index_max',
          'precipitation_sum',
          'rain_sum',
          'precipitation_probability_max',
          'wind_speed_10m_max',
          'wind_gusts_10m_max'
        ].join(',')
      });

      return fetchJson(`${CG.CONFIG.APIS.WEATHER}?${params.toString()}`, 12000);
    },

    async fetchAirQuality(lat, lon) {
      const params = new URLSearchParams({
        latitude: String(lat),
        longitude: String(lon),
        timezone: 'auto',
        forecast_days: '7',
        current: [
          'us_aqi',
          'european_aqi',
          'pm10',
          'pm2_5',
          'carbon_monoxide',
          'nitrogen_dioxide',
          'ozone',
          'uv_index'
        ].join(','),
        hourly: ['pm10', 'pm2_5', 'us_aqi', 'uv_index'].join(',')
      });

      return fetchJson(`${CG.CONFIG.APIS.AIR_QUALITY}?${params.toString()}`, 12000);
    },

    async fetchHistoricalArchive(lat, lon, startDate, endDate) {
      const params = new URLSearchParams({
        latitude: String(lat),
        longitude: String(lon),
        start_date: startDate,
        end_date: endDate,
        timezone: 'auto',
        daily: [
          'temperature_2m_mean',
          'temperature_2m_max',
          'temperature_2m_min',
          'precipitation_sum',
          'wind_speed_10m_max'
        ].join(',')
      });

      return fetchJson(`${CG.CONFIG.APIS.ARCHIVE}?${params.toString()}`, 18000);
    },

    /**
     * Resolves the current local UV index from Air Quality current or Weather hourly series.
     */
    resolveCurrentUv(weather, airQuality) {
      if (airQuality && airQuality.current && airQuality.current.uv_index !== null && airQuality.current.uv_index !== undefined) {
        return airQuality.current.uv_index;
      }
      if (weather && weather.hourly && Array.isArray(weather.hourly.time)) {
        const currentTime = weather.current && weather.current.time ? weather.current.time.slice(0, 13) : null;
        if (currentTime) {
          const idx = weather.hourly.time.findIndex((t) => t.startsWith(currentTime));
          if (idx >= 0 && weather.hourly.uv_index[idx] !== null && weather.hourly.uv_index[idx] !== undefined) {
            return weather.hourly.uv_index[idx];
          }
        }
      }
      if (weather && weather.daily && Array.isArray(weather.daily.uv_index_max)) {
        return weather.daily.uv_index_max[0];
      }
      return null;
    }
  };
})(window);
