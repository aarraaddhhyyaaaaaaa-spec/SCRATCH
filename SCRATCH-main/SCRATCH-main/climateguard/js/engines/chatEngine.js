/**
 * ClimateGuard AI Chatbot Engine
 * High-accuracy natural-language query interpreter grounded in live Open-Meteo,
 * Air Quality, Health, Vacation Suitability, DHM Nepal, and 30-Year Climate engines.
 * - Case-insensitive multi-city & alias location extraction + conversational memory
 * - Full calendar date, relative window, and hour-of-day parsing
 * - Hourly, pollutant, statistical climate, and multi-city comparison support
 * - Optional Gemini API synthesis with native system_instruction, low temperature, and full telemetry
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

  const LOCATION_ALIASES = [
    { re: /\bmustang\b/i, match: (h) => h.name.includes('Mustang') },
    { re: /\bjomsom\b/i, match: (h) => h.name.includes('Jomsom') },
    { re: /\bchitwan\b/i, match: (h) => h.name.includes('Chitwan') },
    { re: /\bbharatpur\b/i, match: (h) => h.name.includes('Bharatpur') },
    { re: /\b(?:namche|everest|khumbu|lukla)\b/i, match: (h) => h.name.includes('Namche') },
    { re: /\bkatmandu\b/i, match: (h) => h.name === 'Kathmandu' },
    { re: /\bpokhara\b/i, match: (h) => h.name === 'Pokhara' },
    { re: /\blumbini\b/i, match: (h) => h.name === 'Lumbini' },
    { re: /\bbiratnagar\b/i, match: (h) => h.name === 'Biratnagar' },
    { re: /\bnew\s*delhi\b|\bdelhi\b/i, match: (h) => h.name === 'New Delhi' },
    { re: /\bnew\s*york\b|\bnyc\b/i, match: (h) => h.name === 'New York' },
    { re: /\brio\b|\brio\s*de\s*janeiro\b/i, match: (h) => h.name === 'Rio de Janeiro' }
  ];

  const STOPWORDS = new Set([
    'today', 'tomorrow', 'tonight', 'now', 'here', 'there', 'next', 'this', 'last',
    'week', 'weekend', 'month', 'year', 'morning', 'afternoon', 'evening', 'night',
    'noon', 'midday', 'weather', 'climate', 'forecast', 'aqi', 'air', 'quality',
    'temp', 'temperature', 'rain', 'uv', 'wind', 'humidity', 'during', 'from', 'on',
    'the', 'a', 'an', 'my', 'your', 'our', 'outside', 'indoors', 'outdoors', 'out',
    'run', 'jog', 'walk', 'hike', 'trek', 'workout', 'exercise', 'trip', 'vacation',
    'holiday', 'travel', 'visit', 'go', 'going', 'summer', 'winter', 'spring',
    'autumn', 'fall', 'monsoon', 'january', 'jan', 'february', 'feb', 'march', 'mar',
    'april', 'apr', 'may', 'june', 'jun', 'july', 'jul', 'august', 'aug',
    'september', 'sep', 'sept', 'october', 'oct', 'november', 'nov', 'december', 'dec',
    'good', 'bad', 'safe', 'best', 'worst', 'compare', 'between', 'what', 'when',
    'where', 'how', 'why', 'which', 'should', 'can', 'will', 'does', 'is', 'are',
    'right', 'currently', 'hours', 'hour', 'days', 'day', 'pm25', 'pm10', 'sun', 'pack'
  ]);

  function daysInMonth(year, month) {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  function extractTimeOfDay(text) {
    const q = text.toLowerCase();
    const m24 = q.match(/\b(?:at|around|by)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
    if (m24) {
      let hr = Number(m24[1]);
      const ap = m24[3];
      if (ap === 'pm' && hr < 12) hr += 12;
      if (ap === 'am' && hr === 12) hr = 0;
      if (hr >= 0 && hr <= 23) {
        return { label: `${String(hr).padStart(2, '0')}:00`, startHour: hr, endHour: hr };
      }
    }
    if (/\b(?:this\s+)?morning\b/.test(q)) return { label: 'Morning (07:00–11:00)', startHour: 7, endHour: 11 };
    if (/\b(?:noon|midday)\b/.test(q)) return { label: 'Midday (11:00–14:00)', startHour: 11, endHour: 14 };
    if (/\b(?:this\s+)?afternoon\b/.test(q)) return { label: 'Afternoon (13:00–17:00)', startHour: 13, endHour: 17 };
    if (/\b(?:this\s+)?evening\b/.test(q)) return { label: 'Evening (17:00–20:00)', startHour: 17, endHour: 20 };
    if (/\btonight\b|\bnight\b/.test(q)) return { label: 'Tonight (20:00–23:00)', startHour: 20, endHour: 23 };
    return null;
  }

  function extractDatesFromQuery(text) {
    // 1. Explicit YYYY-MM-DD dates
    const isoMatches = text.match(/\b\d{4}-\d{2}-\d{2}\b/g);
    if (isoMatches && isoMatches.length >= 2) {
      return { arrivalDate: isoMatches[0], departureDate: isoMatches[1], explicit: true };
    }
    if (isoMatches && isoMatches.length === 1) {
      return { arrivalDate: isoMatches[0], departureDate: isoMatches[0], explicit: true };
    }

    const lower = text.toLowerCase();
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;
    const curDay = now.getDate();

    // 2. "Month Day to/through/- Day" or "Month Day" (e.g., "Oct 12 to 18", "July 5", "12 Oct")
    const monthNamesPattern = Object.keys(MONTH_MAP).join('|');
    const rangeRegex = new RegExp(`\\b(${monthNamesPattern})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:to|through|until|-)\\s*(?:(${monthNamesPattern})\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i');
    const rangeMatch = lower.match(rangeRegex);
    if (rangeMatch) {
      const m1 = MONTH_MAP[rangeMatch[1].toLowerCase()];
      const d1 = Number(rangeMatch[2]);
      const m2 = rangeMatch[3] ? MONTH_MAP[rangeMatch[3].toLowerCase()] : m1;
      const d2 = Number(rangeMatch[4]);
      let y1 = curYear;
      if (m1 < curMonth || (m1 === curMonth && d1 < curDay)) y1 += 1;
      let y2 = m2 < m1 ? y1 + 1 : y1;
      const arr = `${y1}-${String(m1).padStart(2, '0')}-${String(Math.min(d1, daysInMonth(y1, m1))).padStart(2, '0')}`;
      const dep = `${y2}-${String(m2).padStart(2, '0')}-${String(Math.min(d2, daysInMonth(y2, m2))).padStart(2, '0')}`;
      return { arrivalDate: arr, departureDate: dep, explicit: true };
    }

    const singleDayMonthRe = new RegExp(`\\b(?:(${monthNamesPattern})\\s+(\\d{1,2})(?:st|nd|rd|th)?|(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${monthNamesPattern}))\\b`, 'i');
    const singleMatch = lower.match(singleDayMonthRe);
    if (singleMatch) {
      const mName = (singleMatch[1] || singleMatch[4]).toLowerCase();
      const dayNum = Number(singleMatch[2] || singleMatch[3]);
      const mNum = MONTH_MAP[mName];
      if (dayNum >= 1 && dayNum <= 31) {
        let y = curYear;
        if (mNum < curMonth || (mNum === curMonth && dayNum < curDay)) y += 1;
        const clamped = Math.min(dayNum, daysInMonth(y, mNum));
        const iso = `${y}-${String(mNum).padStart(2, '0')}-${String(clamped).padStart(2, '0')}`;
        return { arrivalDate: iso, departureDate: iso, explicit: true };
      }
    }

    // 3. Relative terms
    if (/\bday after tomorrow\b/.test(lower)) {
      const d = CG.utils.isoDateOffset(2);
      return { arrivalDate: d, departureDate: d, relative: 'day_after_tomorrow' };
    }
    if (/\btomorrow\b/.test(lower)) {
      const d = CG.utils.isoDateOffset(1);
      return { arrivalDate: d, departureDate: d, relative: 'tomorrow' };
    }
    if (/\btoday\b|\btonight\b|\bthis (?:morning|afternoon|evening)\b/.test(lower)) {
      const d = CG.utils.isoDateOffset(0);
      return { arrivalDate: d, departureDate: d, relative: 'today' };
    }
    const inNDays = lower.match(/\bin\s+(\d{1,2})\s+days?\b/);
    if (inNDays) {
      const n = Math.min(30, Math.max(1, Number(inNDays[1])));
      const d = CG.utils.isoDateOffset(n);
      return { arrivalDate: d, departureDate: d, relative: 'in_n_days' };
    }
    const nextNDays = lower.match(/\bnext\s+(\d{1,2})\s+days?\b/);
    if (nextNDays) {
      const n = Math.min(31, Math.max(1, Number(nextNDays[1])));
      return {
        arrivalDate: CG.utils.isoDateOffset(0),
        departureDate: CG.utils.isoDateOffset(n - 1),
        relative: 'next_n_days'
      };
    }
    if (/\bweekend\b/.test(lower)) {
      const day = now.getDay();
      const daysUntilSat = (6 - day + 7) % 7 || 7;
      return {
        arrivalDate: CG.utils.isoDateOffset(daysUntilSat),
        departureDate: CG.utils.isoDateOffset(daysUntilSat + 1),
        relative: 'weekend'
      };
    }
    if (/\bnext week\b/.test(lower)) {
      const day = now.getDay(); // 0 Sun .. 6 Sat
      const daysUntilNextMon = ((8 - day) % 7) || 7;
      return {
        arrivalDate: CG.utils.isoDateOffset(daysUntilNextMon),
        departureDate: CG.utils.isoDateOffset(daysUntilNextMon + 4),
        relative: 'next_week'
      };
    }
    if (/\bthis week\b/.test(lower)) {
      return {
        arrivalDate: CG.utils.isoDateOffset(0),
        departureDate: CG.utils.isoDateOffset(6),
        relative: 'this_week'
      };
    }

    // 4. Bare month name ("in October", "during July") -> evaluate entire month (up to 31 days) for accurate seasonal analysis
    for (const [mName, mNum] of Object.entries(MONTH_MAP)) {
      const re = new RegExp(`\\b${mName}\\b`, 'i');
      if (re.test(lower)) {
        let year = curYear;
        if (mNum < curMonth || (mNum === curMonth && curDay > 15)) year += 1;
        const mm = String(mNum).padStart(2, '0');
        const lastDay = daysInMonth(year, mNum);
        return {
          arrivalDate: `${year}-${mm}-01`,
          departureDate: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
          wholeMonth: mName,
          explicit: true
        };
      }
    }

    return null;
  }

  function cleanCandidateCity(raw) {
    if (!raw) return '';
    const tokens = raw
      .replace(/[?!.,;:'"()]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const kept = [];
    for (const tok of tokens) {
      if (STOPWORDS.has(tok.toLowerCase())) break;
      kept.push(tok);
      if (kept.length >= 3) break;
    }
    return kept.join(' ').trim();
  }

  async function geocodeBestMatch(candidate) {
    if (!candidate || candidate.length < 2) return null;
    try {
      const hits = await CG.api.searchLocations(candidate);
      if (!hits || !hits.length) return null;
      const lowerCand = candidate.toLowerCase();
      // Prefer exact name match + highest population / major place feature_code
      const ranked = [...hits].sort((a, b) => {
        const aExact = (a.name || '').toLowerCase() === lowerCand ? 1 : 0;
        const bExact = (b.name || '').toLowerCase() === lowerCand ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
        return (b.population || 0) - (a.population || 0);
      });
      return ranked[0];
    } catch (_) {
      return null;
    }
  }

  async function resolveLocationsFromQuery(queryText) {
    const lower = queryText.toLowerCase();
    const allHubs = [...CG.CONFIG.NEPAL_HUBS, ...(CG.CONFIG.GLOBAL_HUBS || [])];
    const found = [];
    const addUnique = (loc) => {
      if (!loc) return;
      const key = CG.utils.locationKey(loc);
      if (!found.some((x) => CG.utils.locationKey(x) === key)) {
        found.push(loc);
      }
    };

    // 1. Explicit "here" / "current location" forces active dashboard location
    if (/\b(?:here|my location|current location|current city)\b/i.test(lower)) {
      addUnique(CG.state.location);
    }

    // 2. Check aliases & known hubs (case-insensitive), preserving order of appearance in query
    const hubMatches = [];
    for (const alias of LOCATION_ALIASES) {
      const am = alias.re.exec(queryText);
      if (am) {
        const hub = allHubs.find(alias.match);
        if (hub) hubMatches.push({ pos: am.index, loc: hub });
      }
    }
    for (const hub of allHubs) {
      const shortName = hub.name.split('(')[0].trim().toLowerCase();
      const esc = shortName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const hm = new RegExp(`\\b${esc}\\b`, 'i').exec(queryText);
      if (hm) {
        hubMatches.push({ pos: hm.index, loc: hub });
      }
    }
    hubMatches.sort((a, b) => a.pos - b.pos).forEach((item) => addUnique(item.loc));

    if (found.length >= 2) return found.slice(0, 2);

    // 3. Extract from comparison pattern ("compare X and Y", "X vs Y", "between X and Y")
    const vsMatch = queryText.match(/\b([a-zA-Z][a-zA-Z\s-]{1,24}?)\s+(?:vs\.?|versus|or)\s+([a-zA-Z][a-zA-Z\s-]{1,24})/i);
    if (vsMatch) {
      const c1 = cleanCandidateCity(vsMatch[1]);
      const c2 = cleanCandidateCity(vsMatch[2]);
      const [h1, h2] = await Promise.all([geocodeBestMatch(c1), geocodeBestMatch(c2)]);
      addUnique(h1);
      addUnique(h2);
      if (found.length >= 2) return found.slice(0, 2);
    }

    // 4. Case-insensitive prepositions ("in <city>", "for <city>", "weather in <city>", "visit <city>")
    const prepRe = /\b(?:in|for|to|at|from|visit|visiting|about|around|near)\s+([a-zA-Z][a-zA-Z\s-]{1,32})/gi;
    let m;
    while ((m = prepRe.exec(queryText)) !== null) {
      const cand = cleanCandidateCity(m[1]);
      if (cand.length >= 2) {
        const hit = await geocodeBestMatch(cand);
        addUnique(hit);
        if (found.length >= 2) break;
      }
    }

    // 5. Prefix city pattern ("<city> weather", "<city> forecast", "<city> aqi", "<city> climate")
    if (found.length === 0) {
      const prefixRe = /\b([a-zA-Z][a-zA-Z\s-]{1,24}?)\s+(?:weather|forecast|aqi|air\s*quality|climate|temperature|temp|rain|uv)\b/i;
      const pm = queryText.match(prefixRe);
      if (pm && pm[1]) {
        const cand = cleanCandidateCity(pm[1]);
        if (cand.length >= 2) {
          addUnique(await geocodeBestMatch(cand));
        }
      }
    }

    // 6. Follow-up conversational memory or active dashboard location
    if (found.length === 0) {
      const fallbackLoc = CG.state.chatContext?.lastLocation || CG.state.location;
      addUnique(fallbackLoc);
    }

    return found.slice(0, 2);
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

    const enrichedLoc = { ...targetLoc };
    if ((enrichedLoc.elevation === null || enrichedLoc.elevation === undefined) && weather?.elevation !== undefined) {
      enrichedLoc.elevation = Number(weather.elevation);
    }

    return { location: enrichedLoc, weather, airQuality, dhmStatus };
  }

  function detectIntent(text, dates, timeOfDay, locationCount, previousIntent) {
    const q = text.toLowerCase().trim();

    const contextContinuation =
      /^(?:more|details|continue|go on|tell me more|more details|explain (?:that|it|more)|what does that mean|why(?: is that)?|what should i do|what do you recommend|suggest(?:ion)?|can you elaborate)[!.,?\s]*$/i.test(q) ||
      /\b(?:tell me more|more details|go on|continue|explain (?:that|it|more)|what does that mean|what do you recommend|can you elaborate)\b/i.test(q);
    if (contextContinuation && previousIntent && previousIntent !== 'conversational') {
      return previousIntent;
    }

    if (/^(?:hi+|hello+|hey+|namaste|hola|greetings|yo|sup|good\s*(?:morning|afternoon|evening)|how\s+are\s+you|how's\s+it\s+going|what's\s+up|who\s+are\s+you|what\s+can\s+you\s+do|help\s*(?:me)?|thanks?|thank\s+you|bye|goodbye|ok(?:ay)?|cool|great|awesome|nice|sure)[!.,?\s]*(?:\s+(?:bot|assistant|climateguard|there))?[!.,?\s]*$/i.test(q)) {
      return 'conversational';
    }
    if (/\b(?:hello|hi there|namaste|good morning|good afternoon|good evening|how are you|what can you do)\b/i.test(q) && q.split(/\s+/).length <= 6 && !/\b(weather|rain|aqi|temp|forecast|climate|trip|health|uv)\b/i.test(q)) {
      return 'conversational';
    }
    if (locationCount >= 2 && /\b(vs\.?|versus|compare|comparison|better|which|between)\b/.test(q)) {
      return 'compare';
    }
    if (/difference.*weather.*climate|weather\s+(vs|versus|and)\s+climate|what is climate/.test(q)) {
      return 'weather_vs_climate';
    }
    if (/^(?:should|can|may)\s+i\s+(?:go|head|step)\s+(?:out|outside)|^(?:is|would)\s+(?:it|this)\s+(?:safe|okay|ok)\s+(?:to\s+)?(?:go|head|step)\s+(?:out|outside)/.test(q)) {
      return 'health';
    }
    if (/climate\s*(change|history|trend)|30[- ]year|warming|historical\s*(temp|rain|trend)|monsoon\s*shift|r\^?2|decade/.test(q)) {
      return 'climate_history';
    }
    if (/vacation|travel|trip|visit|holiday|suitable|suitability|good time|should i go|pack/.test(q)) {
      return 'vacation';
    }
    if (dates && (dates.wholeMonth || dates.relative === 'next_week' || dates.relative === 'next_n_days')) {
      if (!/\b(weather|rain|temp|temperature|forecast|wind|uv|aqi)\b/.test(q)) {
        return 'vacation';
      }
    }
    if (/\b(best time|best hour|when should i|cleanest air|what hour|next \d+ hours|hourly)\b/.test(q) || timeOfDay) {
      return 'hourly_window';
    }
    if (dates && !/\b(today)\b/.test(q) && dates.relative !== 'today') {
      // Explicit date or tomorrow/weekend weather inquiry inside forecast window
      const maxForecast = CG.utils.isoDateOffset(CG.CONFIG.FORECAST_WINDOW_DAYS - 1);
      if (dates.departureDate <= maxForecast && /\b(weather|forecast|rain|umbrella|temp|temperature|cold|hot|wind|uv|sun|snow)\b/.test(q)) {
        return 'specific_date_weather';
      }
      if (dates.explicit || dates.relative === 'weekend') {
        return 'vacation';
      }
      return 'specific_date_weather';
    }
    if (/health|hydrat|water|drink|exercise|run|jog|trek|hike|sunscreen|mask|safe to go out|precaution|altitude/.test(q)) {
      return 'health';
    }
    if (/aqi|air quality|pm2\.?5|pm10|pollution|smog|smoke|breath|ozone|no2|so2|dust|carbon monoxide/.test(q)) {
      return 'air_quality';
    }
    if (/warning|alert|dhm|storm|hazard|flood|severe|fog|visibility/.test(q)) {
      return 'warnings';
    }
    if (/forecast|week|7[- ]day|rain|umbrella|wind|humidity|dew\s*point|pressure|sunrise|sunset|daylight|uv|temp|weather/.test(q)) {
      return 'weather_forecast';
    }
    return 'general_summary';
  }

  function buildCompactHourlySnapshot(weather, airQuality, count = 12) {
    if (!weather?.hourly?.time) return [];
    const startIdx = CG.api.resolveCurrentHourIndex(weather);
    const aqTimes = airQuality?.hourly?.time || [];
    const rows = [];
    for (let i = startIdx; i < Math.min(weather.hourly.time.length, startIdx + count); i += 1) {
      const t = weather.hourly.time[i];
      const aqIdx = aqTimes.indexOf(t);
      const wmo = CG.getWmoInfo(weather.hourly.weather_code?.[i], weather.hourly.is_day?.[i]);
      rows.push({
        time: t,
        condition: wmo.label,
        tempC: weather.hourly.temperature_2m?.[i],
        feelsLikeC: weather.hourly.apparent_temperature?.[i],
        dewPointC: weather.hourly.dew_point_2m?.[i],
        humidityPct: weather.hourly.relative_humidity_2m?.[i],
        rainProbPct: weather.hourly.precipitation_probability?.[i],
        precipMm: weather.hourly.precipitation?.[i],
        windKmh: weather.hourly.wind_speed_10m?.[i],
        gustKmh: weather.hourly.wind_gusts_10m?.[i],
        uv: weather.hourly.uv_index?.[i],
        visibilityM: weather.hourly.visibility?.[i],
        usAqi: aqIdx >= 0 ? airQuality.hourly.us_aqi?.[aqIdx] : null
      });
    }
    return rows;
  }

  function isOutdoorDecisionQuestion(text) {
    return /^(?:should|can|may)\s+i\s+(?:go|head|step)\s+(?:out|outside)|^(?:is|would)\s+(?:it|this)\s+(?:safe|okay|ok)\s+(?:to\s+)?(?:go|head|step)\s+(?:out|outside)/i.test(text.trim());
  }

  function isUmbrellaDecisionQuestion(text) {
    return /^(?:should|do|would|can|may)\s+(?:i|we)?\s*(?:take|carry|bring|need|use)\s+(?:an?\s+)?(?:umbrella|raincoat|rain\s*gear)|^(?:is|will)\s+(?:it|the\s+weather)\s+(?:rain|raining)|^(?:do|will)\s+i\s+need\s+(?:an?\s+)?(?:umbrella|raincoat)/i.test(text.trim());
  }

  function buildUmbrellaDecisionReply(weather, location, dates, timeOfDay) {
    const daily = weather?.daily || {};
    const targetDate = dates?.arrivalDate || CG.utils.localDateIso(weather, 0);
    const dailyIndex = (daily.time || []).indexOf(targetDate);
    let rainProb = dailyIndex >= 0 ? daily.precipitation_probability_max?.[dailyIndex] : null;
    let precipMm = dailyIndex >= 0 ? daily.precipitation_sum?.[dailyIndex] : null;

    if (timeOfDay) {
      const times = weather?.hourly?.time || [];
      const matching = [];
      times.forEach((time, idx) => {
        if (time.slice(0, 10) !== targetDate) return;
        const hour = Number(time.slice(11, 13));
        if (hour >= timeOfDay.startHour && hour <= timeOfDay.endHour) {
          matching.push({
            time,
            rainProb: weather.hourly.precipitation_probability?.[idx],
            precipMm: weather.hourly.precipitation?.[idx]
          });
        }
      });
      if (matching.length) {
        rainProb = Math.max(...matching.map((r) => Number(r.rainProb || 0)));
        precipMm = matching.reduce((sum, r) => sum + Number(r.precipMm || 0), 0);
      }
    }

    if (rainProb === null || rainProb === undefined) {
      rainProb = Number(daily.precipitation_probability_max?.[0] || 0);
    }
    if (precipMm === null || precipMm === undefined) {
      precipMm = Number(daily.precipitation_sum?.[0] || 0);
    }

    rainProb = Math.round(Number(rainProb || 0));
    precipMm = Number(precipMm || 0);
    const yes = rainProb >= 45 || precipMm >= 0.5;
    const title = yes
      ? (rainProb >= 80 ? 'Yes — take an umbrella' : 'Yes, but — carry an umbrella')
      : 'No — an umbrella is probably not needed';
    const reason = yes
      ? rainProb >= 80
        ? `rain is very likely (${rainProb}% chance)`
        : `rain is possible (${rainProb}% chance)`
      : `rain chance is low (${rainProb}%)`;
    const timeContext = timeOfDay ? ` for ${timeOfDay.label.toLowerCase()}` : '';

    return {
      title,
      summary: `${reason}${timeContext}. ${precipMm > 0 ? `Expected precipitation is about ${CG.utils.formatPrecip(precipMm)}.` : 'No meaningful precipitation is currently expected.'}`,
      bullets: [],
      sourceLabel: 'Open-Meteo Rain Forecast',
      followUps: [
        `What should I wear in ${location.name}?`,
        `Tell me more about today's weather in ${location.name}`
      ],
      resolvedLocation: location
    };
  }

  function buildOutdoorDecisionReply(weather, airQuality, location, timeOfDay) {
    const times = weather?.hourly?.time || [];
    const currentTime = weather?.current?.time || '';
    const startHour = timeOfDay?.startHour ?? Number(currentTime.slice(11, 13));
    const endHour = timeOfDay?.endHour ?? startHour;
    let targetIndex = -1;

    for (let i = 0; i < times.length; i += 1) {
      const t = times[i];
      const hour = Number(t.slice(11, 13));
      if (t >= currentTime && hour >= startHour && hour <= endHour) {
        targetIndex = i;
        break;
      }
    }

    if (targetIndex < 0) {
      return {
        title: 'I need a little more information',
        summary: 'The requested hour is outside the available forecast window. Try asking for today or one of the next 16 days.',
        bullets: [],
        sourceLabel: 'Open-Meteo Forecast Window',
        followUps: [`What is the weather in ${location.name} today?`],
        resolvedLocation: location
      };
    }

    const targetTime = times[targetIndex];
    const hourLabel = CG.utils.formatTime(targetTime);
    const tempC = weather.hourly.temperature_2m?.[targetIndex];
    const rainPct = weather.hourly.precipitation_probability?.[targetIndex];
    const windKmh = weather.hourly.wind_speed_10m?.[targetIndex];
    const weatherCode = weather.hourly.weather_code?.[targetIndex];
    const aqTimes = airQuality?.hourly?.time || [];
    const aqIndex = aqTimes.indexOf(targetTime);
    const aqi = aqIndex >= 0 ? airQuality.hourly.us_aqi?.[aqIndex] : null;
    const severeCode = [95, 96, 99].includes(Number(weatherCode));
    const highRain = rainPct !== null && rainPct !== undefined && Number(rainPct) >= 80;
    const highWind = windKmh !== null && windKmh !== undefined && Number(windKmh) >= 50;

    let verdict = 'Yes';
    let reason = 'the forecast looks suitable';
    if (aqi !== null && aqi !== undefined && Number(aqi) >= 151) {
      verdict = 'No';
      reason = `the forecast AQI is ${Math.round(aqi)}, which is unhealthy`;
    } else if (severeCode || highRain || highWind) {
      verdict = 'No';
      reason = severeCode ? 'severe weather is forecast' : highRain ? `rain probability is ${Math.round(rainPct)}%` : `wind could reach ${Math.round(windKmh)} km/h`;
    } else if (
      (aqi !== null && aqi !== undefined && Number(aqi) >= 101) ||
      (rainPct !== null && rainPct !== undefined && Number(rainPct) >= 60)
    ) {
      verdict = 'Yes, but';
      reason =
        aqi !== null && aqi !== undefined && Number(aqi) >= 101
          ? `AQI is ${Math.round(aqi)}, so take extra precautions`
          : `rain probability is ${Math.round(rainPct)}%, so carry an umbrella`;
    }

    const timeContext = timeOfDay ? timeOfDay.label.toLowerCase() : `at ${hourLabel}`;
    return {
      title: `${verdict} — ${timeContext}`,
      summary: `${reason}. At ${hourLabel}, it is ${CG.utils.formatTemp(tempC)} with ${Math.round(rainPct || 0)}% rain chance${aqi !== null && aqi !== undefined ? ` and AQI ${Math.round(aqi)}` : ''}.`,
      bullets: [],
      sourceLabel: 'Open-Meteo Hourly Forecast + Air Quality',
      followUps: [
        `What should I wear in ${location.name} then?`,
        `Tell me more about air quality in ${location.name}`
      ],
      resolvedLocation: location
    };
  }

  function buildFullTelemetryPayload(bundle, extraAnalysis = {}) {
    const { location, weather, airQuality, dhmStatus } = bundle;
    const cur = weather.current || {};
    const daily = weather.daily || {};
    const aqCur = airQuality?.current || {};
    const elevationM = CG.utils.getElevation(location, weather);

    return {
      location: {
        name: CG.utils.formatLocationName(location),
        latitude: location.latitude,
        longitude: location.longitude,
        elevationM,
        timezone: weather.timezone,
        timezoneAbbreviation: weather.timezone_abbreviation
      },
      preferredUnit: CG.state.unit,
      currentWeather: {
        observedAtLocal: cur.time,
        condition: CG.getWmoInfo(cur.weather_code, cur.is_day).label,
        weatherCode: cur.weather_code,
        temperatureC: cur.temperature_2m,
        apparentTemperatureC: cur.apparent_temperature,
        dewPointC: cur.dew_point_2m,
        relativeHumidityPct: cur.relative_humidity_2m,
        cloudCoverPct: cur.cloud_cover,
        precipitationMm: cur.precipitation,
        pressureMslHpa: cur.pressure_msl,
        surfacePressureHpa: cur.surface_pressure,
        windSpeedKmh: cur.wind_speed_10m,
        windGustsKmh: cur.wind_gusts_10m,
        windDirectionDeg: cur.wind_direction_10m,
        visibilityM: CG.api.resolveCurrentVisibility(weather),
        uvIndex: CG.api.resolveCurrentUv(weather, airQuality)
      },
      currentAirQuality: {
        usAqi: aqCur.us_aqi ?? null,
        europeanAqi: aqCur.european_aqi ?? null,
        pm25UgM3: aqCur.pm2_5 ?? null,
        pm10UgM3: aqCur.pm10 ?? null,
        ozoneUgM3: aqCur.ozone ?? null,
        no2UgM3: aqCur.nitrogen_dioxide ?? null,
        so2UgM3: aqCur.sulphur_dioxide ?? null,
        coUgM3: aqCur.carbon_monoxide ?? null,
        dustUgM3: aqCur.dust ?? null
      },
      daily7DayForecast: (daily.time || []).slice(0, 7).map((dateStr, i) => ({
        date: dateStr,
        condition: CG.getWmoInfo(daily.weather_code?.[i], 1).label,
        tempMaxC: daily.temperature_2m_max?.[i],
        tempMinC: daily.temperature_2m_min?.[i],
        apparentMaxC: daily.apparent_temperature_max?.[i],
        precipMm: daily.precipitation_sum?.[i],
        rainProbPct: daily.precipitation_probability_max?.[i],
        precipHours: daily.precipitation_hours?.[i],
        uvMax: daily.uv_index_max?.[i],
        windMaxKmh: daily.wind_speed_10m_max?.[i],
        gustMaxKmh: daily.wind_gusts_10m_max?.[i],
        sunrise: daily.sunrise?.[i],
        sunset: daily.sunset?.[i],
        daylightDurationSec: daily.daylight_duration?.[i]
      })),
      hourlyNext12h: buildCompactHourlySnapshot(weather, airQuality, 12),
      activeHazards: CG.dhm.analyzeLiveHazards(weather, airQuality),
      nepalOfficialStatus: dhmStatus?.isNepal ? dhmStatus : undefined,
      ...extraAnalysis
    };
  }

  async function callOptionalGemini(apiKey, userMessage, telemetryPayload, history = []) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const systemInstruction =
      'You are Vayu AI, an expert meteorological, air-quality, health-precaution, and climate-analytics assistant. ' +
      'Ground EVERY factual claim strictly in the LIVE_CLIMATEGUARD_TELEMETRY JSON provided in the latest turn. ' +
      'Rules:\n' +
      '1. Cite exact numbers, units, and timestamps/dates from the JSON (respect preferredUnit °C or °F, converting from °C accurately if °F is preferred).\n' +
      '2. Distinguish clearly between live observations, 1–16 day forecast data, 5-year historical seasonal context (not a prediction!), and 30-year climate reanalysis trends.\n' +
      '3. Never invent missing metrics or claim travel safety is guaranteed. Never prescribe fixed medical water volumes (state hydration needs vary individually).\n' +
      "4. Be concise, well-structured, and directly answer the user's exact question first.\n" +
      '5. Speak naturally and conversationally. Reference earlier turns when the user says "more," "why," "what should I do," or "tell me more."\n' +
      '6. If the request is ambiguous, ask one brief clarifying question instead of guessing.';

    const recentTurns = history.slice(-6).map((h) => ({
      role: h.role === 'user' ? 'user' : 'model',
      parts: [{ text: h.text }]
    }));

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemInstruction }] },
        generationConfig: { temperature: 0.2, maxOutputTokens: 900 },
        contents: [
          ...recentTurns,
          {
            role: 'user',
            parts: [
              {
                text: `LIVE_CLIMATEGUARD_TELEMETRY:\n${JSON.stringify(telemetryPayload)}\n\nUSER_QUERY:\n${userMessage}`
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

    clearContext() {
      CG.state.chatContext = { lastLocation: null, lastIntent: null, history: [] };
    },

    async answerQuery(userMessage) {
      const text = (userMessage || '').trim();
      if (!text) throw new Error('Please type a question.');

      const dates = extractDatesFromQuery(text);
      const timeOfDay = extractTimeOfDay(text);
      const locations = await resolveLocationsFromQuery(text);
      const primaryTarget = locations[0] || CG.state.location;
      const intent = detectIntent(
        text,
        dates,
        timeOfDay,
        locations.length,
        CG.state.chatContext.lastIntent
      );

      const bundle = await ensureLiveBundle(primaryTarget);
      const { location, weather, airQuality, dhmStatus } = bundle;
      const locLabel = CG.utils.formatLocationName(location);
      const elevationM = CG.utils.getElevation(location, weather);

      // Update conversational memory
      CG.state.chatContext.lastLocation = location;
      CG.state.chatContext.lastIntent = intent;

      const cur = weather.current || {};
      const daily = weather.daily || {};
      const wmo = CG.getWmoInfo(cur.weather_code, cur.is_day);
      const uvNow = CG.api.resolveCurrentUv(weather, airQuality);
      const visNow = CG.api.resolveCurrentVisibility(weather);
      const aqCur = airQuality?.current || {};
      const aqi = aqCur.us_aqi ?? null;
      const euAqi = aqCur.european_aqi ?? null;
      const pm25 = aqCur.pm2_5 ?? null;
      const pm10 = aqCur.pm10 ?? null;
      const ozone = aqCur.ozone ?? null;
      const no2 = aqCur.nitrogen_dioxide ?? null;
      const co = aqCur.carbon_monoxide ?? null;
      const so2 = aqCur.sulphur_dioxide ?? null;
      const hazards = CG.dhm.analyzeLiveHazards(weather, airQuality);

      const apiKey = this.getSavedApiKey();

      let title = '';
      let bullets = [];
      let summary = '';
      let sourceLabel = 'Live Open-Meteo Telemetry';
      let actionTab = null;
      let extraTelemetry = {};
      let followUps = [];

      if (isUmbrellaDecisionQuestion(text)) {
        const reply = buildUmbrellaDecisionReply(weather, location, dates, timeOfDay);
        const historyText = `${reply.title}\n${reply.summary}`;
        CG.state.chatContext.history.push({ role: 'user', text }, { role: 'bot', text: historyText });
        if (CG.state.chatContext.history.length > 12) {
          CG.state.chatContext.history = CG.state.chatContext.history.slice(-12);
        }
        return reply;
      }

      if (isOutdoorDecisionQuestion(text)) {
        const reply = buildOutdoorDecisionReply(weather, airQuality, location, timeOfDay);
        const historyText = `${reply.title}\n${reply.summary}`;
        CG.state.chatContext.history.push({ role: 'user', text }, { role: 'bot', text: historyText });
        if (CG.state.chatContext.history.length > 12) {
          CG.state.chatContext.history = CG.state.chatContext.history.slice(-12);
        }
        return reply;
      }

      if (intent === 'conversational') {
        const lowerQ = text.toLowerCase().trim();
        const aqiCls = CG.classifyAqi(aqi);
        const rainProb0 = Array.isArray(daily.precipitation_probability_max) ? Math.round(daily.precipitation_probability_max[0] || 0) : 0;

        if (/thank/.test(lowerQ)) {
          title = `You're welcome! 😊`;
          summary = `Happy to help! Anytime you want to check live conditions, hourly timing, air quality, or plan a trip for ${locLabel} or anywhere worldwide, just ask.`;
        } else if (/bye|goodbye/.test(lowerQ)) {
          title = `Stay safe & dry! 👋`;
          summary = `Check back anytime for updated live forecasts and air quality alerts in ${locLabel} or any city around the globe.`;
        } else if (/how are you|how's it going|what's up/.test(lowerQ)) {
          title = `I'm ready to help! 😊`;
          summary = `I'm doing well and connected to live weather data for ${locLabel}. Right now it is ${wmo.icon} ${wmo.label} at ${CG.utils.formatTemp(cur.temperature_2m)}, with US AQI ${aqi !== null ? Math.round(aqi) : '--'}. What would you like to explore?`;
        } else if (/^(?:ok(?:ay)?|cool|great|awesome|nice|sure)[!.,?\s]*$/.test(lowerQ)) {
          title = `Great — let's continue!`;
          summary = `We can explore ${locLabel} together. Ask for today's weather, the cleanest hour to go outside, air quality details, a trip check, or a 30-year climate trend.`;
        } else if (/who are you|what can you do|help/.test(lowerQ)) {
          title = `I'm Vayu AI — Here's How I Can Help 🌍`;
          summary = `Right now we're looking at ${locLabel} (${CG.utils.formatTemp(cur.temperature_2m)}, ${wmo.label}, US AQI ${aqi !== null ? Math.round(aqi) : '--'}). Ask me in plain English about:`;
          bullets = [
            `🌤️ Live & Hourly Timing: "Will it rain this afternoon?" or "Best hour to jog outside today"`,
            `🫁 Air Quality & Health: "Break down PM2.5 and ozone" or "Can I run outside right now?"`,
            `✈️ Trip Planning: "Is Tokyo good next week?" or "Compare Kathmandu vs Pokhara"`,
            `🌍 30-Year Climate Trends: "30-year warming trend here?" or "Weather vs climate"`
          ];
        } else {
          const timeGreet = (() => {
            const hr = cur.time ? Number(cur.time.slice(11, 13)) : new Date().getHours();
            if (hr < 12) return 'Good morning';
            if (hr < 17) return 'Good afternoon';
            return 'Good evening';
          })();
          title = `${timeGreet}! 👋 Welcome to Vayu AI`;
          summary = `I'm connected to live telemetry for ${locLabel}: currently ${wmo.icon} ${wmo.label} at ${CG.utils.formatTemp(cur.temperature_2m)} (feels like ${CG.utils.formatTemp(cur.apparent_temperature)}), ${rainProb0}% rain chance today, and ${aqi !== null ? `US AQI ${Math.round(aqi)} (${aqiCls.label})` : 'live weather updates ready'}. What would you like to explore?`;
          bullets = [
            `Ask me about ${location.name}'s air quality, hourly forecast, UV safety, or what to wear today.`,
            `Or ask about any city in the world — e.g. "Weather in Tokyo tomorrow" or "Compare London vs Zurich".`
          ];
        }
        sourceLabel = 'Vayu Interactive AI';
        followUps = [
          `What should I do outdoors right now in ${location.name}?`,
          `Tell me about today's weather in ${location.name}`,
          `Best hour to go outside today in ${location.name}?`,
          `Is ${location.name} good for a trip next week?`,
          `Compare ${location.name} vs Tokyo`
        ];
      } else if (intent === 'compare' && locations.length >= 2) {
        const bundleB = await ensureLiveBundle(locations[1]);
        const locB = bundleB.location;
        const curB = bundleB.weather.current || {};
        const aqiB = bundleB.airQuality?.current?.us_aqi ?? null;
        const uvB = CG.api.resolveCurrentUv(bundleB.weather, bundleB.airQuality);
        const wmoB = CG.getWmoInfo(curB.weather_code, curB.is_day);

        if (dates) {
          const [vacA, vacB] = await Promise.all([
            CG.vacationScorer.evaluateDestination(location, dates.arrivalDate, dates.departureDate),
            CG.vacationScorer.evaluateDestination(locB, dates.arrivalDate, dates.departureDate)
          ]);
          const winner = vacA.score >= vacB.score ? location.name : locB.name;
          title = `Trip Comparison: ${location.name} vs ${locB.name}`;
          summary = `For ${dates.arrivalDate} to ${dates.departureDate}, ${winner} scores higher (${Math.max(vacA.score, vacB.score)}/100 vs ${Math.min(vacA.score, vacB.score)}/100).`;
          bullets = [
            `${location.name}: ${vacA.score}/100 (${vacA.rating}) — ${vacA.factors[0].detail} ${vacA.factors[1].detail}`,
            `${locB.name}: ${vacB.score}/100 (${vacB.rating}) — ${vacB.factors[0].detail} ${vacB.factors[1].detail}`,
            `Mode: ${vacA.mode === 'historical' ? '5-year historical seasonal context (not a forecast)' : 'Live forecast'}`
          ];
          extraTelemetry = { comparisonTrip: { a: vacA, b: vacB } };
        } else {
          title = `Live Weather Comparison: ${location.name} vs ${locB.name}`;
          summary = `${location.name} is ${CG.utils.formatTemp(cur.temperature_2m)} (${wmo.label}, AQI ${aqi !== null ? Math.round(aqi) : '--'}) vs ${locB.name} at ${CG.utils.formatTemp(curB.temperature_2m)} (${wmoB.label}, AQI ${aqiB !== null ? Math.round(aqiB) : '--'}).`;
          bullets = [
            `${location.name}${elevationM !== null ? ` (${Math.round(elevationM)} m)` : ''}: ${wmo.icon} ${CG.utils.formatTemp(cur.temperature_2m)} (feels ${CG.utils.formatTemp(cur.apparent_temperature)}), RH ${cur.relative_humidity_2m}%, Wind ${CG.utils.formatWind(cur.wind_speed_10m)}, UV ${uvNow !== null ? uvNow.toFixed(1) : '--'}, US AQI ${aqi !== null ? Math.round(aqi) : '--'}.`,
            `${locB.name}${bundleB.location.elevation !== undefined ? ` (${Math.round(bundleB.location.elevation)} m)` : ''}: ${wmoB.icon} ${CG.utils.formatTemp(curB.temperature_2m)} (feels ${CG.utils.formatTemp(curB.apparent_temperature)}), RH ${curB.relative_humidity_2m}%, Wind ${CG.utils.formatWind(curB.wind_speed_10m)}, UV ${uvB !== null ? uvB.toFixed(1) : '--'}, US AQI ${aqiB !== null ? Math.round(aqiB) : '--'}.`,
            `Today's rain chance: ${location.name} ${Math.round(daily.precipitation_probability_max?.[0] || 0)}% (${CG.utils.formatPrecip(daily.precipitation_sum?.[0])}) vs ${locB.name} ${Math.round(bundleB.weather.daily?.precipitation_probability_max?.[0] || 0)}% (${CG.utils.formatPrecip(bundleB.weather.daily?.precipitation_sum?.[0])}).`
          ];
          extraTelemetry = { comparisonLive: buildFullTelemetryPayload(bundleB) };
        }
      } else if (intent === 'weather_vs_climate') {
        title = 'Weather vs. Climate Explained';
        summary =
          'Weather describes short-term atmospheric conditions over minutes to days (such as today’s sky or rain), whereas climate describes 30+ year statistical averages, variability, and long-term shifts.';
        bullets = [
          `Weather right now in ${locLabel}: ${wmo.icon} ${wmo.label}, ${CG.utils.formatTemp(cur.temperature_2m)} (feels ${CG.utils.formatTemp(cur.apparent_temperature)}, dew point ${CG.utils.formatTemp(cur.dew_point_2m)}).`,
          'Forecasts predict specific weather events up to ~1–2 weeks ahead (16 days in Vayu).',
          'Climate analysis tracks 30-year OLS warming rates (°C/decade ± 95% CI), Tmax vs Tmin trends, and seasonal monsoon/dry-season rainfall shifts.'
        ];
        sourceLabel = 'Vayu Knowledge + Live Telemetry';
      } else if (intent === 'climate_history') {
        const climateData =
          CG.state.climateHistory &&
          !CG.state.climateHistory.error &&
          CG.state.climateLocationKey === CG.utils.locationKey(location)
            ? CG.state.climateHistory
            : await CG.climateEngine.analyzeLocation(location);

        title = `30-Year Climate History — ${locLabel}`;
        summary = `From ${climateData.startYear} to ${climateData.endYear} (${climateData.validObservationDays.toLocaleString()} daily records), annual mean temperature changed by ${CG.utils.formatTempDelta(climateData.warmingPerDecadeC)} ± ${CG.utils.formatTempDelta(climateData.warmingCi95PerDecadeC, 2).replace('+', '')}/decade (R² = ${climateData.rSquared.toFixed(2)}).`;
        bullets = [
          `Recent 15 yrs (${climateData.recentLabel}) mean: ${CG.utils.formatTemp(climateData.recentMeanTempC)} vs baseline (${climateData.baselineLabel}): ${CG.utils.formatTemp(climateData.baselineMeanTempC)} (${CG.utils.formatTempDelta(climateData.tempAnomalyC)}).`,
          `Daytime highs (Tmax) rate: ${CG.utils.formatTempDelta(climateData.tmaxWarmingPerDecadeC)}/dec · Nighttime lows (Tmin) rate: ${CG.utils.formatTempDelta(climateData.tminWarmingPerDecadeC)}/dec.`,
          `Warmest year: ${climateData.warmestYear.year} (${CG.utils.formatTemp(climateData.warmestYear.tempC)}) · Coolest year: ${climateData.coolestYear.year} (${CG.utils.formatTemp(climateData.coolestYear.tempC)}).`,
          `Annual precipitation shifted from ${Math.round(climateData.baselinePrecipMm)} mm/yr to ${Math.round(climateData.recentPrecipMm)} mm/yr; heavy rain days (≥20 mm): ${climateData.extremes.heavyRainDaysBaseline.toFixed(1)} → ${climateData.extremes.heavyRainDaysRecent.toFixed(1)} days/yr.`
        ];
        sourceLabel = 'Open-Meteo 30-Year ERA5 Reanalysis';
        extraTelemetry = { climateHistory: climateData };
      } else if (intent === 'vacation') {
        const tripDates = dates || {
          arrivalDate: CG.utils.isoDateOffset(1),
          departureDate: CG.utils.isoDateOffset(5)
        };
        const vac = await CG.vacationScorer.evaluateDestination(location, tripDates.arrivalDate, tripDates.departureDate);
        const tripRecommendation =
          vac.severeOverride
            ? `No — I would not recommend this trip because severe weather risks are detected`
            : vac.rating === 'Good'
              ? `Yes — ${locLabel} looks good for this trip`
              : vac.rating === 'Mixed'
                ? `It can work — ${locLabel} is visitable, but the weather has some compromises`
                : `No — the weather may make this trip uncomfortable`;
        title = `Trip Suitability — ${locLabel} (${vac.score}/100)`;
        const strongestFactor = [...vac.factors].sort((a, b) => b.score - a.score)[0];
        const weakestFactor = [...vac.factors].sort((a, b) => a.score - b.score)[0];
        const contextNote =
          vac.mode === 'historical'
            ? `These dates are beyond the live forecast window, so this uses ${vac.yearsUsed.length}-year historical averages as context—not a future prediction.`
            : vac.mode === 'hybrid'
              ? `The trip crosses the forecast horizon, so the first ${vac.liveDaysCount} day(s) use live data and the remaining ${vac.historicalDaysCount} day(s) use historical averages.`
              : `This answer uses the live forecast for ${vac.arrivalDate} to ${vac.departureDate}.`;
        summary =
          `${tripRecommendation}. ${strongestFactor ? `${strongestFactor.label} is the strongest part of the trip (${strongestFactor.detail})` : ''} ` +
          `${weakestFactor ? `The main compromise is ${weakestFactor.label.toLowerCase()} (${weakestFactor.detail})` : ''} ` +
          `${contextNote} Conditions can change, so check official warnings before travel.`;
        bullets = [];
        sourceLabel =
          vac.mode === 'historical'
            ? '5-Year Historical ERA5 Seasonal Context'
            : vac.mode === 'hybrid'
              ? 'Blended Live Forecast + 5-Year Historical Context'
              : 'Live 16-Day Forecast + Hourly AQI';
        actionTab = { tab: 'vacation', label: 'Open Vacation Checker' };
        extraTelemetry = { vacationAssessment: vac };
      } else if (intent === 'hourly_window') {
        const hourlyRows = buildCompactHourlySnapshot(weather, airQuality, 16);
        const health = CG.healthEngine.evaluate(weather, airQuality, CG.state.activityLevel, location);
        const best = health?.bestWindow;

        if (timeOfDay) {
          const targetDate = dates ? dates.arrivalDate : CG.utils.localDateIso(weather, 0);
          const allTimes = weather.hourly?.time || [];
          const aqTimes = airQuality?.hourly?.time || [];
          const matched = [];
          allTimes.forEach((t, idx) => {
            if (t.slice(0, 10) === targetDate) {
              const hr = Number(t.slice(11, 13));
              if (hr >= timeOfDay.startHour && hr <= timeOfDay.endHour) {
                const aqIdx = aqTimes.indexOf(t);
                matched.push({
                  t,
                  temp: weather.hourly.temperature_2m?.[idx],
                  app: weather.hourly.apparent_temperature?.[idx],
                  rp: weather.hourly.precipitation_probability?.[idx],
                  pr: weather.hourly.precipitation?.[idx],
                  wind: weather.hourly.wind_speed_10m?.[idx],
                  uv: weather.hourly.uv_index?.[idx],
                  wmo: CG.getWmoInfo(weather.hourly.weather_code?.[idx], weather.hourly.is_day?.[idx]),
                  aqi: aqIdx >= 0 ? airQuality.hourly.us_aqi?.[aqIdx] : null
                });
              }
            }
          });

          if (matched.length) {
            title = `Hourly Forecast — ${locLabel} (${targetDate}, ${timeOfDay.label})`;
            const first = matched[0];
            summary = `${first.wmo.icon} ${first.wmo.label} around ${CG.utils.formatTime(first.t)} at ${CG.utils.formatTemp(first.temp)} (feels ${CG.utils.formatTemp(first.app)}), ${Math.round(first.rp || 0)}% rain chance.`;
            bullets = matched.slice(0, 5).map(
              (r) =>
                `${CG.utils.formatTime(r.t)}: ${r.wmo.icon} ${r.wmo.label}, ${CG.utils.formatTemp(r.temp)} (feels ${CG.utils.formatTemp(r.app)}), Rain ${Math.round(r.rp || 0)}% (${CG.utils.formatPrecip(r.pr)}), Wind ${CG.utils.formatWind(r.wind)}, UV ${r.uv !== null && r.uv !== undefined ? Number(r.uv).toFixed(1) : '--'}${r.aqi !== null && r.aqi !== undefined ? `, AQI ${Math.round(r.aqi)}` : ''}`
            );
          }
        }

        if (!title) {
          const cleanest = [...hourlyRows]
            .filter((r) => r.usAqi !== null && r.usAqi !== undefined)
            .sort((a, b) => a.usAqi - b.usAqi)[0];
          const wettest = [...hourlyRows].sort((a, b) => (b.rainProbPct || 0) - (a.rainProbPct || 0))[0];
          const peakUvRow = [...hourlyRows].sort((a, b) => (b.uv || 0) - (a.uv || 0))[0];

          title = `Next 12–16 Hour Timing Guide — ${locLabel}`;
          summary = best
            ? `Best overall outdoor hour: ~${best.hourLabel} (Score ${best.score}/100 — ${best.wmo.label}, ${CG.utils.formatTemp(best.temp)}, ${Math.round(best.rainProb)}% rain, UV ${best.uv.toFixed(1)}${best.aqi !== null ? `, AQI ${Math.round(best.aqi)}` : ''}).`
            : `Hourly breakdown for ${locLabel}.`;
          bullets = [
            ...(cleanest ? [`Cleanest air hour: ~${CG.utils.formatTime(cleanest.time)} (US AQI ${Math.round(cleanest.usAqi)}).`] : []),
            ...(wettest ? [`Highest rain chance: ~${CG.utils.formatTime(wettest.time)} (${Math.round(wettest.rainProbPct || 0)}%, ${CG.utils.formatPrecip(wettest.precipMm)}).`] : []),
            ...(peakUvRow && peakUvRow.uv > 0 ? [`Peak UV hour: ~${CG.utils.formatTime(peakUvRow.time)} (UV ${Number(peakUvRow.uv).toFixed(1)}).`] : ['UV remains low across the upcoming window.']),
            ...hourlyRows.slice(0, 4).map((r) => `${CG.utils.formatTime(r.time)}: ${CG.utils.formatTemp(r.tempC)}, ${r.condition}, Rain ${Math.round(r.rainProbPct || 0)}%`)
          ];
        }
        sourceLabel = 'Open-Meteo Hourly Forecast + Air Quality';
      } else if (intent === 'specific_date_weather' && dates) {
        const dailyTimes = daily.time || [];
        const matchedDays = [];
        dailyTimes.forEach((dt, i) => {
          if (dt >= dates.arrivalDate && dt <= dates.departureDate) {
            matchedDays.push({
              date: dt,
              wmo: CG.getWmoInfo(daily.weather_code?.[i], 1),
              tMax: daily.temperature_2m_max?.[i],
              tMin: daily.temperature_2m_min?.[i],
              appMax: daily.apparent_temperature_max?.[i],
              rainProb: daily.precipitation_probability_max?.[i],
              precipMm: daily.precipitation_sum?.[i],
              precipHours: daily.precipitation_hours?.[i],
              uvMax: daily.uv_index_max?.[i],
              windMax: daily.wind_speed_10m_max?.[i],
              gustMax: daily.wind_gusts_10m_max?.[i],
              windDom: daily.wind_direction_10m_dominant?.[i],
              sunrise: daily.sunrise?.[i],
              sunset: daily.sunset?.[i]
            });
          }
        });

        if (matchedDays.length) {
          const d0 = matchedDays[0];
          title = matchedDays.length === 1
            ? `Forecast for ${CG.utils.formatDayShort(d0.date)} — ${locLabel}`
            : `Forecast (${d0.date} to ${matchedDays[matchedDays.length - 1].date}) — ${locLabel}`;
          summary = matchedDays.length === 1
            ? `${d0.wmo.icon} ${d0.wmo.label}: Low ${CG.utils.formatTemp(d0.tMin)} / High ${CG.utils.formatTemp(d0.tMax)} (feels up to ${CG.utils.formatTemp(d0.appMax)}), ${Math.round(d0.rainProb || 0)}% rain probability (${CG.utils.formatPrecip(d0.precipMm)}).`
            : `Covering ${matchedDays.length} forecast day(s) in ${locLabel}.`;
          bullets = matchedDays.slice(0, 6).map(
            (d) =>
              `${CG.utils.formatDayShort(d.date)}: ${d.wmo.icon} ${d.wmo.label}, ${CG.utils.formatTemp(d.tMin)}–${CG.utils.formatTemp(d.tMax)}, Rain ${Math.round(d.rainProb || 0)}% (${CG.utils.formatPrecip(d.precipMm)}${d.precipHours ? ` over ${d.precipHours}h` : ''}), Wind ${CG.utils.formatWind(d.windMax)} (gusts ${CG.utils.formatWind(d.gustMax)})${d.windDom !== null && d.windDom !== undefined ? ` ${CG.utils.formatWindDirection(d.windDom)}` : ''}, Max UV ${d.uvMax !== null && d.uvMax !== undefined ? Number(d.uvMax).toFixed(1) : '--'}.`
          );
          if (matchedDays.length === 1) {
            bullets.push(`Sunrise ${CG.utils.formatTime(d0.sunrise)} · Sunset ${CG.utils.formatTime(d0.sunset)}.`);
          }
        }
        sourceLabel = 'Open-Meteo 16-Day Daily Forecast';
      } else if (intent === 'health') {
        const act = /\b(run|jog|trek|hike|strenuous|workout|sprint|climb)\b/.test(text.toLowerCase())
          ? 'strenuous'
          : /\b(walk|commute|errand|light)\b/.test(text.toLowerCase())
            ? 'light'
            : CG.state.activityLevel;
        const health = CG.healthEngine.evaluate(weather, airQuality, act, location);
        title = `Health & Outdoor Safety — ${locLabel} (${health.overallSeverity})`;
        summary = `Evaluated for "${health.activityLabel}"${elevationM !== null ? ` at ${Math.round(elevationM)} m` : ''}: ${CG.utils.formatTemp(cur.temperature_2m)} (feels ${CG.utils.formatTemp(cur.apparent_temperature)}, dew point ${CG.utils.formatTemp(cur.dew_point_2m)}), ${cur.relative_humidity_2m}% RH, UV ${uvNow !== null ? uvNow.toFixed(1) : '--'}, US AQI ${aqi !== null ? Math.round(aqi) : '--'}.`;
        bullets = [
          ...health.recommendations.map((r) => `[${r.severity}] ${r.title}: ${r.advice}`),
          ...(health.bestWindow ? [`Best upcoming 12h outdoor hour: ~${health.bestWindow.hourLabel} (${health.bestWindow.wmo.label}, ${CG.utils.formatTemp(health.bestWindow.temp)}).`] : []),
          'Hydration note: Fluid needs vary individually by sweat rate, altitude, and health—no fixed medical water volume applies.'
        ];
        actionTab = { tab: 'health', label: 'Open Health Assistant' };
        extraTelemetry = { healthAssessment: health };
      } else if (intent === 'air_quality') {
        const aqiCls = CG.classifyAqi(aqi);
        const health = CG.healthEngine.evaluate(weather, airQuality, CG.state.activityLevel, location);
        title = `Air Quality & Pollutant Breakdown — ${locLabel}`;
        summary =
          aqi !== null
            ? `Live US AQI is ${Math.round(aqi)} (${aqiCls.label})${euAqi !== null ? ` · European AQI is ${Math.round(euAqi)}` : ''}.${health?.primaryPollutant ? ` Primary pollutant relative to WHO guidelines: ${health.primaryPollutant.name}.` : ''}`
            : 'Live air-quality readings are temporarily unavailable for this coordinate.';
        bullets = [
          `Particulate matter: PM2.5 = ${pm25 !== null ? `${pm25.toFixed(1)} µg/m³` : '--'} (WHO 24h guide: 15 µg/m³) · PM10 = ${pm10 !== null ? `${pm10.toFixed(1)} µg/m³` : '--'} (WHO 24h guide: 45 µg/m³).`,
          `Gases & dust: Ozone (O₃) ${ozone !== null ? `${ozone.toFixed(1)} µg/m³` : '--'} · NO₂ ${no2 !== null ? `${no2.toFixed(1)} µg/m³` : '--'} · SO₂ ${so2 !== null ? `${so2.toFixed(1)} µg/m³` : '--'} · CO ${co !== null ? `${Math.round(co)} µg/m³` : '--'}.`,
          health?.bestWindow && health.bestWindow.aqi !== null
            ? `Cleanest upcoming hour in next 12h: ~${health.bestWindow.hourLabel} (US AQI ~${Math.round(health.bestWindow.aqi)}).`
            : (aqi !== null && aqi >= 101
              ? 'Sensitive groups and heavy exercisers should reduce prolonged outdoor exertion or use a snug N95/KN95 mask.'
              : 'Air quality is within acceptable levels for normal outdoor activity.')
        ];
        sourceLabel = 'Open-Meteo Air Quality Telemetry';
      } else if (intent === 'warnings') {
        title = `Warnings & Advisories — ${locLabel}`;
        summary = hazards.length
          ? `${hazards.length} live threshold advisory alert(s) detected.`
          : 'No immediate severe weather or upcoming 12h storm alerts detected in live Open-Meteo telemetry.';
        bullets = [
          ...hazards.map((h) => `[${h.severity === 'high-risk' ? 'High Risk' : 'Caution'}] ${h.title}: ${h.detail}`),
          ...(visNow !== null ? [`Current visibility: ${CG.utils.formatVisibility(visNow)} · Sea-level pressure: ${CG.utils.formatPressure(cur.pressure_msl)}.`] : []),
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
          return `${i === 0 ? 'Today' : CG.utils.formatDayShort(dt)}: ${dWmo.icon} ${dWmo.label}, ${CG.utils.formatTemp(daily.temperature_2m_min[i])}–${CG.utils.formatTemp(daily.temperature_2m_max[i])}, Rain ${Math.round(daily.precipitation_probability_max[i] || 0)}% (${CG.utils.formatPrecip(daily.precipitation_sum[i])})`;
        });
        title = `Live Conditions & Forecast — ${locLabel}`;
        summary = `${wmo.icon} ${wmo.label} at ${CG.utils.formatTemp(cur.temperature_2m)} (feels like ${CG.utils.formatTemp(cur.apparent_temperature)}, dew point ${CG.utils.formatTemp(cur.dew_point_2m)})${elevationM !== null ? ` · ${Math.round(elevationM)} m elev` : ''}.`;
        bullets = [
          `Humidity: ${cur.relative_humidity_2m ?? '--'}% · Wind: ${CG.utils.formatWind(cur.wind_speed_10m)} ${CG.utils.formatWindDirection(cur.wind_direction_10m)} (gusts ${CG.utils.formatWind(cur.wind_gusts_10m)}) · Precip: ${CG.utils.formatPrecip(cur.precipitation)}`,
          `Pressure: ${CG.utils.formatPressure(cur.pressure_msl)} · Visibility: ${CG.utils.formatVisibility(visNow)} · Cloud cover: ${cur.cloud_cover ?? '--'}%`,
          `UV: ${uvNow !== null ? uvNow.toFixed(1) : '--'} (${uvCls.label}, today max ${daily.uv_index_max?.[0] !== undefined ? Number(daily.uv_index_max[0]).toFixed(1) : '--'}) · US AQI: ${aqi !== null ? Math.round(aqi) : '--'} (${aqiCls.label})`,
          `Sunrise ${CG.utils.formatTime(daily.sunrise?.[0])} / Sunset ${CG.utils.formatTime(daily.sunset?.[0])} (Daylight ${CG.utils.formatDurationSeconds(daily.daylight_duration?.[0])})`,
          ...nextDays
        ];
      }

      // Optional Gemini synthesis grounded in full telemetry + conversation memory
      let llmText = null;
      if (apiKey) {
        try {
          const payload = buildFullTelemetryPayload(bundle, {
            detectedIntent: intent,
            parsedDates: dates,
            parsedTimeOfDay: timeOfDay,
            engineSummary: { title, summary, bullets },
            ...extraTelemetry
          });
          llmText = await callOptionalGemini(apiKey, text, payload, CG.state.chatContext.history);
          sourceLabel = `${sourceLabel} + Gemini AI`;
        } catch (err) {
          bullets.push(`(Optional Gemini API note: ${err.message} — showing Vayu live telemetry analysis.)`);
        }
      }

      // Build contextual interactive follow-ups if not already set
      if (!followUps.length) {
        if (intent === 'air_quality') {
          followUps = [
            `Best hour for clean air today in ${location.name}?`,
            `Health & mask advice for ${location.name}`,
            `Compare ${location.name} vs Zurich`
          ];
        } else if (intent === 'health') {
          followUps = [
            `Best hour to go outside today in ${location.name}?`,
            `Break down air quality & pollutants in ${location.name}`,
            `Tomorrow's weather in ${location.name}`
          ];
        } else if (intent === 'vacation' || intent === 'compare') {
          followUps = [
            `What is the 30-year climate trend in ${location.name}?`,
            `Health & safety check for ${location.name}`,
            `Live weather in ${location.name}`
          ];
        } else if (intent === 'climate_history') {
          followUps = [
            `Difference between weather and climate?`,
            `Is ${location.name} good to visit next week?`,
            `30-year warming trend in Tokyo`
          ];
        } else {
          followUps = [
            `Best hour to go outside today in ${location.name}?`,
            `Break down air quality & pollutants in ${location.name}`,
            `Tomorrow's forecast in ${location.name}`,
            `30-year warming trend in ${location.name}`
          ];
        }
      }

      const historyText = llmText || `${title}\n${summary}\n${bullets.join('\n')}`;
      CG.state.chatContext.history.push({ role: 'user', text }, { role: 'bot', text: historyText });
      if (CG.state.chatContext.history.length > 12) {
        CG.state.chatContext.history = CG.state.chatContext.history.slice(-12);
      }

      return {
        title,
        summary,
        bullets,
        llmText,
        sourceLabel,
        actionTab,
        followUps,
        resolvedLocation: location
      };
    }
  };
})(window);
