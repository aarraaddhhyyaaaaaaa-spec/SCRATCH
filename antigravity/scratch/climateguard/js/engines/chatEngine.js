/**
 * ClimateGuard AI Chatbot Engine
 * Natural-language query interpreter grounded in live Open-Meteo, Air Quality,
 * Health, Vacation Suitability, DHM Nepal, and 30-Year Climate engines.
 * Supports optional user-provided Gemini API key for conversational synthesis,
 * while working 100% out-of-the-box with zero API key.
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  const MONTH_MAP = {
    january: 1, jan: 1,
    february: 2, feb: 2,
    march: 3, mar: 3,
    april: 4, apr: 4,
    may: 5,
    june: 6, jun: 6,
    july: 7, jul: 7,
    august: 8, aug: 8,
    september: 9, sep: 9, sept: 9,
    october: 10, oct: 10,
    november: 11, nov: 11,
    december: 12, dec: 12
  };

  function extractDatesFromQuery(text) {
    // 1. Explicit YYYY-MM-DD dates
    const isoMatches = text.match(/\b\d{4}-\d{2}-\d{2}\b/g);
    if (isoMatches && isoMatches.length >= 2) {
      return { arrivalDate: isoMatches[0], departureDate: isoMatches[1] };
    }
    if (isoMatches && isoMatches.length === 1) {
      return { arrivalDate: isoMatches[0], departureDate: isoMatches[0] };
    }

    const lower = text.toLowerCase();

    // 2. Relative terms ("tomorrow", "this weekend", "next week")
    if (/\btomorrow\b/.test(lower)) {
      const d = CG.utils.isoDateOffset(1);
      return { arrivalDate: d, departureDate: d };
    }
    if (/\bweekend\b/.test(lower)) {
      const now = new Date();
      const day = now.getDay(); // 0 Sun .. 6 Sat
      const daysUntilSat = (6 - day + 7) % 7 || 7;
      return {
        arrivalDate: CG.utils.isoDateOffset(daysUntilSat),
        departureDate: CG.utils.isoDateOffset(daysUntilSat + 1)
      };
    }
    if (/\bnext week\b/.test(lower)) {
      return {
        arrivalDate: CG.utils.isoDateOffset(5),
        departureDate: CG.utils.isoDateOffset(9)
      };
    }

    // 3. Month name ("in July", "during October")
    for (const [mName, mNum] of Object.entries(MONTH_MAP)) {
      const re = new RegExp(`\\b${mName}\\b`, 'i');
      if (re.test(lower)) {
        const now = new Date();
        let year = now.getFullYear();
        if (mNum < now.getMonth() + 1) year += 1;
        const mm = String(mNum).padStart(2, '0');
        return {
          arrivalDate: `${year}-${mm}-10`,
          departureDate: `${year}-${mm}-15`
        };
      }
    }

    return null;
  }

  /**
   * Attempts to extract a city/destination name from natural language like:
   * "weather in Pokhara", "visit Mustang in October", "AQI for New Delhi?"
   */
  async function resolveMentionedLocation(queryText) {
    const lower = queryText.toLowerCase();

    // Check known Nepal & Global hubs first for instant exact matching
    const allHubs = [...CG.CONFIG.NEPAL_HUBS, ...(CG.CONFIG.GLOBAL_HUBS || [])];
    for (const hub of allHubs) {
      const shortName = hub.name.split('(')[0].trim().toLowerCase();
      if (lower.includes(shortName)) {
        return hub;
      }
    }
    if (/\bmustang\b/i.test(lower)) {
      return CG.CONFIG.NEPAL_HUBS.find((h) => h.name.includes('Mustang'));
    }
    if (/\bchitwan\b/i.test(lower)) {
      return CG.CONFIG.NEPAL_HUBS.find((h) => h.name.includes('Chitwan'));
    }

    // Pattern match prepositions ("in <City>", "for <City>", "to <City>", "at <City>")
    const match = queryText.match(/\b(?:in|for|to|at|visit|visiting|about)\s+([A-Z][a-zA-Z\s-]{2,28})/);
    if (match && match[1]) {
      const candidate = match[1]
        .replace(/\b(today|tomorrow|now|next|this|week|weekend|weather|climate|forecast|aqi|during|from|on)\b.*/i, '')
        .trim();
      if (candidate.length >= 2) {
        try {
          const hits = await CG.api.searchLocations(candidate);
          if (hits && hits.length > 0) return hits[0];
        } catch (_) {
          // fall back to active location
        }
      }
    }

    return CG.state.location;
  }

  async function ensureLiveBundle(targetLoc) {
    const activeKey = CG.utils.locationKey(CG.state.location);
    const targetKey = CG.utils.locationKey(targetLoc);

    if (activeKey === targetKey && CG.state.weather) {
      return {
        location: CG.state.location,
        weather: CG.state.weather,
        airQuality: CG.state.airQuality,
        dhmStatus: CG.state.dhmStatus
      };
    }

    const [weather, airQuality, dhmStatus] = await Promise.all([
      CG.api.fetchWeatherForecast(targetLoc.latitude, targetLoc.longitude),
      CG.api.fetchAirQuality(targetLoc.latitude, targetLoc.longitude).catch(() => null),
      CG.dhm.fetchOfficialNepalStatus(targetLoc)
    ]);

    return { location: targetLoc, weather, airQuality, dhmStatus };
  }

  function detectIntent(text) {
    const q = text.toLowerCase();

    if (/difference.*weather.*climate|weather\s+(vs|versus|and)\s+climate|what is climate/.test(q)) {
      return 'weather_vs_climate';
    }
    if (/climate\s*(change|history|trend)|30[- ]year|warming|historical\s*(temp|rain|trend)|monsoon\s*shift/.test(q)) {
      return 'climate_history';
    }
    if (/vacation|travel|trip|visit|holiday|suitable|suitability|good time|go to|pack/.test(q) || extractDatesFromQuery(text)) {
      // Distinguish "forecast tomorrow" from travel suitability if explicitly asking about weather/rain tomorrow
      if (/suitab|vacation|travel|trip|visit|holiday|good time/.test(q) || /\b\d{4}-\d{2}-\d{2}\b/.test(q) || /\b(january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(q)) {
        return 'vacation';
      }
    }
    if (/health|hydrat|water|drink|exercise|run|jog|trek|hike|sunscreen|uv|mask|safe to go out|precaution/.test(q)) {
      return 'health';
    }
    if (/aqi|air quality|pm2\.?5|pm10|pollution|smog|smoke|breath/.test(q)) {
      return 'air_quality';
    }
    if (/warning|alert|dhm|storm|hazard|flood|severe/.test(q)) {
      return 'warnings';
    }
    if (/forecast|week|tomorrow|7[- ]day|rain|umbrella|wind|humidity|sunrise|sunset|temp|weather/.test(q)) {
      return 'weather_forecast';
    }
    return 'general_summary';
  }

  async function callOptionalGemini(apiKey, userMessage, contextData) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const systemInstruction =
      'You are ClimateGuard AI, a helpful climate, weather, health-precaution, and travel-suitability assistant. ' +
      'Answer strictly using the live JSON data provided below. Never invent weather numbers, never prescribe fixed medical water amounts (state hydration needs vary individually), and never claim travel safety is guaranteed. Keep answers concise, structured, and user-friendly.';

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `${systemInstruction}\n\nLIVE_CLIMATEGUARD_DATA:\n${JSON.stringify(contextData)}\n\nUSER_QUERY:\n${userMessage}`
              }
            ]
          }
        ]
      })
    });

    if (!res.ok) {
      throw new Error(`Gemini API HTTP ${res.status}`);
    }
    const json = await res.json();
    const reply = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!reply) throw new Error('Empty AI model response.');
    return reply;
  }

  CG.chatEngine = {
    getSavedApiKey() {
      try {
        return localStorage.getItem('cg_gemini_key') || '';
      } catch (_) {
        return '';
      }
    },

    setSavedApiKey(key) {
      try {
        if (key && key.trim()) {
          localStorage.setItem('cg_gemini_key', key.trim());
        } else {
          localStorage.removeItem('cg_gemini_key');
        }
      } catch (_) {}
    },

    async answerQuery(userMessage) {
      const text = (userMessage || '').trim();
      if (!text) throw new Error('Please type a question.');

      const intent = detectIntent(text);
      const targetLoc = await resolveMentionedLocation(text);
      const bundle = await ensureLiveBundle(targetLoc);
      const { location, weather, airQuality, dhmStatus } = bundle;
      const locLabel = CG.utils.formatLocationName(location);

      const cur = weather.current || {};
      const daily = weather.daily || {};
      const wmo = CG.getWmoInfo(cur.weather_code, cur.is_day);
      const uvNow = CG.api.resolveCurrentUv(weather, airQuality);
      const aqi = airQuality?.current?.us_aqi ?? null;
      const pm25 = airQuality?.current?.pm2_5 ?? null;
      const pm10 = airQuality?.current?.pm10 ?? null;
      const hazards = CG.dhm.analyzeLiveHazards(weather, airQuality);

      // Prepare optional context snapshot for BYOK Gemini mode
      const apiKey = this.getSavedApiKey();

      let title = '';
      let bullets = [];
      let summary = '';
      let sourceLabel = 'Live Open-Meteo Telemetry';
      let actionTab = null;

      if (intent === 'weather_vs_climate') {
        title = 'Weather vs. Climate Explained';
        summary =
          'Weather describes short-term atmospheric conditions over minutes to days (such as today’s sky or rain), whereas climate describes 30+ year statistical averages and long-term shifts.';
        bullets = [
          `Weather right now in ${locLabel}: ${wmo.icon} ${wmo.label}, ${CG.utils.formatTemp(cur.temperature_2m)} (feels like ${CG.utils.formatTemp(cur.apparent_temperature)}).`,
          'Forecasts can predict specific weather events up to ~1–2 weeks ahead.',
          'Climate analysis tracks 30-year warming rates (°C/decade) and seasonal monsoon/dry-season rainfall shifts.'
        ];
        sourceLabel = 'ClimateGuard Knowledge + Live Weather';
        actionTab = { tab: 'climate', label: 'Open Climate History' };
      } else if (intent === 'climate_history') {
        const climateData =
          CG.state.climateHistory &&
          !CG.state.climateHistory.error &&
          CG.state.climateLocationKey === CG.utils.locationKey(location)
            ? CG.state.climateHistory
            : await CG.climateEngine.analyzeLocation(location);

        title = `30-Year Climate History — ${locLabel}`;
        summary = `From ${climateData.startYear} to ${climateData.endYear}, annual mean temperature shows a linear trend of ${CG.utils.formatTempDelta(climateData.warmingPerDecadeC)} per decade.`;
        bullets = [
          `Recent period (${climateData.recentLabel}) mean temp: ${CG.utils.formatTemp(climateData.recentMeanTempC)} vs baseline (${climateData.baselineLabel}): ${CG.utils.formatTemp(climateData.baselineMeanTempC)} (${CG.utils.formatTempDelta(climateData.tempAnomalyC)}).`,
          `Warmest year: ${climateData.warmestYear.year} (${CG.utils.formatTemp(climateData.warmestYear.tempC)}) · Coolest year: ${climateData.coolestYear.year} (${CG.utils.formatTemp(climateData.coolestYear.tempC)}).`,
          `Annual precipitation shifted from ${Math.round(climateData.baselinePrecipMm)} mm/yr to ${Math.round(climateData.recentPrecipMm)} mm/yr.`
        ];
        sourceLabel = 'Open-Meteo 30-Year Historical Archive';
        actionTab = { tab: 'climate', label: 'View Climate Charts' };
      } else if (intent === 'vacation') {
        const dates = extractDatesFromQuery(text) || {
          arrivalDate: CG.utils.isoDateOffset(1),
          departureDate: CG.utils.isoDateOffset(5)
        };
        const vac = await CG.vacationScorer.evaluateDestination(location, dates.arrivalDate, dates.departureDate);
        title = `Trip Suitability: ${locLabel} (${vac.rating} — ${vac.score}/100)`;
        summary =
          vac.mode === 'historical'
            ? `Dates (${vac.arrivalDate} to ${vac.departureDate}) are outside the 16-day forecast window, so this uses 5-year historical seasonal averages as context (not a prediction of future weather).`
            : `Live forecast suitability for ${vac.arrivalDate} to ${vac.departureDate} scores ${vac.score}/100 (${vac.rating}).`;
        bullets = [
          ...(vac.severeOverride ? [`⚠️ Severe Weather Override Active: ${vac.severeReasons.join('; ')}`] : []),
          ...vac.factors.map((f) => `${f.label} (${f.weight}): ${f.score}/100 — ${f.detail}`),
          'Note: Conditions can change rapidly; no destination is guaranteed safe or suitable.'
        ];
        sourceLabel = vac.mode === 'historical' ? '5-Year Historical Seasonal Context' : 'Live 16-Day Forecast + AQI';
        actionTab = { tab: 'vacation', label: 'Open Vacation Checker' };
      } else if (intent === 'health') {
        const act = /run|jog|trek|hike|strenuous|workout/.test(text.toLowerCase()) ? 'strenuous' : CG.state.activityLevel;
        const health = CG.healthEngine.evaluate(weather, airQuality, act);
        title = `Health & Hydration Guidance — ${locLabel} (${health.overallSeverity})`;
        summary = `Evaluated for "${health.activityLabel}" using live conditions (${CG.utils.formatTemp(cur.temperature_2m)}, feels like ${CG.utils.formatTemp(cur.apparent_temperature)}, ${cur.relative_humidity_2m}% humidity, UV ${uvNow !== null ? uvNow.toFixed(1) : '--'}, US AQI ${aqi !== null ? Math.round(aqi) : '--'}).`;
        bullets = [
          ...health.recommendations.map((r) => `[${r.severity}] ${r.title}: ${r.advice}`),
          'Hydration reminder: Fluid needs vary by individual, sweat rate, altitude, and health—no fixed medical water quota applies.'
        ];
        actionTab = { tab: 'health', label: 'Open Health Assistant' };
      } else if (intent === 'air_quality') {
        const aqiCls = CG.classifyAqi(aqi);
        title = `Air Quality Report — ${locLabel}`;
        summary =
          aqi !== null
            ? `Current US AQI is ${Math.round(aqi)} (${aqiCls.label}).`
            : 'Live air-quality readings are temporarily unavailable for this coordinate.';
        bullets = [
          `PM2.5: ${pm25 !== null ? `${pm25.toFixed(1)} µg/m³` : '--'} (WHO 24h guideline: 15 µg/m³)`,
          `PM10: ${pm10 !== null ? `${pm10.toFixed(1)} µg/m³` : '--'} (WHO 24h guideline: 45 µg/m³)`,
          aqi !== null && aqi >= 101
            ? 'Sensitive groups and heavy exercisers should reduce prolonged outdoor exertion or consider an N95/KN95 mask.'
            : 'Air quality is within acceptable levels for normal outdoor activity.'
        ];
        sourceLabel = 'Open-Meteo Air Quality API';
      } else if (intent === 'warnings') {
        title = `Warnings & Advisories — ${locLabel}`;
        summary = hazards.length
          ? `${hazards.length} live threshold advisory alert(s) detected.`
          : 'No immediate severe weather threshold alerts detected in live Open-Meteo data.';
        bullets = [
          ...hazards.map((h) => `[${h.severity === 'high-risk' ? 'High Risk' : 'Caution'}] ${h.title}: ${h.detail}`),
          ...(dhmStatus?.isNepal
            ? [
                dhmStatus.feedStatus === 'live' && dhmStatus.officialAlerts.length
                  ? `Official DHM/BIPAD feed: ${dhmStatus.officialAlerts.map((a) => a.title).join('; ')}`
                  : 'Official Nepal warnings: Check dhm.gov.np/mfd, bipadportal.gov.np, or call Nepal Weather Hotline 1155.'
              ]
            : [])
        ];
      } else {
        // weather_forecast or general_summary
        const aqiCls = CG.classifyAqi(aqi);
        const uvCls = CG.classifyUv(uvNow);
        const nextDays = (daily.time || []).slice(0, 3).map((dt, i) => {
          const dWmo = CG.getWmoInfo(daily.weather_code[i], 1);
          return `${i === 0 ? 'Today' : CG.utils.formatDayShort(dt)}: ${dWmo.icon} ${dWmo.label}, ${CG.utils.formatTemp(daily.temperature_2m_min[i], 0)}–${CG.utils.formatTemp(daily.temperature_2m_max[i], 0)}, Rain ${Math.round(daily.precipitation_probability_max[i] || 0)}%`;
        });
        title = `Live Conditions — ${locLabel}`;
        summary = `${wmo.icon} ${wmo.label} at ${CG.utils.formatTemp(cur.temperature_2m)} (feels like ${CG.utils.formatTemp(cur.apparent_temperature)}).`;
        bullets = [
          `Humidity: ${cur.relative_humidity_2m ?? '--'}% · Wind: ${CG.utils.formatWind(cur.wind_speed_10m)} · Precip: ${CG.utils.formatPrecip(cur.precipitation)}`,
          `UV Index: ${uvNow !== null ? uvNow.toFixed(1) : '--'} (${uvCls.label}) · US AQI: ${aqi !== null ? Math.round(aqi) : '--'} (${aqiCls.label})`,
          `Sunrise ${CG.utils.formatTime(daily.sunrise?.[0])} / Sunset ${CG.utils.formatTime(daily.sunset?.[0])}`,
          ...nextDays
        ];
      }

      // If user configured their own Gemini key, synthesize a natural conversational answer grounded in these exact facts
      let llmText = null;
      if (apiKey) {
        try {
          llmText = await callOptionalGemini(apiKey, text, {
            location: locLabel,
            intent,
            title,
            summary,
            facts: bullets,
            source: sourceLabel
          });
          sourceLabel = `${sourceLabel} + Gemini AI`;
        } catch (err) {
          bullets.push(`(Optional Gemini API note: ${err.message} — showing direct ClimateGuard live analysis instead.)`);
        }
      }

      return {
        title,
        summary,
        bullets,
        llmText,
        sourceLabel,
        actionTab,
        resolvedLocation: location
      };
    }
  };
})(window);
