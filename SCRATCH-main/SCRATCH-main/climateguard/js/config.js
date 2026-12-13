/**
 * ClimateGuard Configuration, Constants & Meteorological Classifications
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  CG.CONFIG = {
    APIS: {
      WEATHER: 'https://api.open-meteo.com/v1/forecast',
      AIR_QUALITY: 'https://air-quality-api.open-meteo.com/v1/air-quality',
      ARCHIVE: 'https://archive-api.open-meteo.com/v1/archive',
      GEOCODING: 'https://geocoding-api.open-meteo.com/v1/search',
      REVERSE_GEOCODE: 'https://nominatim.openstreetmap.org/reverse',
      DHM_MAIN: 'https://dhm.gov.np/',
      DHM_MFD: 'https://dhm.gov.np/mfd',
      BIPAD_ALERTS: 'https://bipadportal.gov.np/api/v1/alert/?format=json&limit=8'
    },
    FORECAST_WINDOW_DAYS: 16,
    CLIMATE_YEARS: 30,
    VACATION_WEIGHTS: {
      temperature: 0.30,
      rainfall: 0.25,
      airQuality: 0.20,
      uv: 0.10,
      wind: 0.15
    },
    NEPAL_HUBS: [
      {
        name: 'Kathmandu',
        admin1: 'Bagmati Province',
        country: 'Nepal',
        country_code: 'NP',
        latitude: 27.7172,
        longitude: 85.3240,
        elevation: 1400
      },
      {
        name: 'Pokhara',
        admin1: 'Gandaki Province',
        country: 'Nepal',
        country_code: 'NP',
        latitude: 28.2096,
        longitude: 83.9856,
        elevation: 822
      },
      {
        name: 'Bharatpur (Chitwan)',
        admin1: 'Bagmati Province',
        country: 'Nepal',
        country_code: 'NP',
        latitude: 27.6774,
        longitude: 84.4325,
        elevation: 208
      },
      {
        name: 'Lumbini',
        admin1: 'Lumbini Province',
        country: 'Nepal',
        country_code: 'NP',
        latitude: 27.4698,
        longitude: 83.2757,
        elevation: 150
      },
      {
        name: 'Namche Bazaar',
        admin1: 'Koshi Province (Khumbu)',
        country: 'Nepal',
        country_code: 'NP',
        latitude: 27.8069,
        longitude: 86.7140,
        elevation: 3440
      },
      {
        name: 'Jomsom (Mustang)',
        admin1: 'Gandaki Province',
        country: 'Nepal',
        country_code: 'NP',
        latitude: 28.7806,
        longitude: 83.7230,
        elevation: 2743
      },
      {
        name: 'Biratnagar',
        admin1: 'Koshi Province',
        country: 'Nepal',
        country_code: 'NP',
        latitude: 26.4525,
        longitude: 87.2718,
        elevation: 72
      }
    ],
    GLOBAL_HUBS: [
      { name: 'Tokyo', admin1: 'Tokyo', country: 'Japan', country_code: 'JP', latitude: 35.6762, longitude: 139.6503, elevation: 40 },
      { name: 'London', admin1: 'England', country: 'United Kingdom', country_code: 'GB', latitude: 51.5074, longitude: -0.1278, elevation: 11 },
      { name: 'New York', admin1: 'New York', country: 'United States', country_code: 'US', latitude: 40.7128, longitude: -74.0060, elevation: 10 },
      { name: 'Zurich', admin1: 'Zurich', country: 'Switzerland', country_code: 'CH', latitude: 47.3769, longitude: 8.5417, elevation: 408 },
      { name: 'Singapore', admin1: 'Central', country: 'Singapore', country_code: 'SG', latitude: 1.3521, longitude: 103.8198, elevation: 15 },
      { name: 'Sydney', admin1: 'New South Wales', country: 'Australia', country_code: 'AU', latitude: -33.8688, longitude: 151.2093, elevation: 19 },
      { name: 'Nairobi', admin1: 'Nairobi', country: 'Kenya', country_code: 'KE', latitude: -1.2921, longitude: 36.8219, elevation: 1795 },
      { name: 'Rio de Janeiro', admin1: 'Rio de Janeiro', country: 'Brazil', country_code: 'BR', latitude: -22.9068, longitude: -43.1729, elevation: 11 },
      { name: 'New Delhi', admin1: 'Delhi', country: 'India', country_code: 'IN', latitude: 28.6139, longitude: 77.2090, elevation: 216 },
      { name: 'Dubai', admin1: 'Dubai', country: 'United Arab Emirates', country_code: 'AE', latitude: 25.2048, longitude: 55.2708, elevation: 5 }
    ],
    WORLD_HUBS: [
      { name: 'Tokyo', admin1: 'Tokyo', country: 'Japan', country_code: 'JP', latitude: 35.6762, longitude: 139.6503, elevation: 40 },
      { name: 'London', admin1: 'England', country: 'United Kingdom', country_code: 'GB', latitude: 51.5074, longitude: -0.1278, elevation: 11 },
      { name: 'New York', admin1: 'New York', country: 'United States', country_code: 'US', latitude: 40.7128, longitude: -74.0060, elevation: 10 },
      { name: 'Zurich', admin1: 'Zurich', country: 'Switzerland', country_code: 'CH', latitude: 47.3769, longitude: 8.5417, elevation: 408 },
      { name: 'Singapore', admin1: 'Central', country: 'Singapore', country_code: 'SG', latitude: 1.3521, longitude: 103.8198, elevation: 15 },
      { name: 'Sydney', admin1: 'New South Wales', country: 'Australia', country_code: 'AU', latitude: -33.8688, longitude: 151.2093, elevation: 19 },
      { name: 'Dubai', admin1: 'Dubai', country: 'United Arab Emirates', country_code: 'AE', latitude: 25.2048, longitude: 55.2708, elevation: 5 },
      { name: 'Nairobi', admin1: 'Nairobi', country: 'Kenya', country_code: 'KE', latitude: -1.2921, longitude: 36.8219, elevation: 1795 },
      { name: 'Kathmandu', admin1: 'Bagmati Province', country: 'Nepal', country_code: 'NP', latitude: 27.7172, longitude: 85.3240, elevation: 1400 }
    ]
  };

  CG.WMO_CODES = {
    0: { label: 'Clear sky', icon: '☀️', severe: false },
    1: { label: 'Mainly clear', icon: '🌤️', severe: false },
    2: { label: 'Partly cloudy', icon: '⛅', severe: false },
    3: { label: 'Overcast', icon: '☁️', severe: false },
    45: { label: 'Fog', icon: '🌫️', severe: false },
    48: { label: 'Depositing rime fog', icon: '🌫️', severe: false },
    51: { label: 'Light drizzle', icon: '🌦️', severe: false },
    53: { label: 'Moderate drizzle', icon: '🌦️', severe: false },
    55: { label: 'Dense drizzle', icon: '🌧️', severe: false },
    56: { label: 'Light freezing drizzle', icon: '🌧️', severe: true },
    57: { label: 'Dense freezing drizzle', icon: '🌧️', severe: true },
    61: { label: 'Slight rain', icon: '🌧️', severe: false },
    63: { label: 'Moderate rain', icon: '🌧️', severe: false },
    65: { label: 'Heavy rain', icon: '⛈️', severe: true },
    66: { label: 'Light freezing rain', icon: '🧊', severe: true },
    67: { label: 'Heavy freezing rain', icon: '🧊', severe: true },
    71: { label: 'Slight snowfall', icon: '🌨️', severe: false },
    73: { label: 'Moderate snowfall', icon: '🌨️', severe: false },
    75: { label: 'Heavy snowfall', icon: '❄️', severe: true },
    77: { label: 'Snow grains', icon: '🌨️', severe: false },
    80: { label: 'Slight rain showers', icon: '🌦️', severe: false },
    81: { label: 'Moderate rain showers', icon: '🌧️', severe: false },
    82: { label: 'Violent rain showers', icon: '⛈️', severe: true },
    85: { label: 'Slight snow showers', icon: '🌨️', severe: false },
    86: { label: 'Heavy snow showers', icon: '❄️', severe: true },
    95: { label: 'Thunderstorm', icon: '⛈️', severe: true },
    96: { label: 'Thunderstorm with slight hail', icon: '⛈️', severe: true },
    99: { label: 'Thunderstorm with heavy hail', icon: '🌩️', severe: true }
  };

  CG.getWmoInfo = function (code, isDay) {
    const entry = CG.WMO_CODES[code] || { label: 'Variable conditions', icon: '🌡️', severe: false };
    let icon = entry.icon;
    if (isDay === 0 && code === 0) icon = '🌙';
    if (isDay === 0 && code === 1) icon = '🌙';
    return { ...entry, icon };
  };

  CG.classifyAqi = function (aqi) {
    if (aqi === null || aqi === undefined || Number.isNaN(Number(aqi))) {
      return { label: 'Unavailable', badge: 'badge-info', severity: 'normal' };
    }
    const v = Number(aqi);
    if (v <= 50) return { label: 'Good', badge: 'badge-good', severity: 'normal' };
    if (v <= 100) return { label: 'Moderate', badge: 'badge-caution', severity: 'caution' };
    if (v <= 150) return { label: 'Sensitive Groups', badge: 'badge-caution', severity: 'caution' };
    if (v <= 200) return { label: 'Unhealthy', badge: 'badge-high-risk', severity: 'high-risk' };
    if (v <= 300) return { label: 'Very Unhealthy', badge: 'badge-high-risk', severity: 'high-risk' };
    return { label: 'Hazardous', badge: 'badge-high-risk', severity: 'high-risk' };
  };

  CG.classifyUv = function (uv) {
    if (uv === null || uv === undefined || Number.isNaN(Number(uv))) {
      return { label: 'Unavailable', badge: 'badge-info', severity: 'normal' };
    }
    const v = Number(uv);
    if (v < 3) return { label: 'Low', badge: 'badge-good', severity: 'normal' };
    if (v < 6) return { label: 'Moderate', badge: 'badge-caution', severity: 'caution' };
    if (v < 8) return { label: 'High', badge: 'badge-caution', severity: 'caution' };
    if (v < 11) return { label: 'Very High', badge: 'badge-high-risk', severity: 'high-risk' };
    return { label: 'Extreme', badge: 'badge-high-risk', severity: 'high-risk' };
  };
})(window);
