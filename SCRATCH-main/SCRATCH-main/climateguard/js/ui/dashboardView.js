/**
 * Home Dashboard View Renderer (Clean Plain-English Overview + Map + 7-Day + Alerts)
 * Detailed technical telemetry & interactive deep-dive live in Detailed Data & AI (detailedView.js).
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});
  const HYDRATION_STORAGE_KEY = 'cg_hydration_timer';
  const DEFAULT_HYDRATION_INTERVAL_MINUTES = 30;
  const MIN_HYDRATION_INTERVAL_MINUTES = 1;
  const MAX_HYDRATION_INTERVAL_MINUTES = 240;
  let hydrationTickHandle = null;
  let hydrationTimer = loadHydrationTimer();
  let hydrationAudioContext = null;
  let hydrationAlarmIntervalHandle = null;

  function loadHydrationTimer() {
    try {
      const saved = JSON.parse(localStorage.getItem(HYDRATION_STORAGE_KEY) || '{}');
      const savedInterval = Number(saved.intervalMinutes);
      const intervalMinutes =
        Number.isFinite(savedInterval) &&
        savedInterval >= MIN_HYDRATION_INTERVAL_MINUTES &&
        savedInterval <= MAX_HYDRATION_INTERVAL_MINUTES
          ? savedInterval
          : DEFAULT_HYDRATION_INTERVAL_MINUTES;
      const state = {
        running: saved.running === true,
        elapsedMs: Number(saved.elapsedMs) || 0,
        startedAt: Number(saved.startedAt) || null,
        nextReminderAt: Number(saved.nextReminderAt) || null,
        remainingReminderMs: Number(saved.remainingReminderMs) || intervalMinutes * 60 * 1000,
        intervalMinutes,
        reminderActive: saved.reminderActive === true
      };
      if (state.running && !state.nextReminderAt) {
        state.nextReminderAt = Date.now() + state.remainingReminderMs;
      }
      return state;
    } catch (_) {
      return {
        running: false,
        elapsedMs: 0,
        startedAt: null,
        nextReminderAt: null,
        remainingReminderMs: DEFAULT_HYDRATION_INTERVAL_MINUTES * 60 * 1000,
        intervalMinutes: DEFAULT_HYDRATION_INTERVAL_MINUTES,
        reminderActive: false
      };
    }
  }

  function saveHydrationTimer() {
    try {
      localStorage.setItem(HYDRATION_STORAGE_KEY, JSON.stringify(hydrationTimer));
    } catch (_) {}
  }

  function getHydrationElapsedMs(now = Date.now()) {
    return hydrationTimer.elapsedMs +
      (hydrationTimer.running && hydrationTimer.startedAt ? now - hydrationTimer.startedAt : 0);
  }

  function formatDuration(ms, includeHours = true) {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    if (includeHours) {
      return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
    }
    return [minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
  }

  function notifyHydrationReminder() {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    try {
      new Notification('Hydration reminder', {
        body: 'Take a short break and drink water.',
        icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text y="54" font-size="54">💧</text></svg>'
      });
    } catch (_) {}
  }

  function prepareHydrationAudio() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      hydrationAudioContext ||= new AudioContextClass();
      const context = hydrationAudioContext;
      if (context.state === 'suspended') {
        context.resume().catch(() => {});
      }
    } catch (_) {}
  }

  function scheduleHydrationAlarm(context) {
    try {
      const now = context.currentTime;
      [0, 0.24, 0.48].forEach((delay, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const start = now + delay;
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(index === 1 ? 880 : 660, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.18);
      });
    } catch (_) {}
  }

  function stopHydrationAlarm() {
    if (hydrationAlarmIntervalHandle) {
      clearInterval(hydrationAlarmIntervalHandle);
      hydrationAlarmIntervalHandle = null;
    }
  }

  function startContinuousHydrationAlarm() {
    stopHydrationAlarm();
    playHydrationAlarm();
    hydrationAlarmIntervalHandle = setInterval(playHydrationAlarm, 1800);
  }

  function playHydrationAlarm() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      hydrationAudioContext ||= new AudioContextClass();
      const context = hydrationAudioContext;
      if (context.state === 'suspended') {
        context.resume().then(() => scheduleHydrationAlarm(context)).catch(() => {});
        return;
      }
      scheduleHydrationAlarm(context);
    } catch (_) {}
  }

  function updateHydrationTimerUi() {
    const elapsedEl = document.getElementById('hydrationElapsed');
    const countdownEl = document.getElementById('hydrationCountdown');
    const statusEl = document.getElementById('hydrationTimerStatus');
    const toggleBtn = document.getElementById('hydrationTimerToggle');
    const reminderEl = document.getElementById('hydrationReminder');
    const markDrankBtn = document.getElementById('hydrationMarkDrank');
    const alarmOffBtn = document.getElementById('hydrationAlarmOff');
    if (!elapsedEl || !countdownEl || !statusEl || !toggleBtn) return;

    const now = Date.now();
    const elapsedMs = getHydrationElapsedMs(now);
    elapsedEl.textContent = formatDuration(elapsedMs);

    if (hydrationTimer.reminderActive) {
      countdownEl.textContent = 'Drink now';
      statusEl.textContent = 'Hydration reminder: take a short break and drink water.';
      reminderEl?.classList.add('active');
      markDrankBtn?.classList.remove('hidden');
      alarmOffBtn?.classList.remove('hidden');
    } else if (hydrationTimer.running) {
      const remaining = Math.max(0, hydrationTimer.nextReminderAt - now);
      countdownEl.textContent = formatDuration(remaining, false);
      statusEl.textContent = 'Timer running — next hydration reminder in';
      reminderEl?.classList.remove('active');
      markDrankBtn?.classList.add('hidden');
      alarmOffBtn?.classList.add('hidden');
    } else if (hydrationTimer.elapsedMs > 0) {
      countdownEl.textContent = formatDuration(hydrationTimer.remainingReminderMs, false);
      statusEl.textContent = 'Timer paused — resume when outdoor work continues.';
      reminderEl?.classList.remove('active');
      markDrankBtn?.classList.add('hidden');
      alarmOffBtn?.classList.add('hidden');
    } else {
      countdownEl.textContent = `${hydrationTimer.intervalMinutes}:00`;
      statusEl.textContent = 'Start the timer when you begin outdoor work.';
      reminderEl?.classList.remove('active');
      markDrankBtn?.classList.add('hidden');
      alarmOffBtn?.classList.add('hidden');
    }

    toggleBtn.textContent = hydrationTimer.running ? 'Pause timer' : 'Start timer';
    toggleBtn.setAttribute('aria-pressed', hydrationTimer.running ? 'true' : 'false');
  }

  function triggerHydrationReminder() {
    if (!hydrationTimer.running || hydrationTimer.reminderActive) return;
    if (hydrationTimer.nextReminderAt && Date.now() >= hydrationTimer.nextReminderAt) {
      hydrationTimer.reminderActive = true;
      saveHydrationTimer();
      notifyHydrationReminder();
      startContinuousHydrationAlarm();
      updateHydrationTimerUi();
    }
  }

  function startHydrationTick() {
    if (hydrationTickHandle) return;
    hydrationTickHandle = setInterval(() => {
      triggerHydrationReminder();
      updateHydrationTimerUi();
    }, 1000);
  }

  function toggleHydrationTimer() {
    const now = Date.now();
    if (hydrationTimer.running) {
      hydrationTimer.elapsedMs = getHydrationElapsedMs(now);
      hydrationTimer.remainingReminderMs = Math.max(
        0,
        hydrationTimer.nextReminderAt - now
      );
      hydrationTimer.running = false;
      hydrationTimer.startedAt = null;
    } else {
      hydrationTimer.running = true;
      hydrationTimer.startedAt = now;
      hydrationTimer.nextReminderAt =
        now + (hydrationTimer.remainingReminderMs || hydrationTimer.intervalMinutes * 60 * 1000);
      hydrationTimer.reminderActive = false;

      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        try {
          const permissionRequest = Notification.requestPermission();
          if (permissionRequest?.catch) permissionRequest.catch(() => {});
        } catch (_) {}
      }
    }
    saveHydrationTimer();
    updateHydrationTimerUi();
  }

  function resetHydrationTimer() {
    stopHydrationAlarm();
    hydrationTimer.elapsedMs = 0;
    hydrationTimer.startedAt = hydrationTimer.running ? Date.now() : null;
    hydrationTimer.nextReminderAt = hydrationTimer.running
      ? Date.now() + hydrationTimer.intervalMinutes * 60 * 1000
      : null;
    hydrationTimer.remainingReminderMs =
      hydrationTimer.intervalMinutes * 60 * 1000;
    hydrationTimer.reminderActive = false;
    saveHydrationTimer();
    updateHydrationTimerUi();
  }

  function markHydrationDrank() {
    stopHydrationAlarm();
    hydrationTimer.reminderActive = false;
    hydrationTimer.nextReminderAt =
      Date.now() + hydrationTimer.intervalMinutes * 60 * 1000;
    hydrationTimer.remainingReminderMs =
      hydrationTimer.intervalMinutes * 60 * 1000;
    saveHydrationTimer();
    updateHydrationTimerUi();
  }

  function bindHydrationTimer() {
    document.getElementById('hydrationTimerToggle')?.addEventListener('click', () => {
      prepareHydrationAudio();
      toggleHydrationTimer();
    });
    document.getElementById('hydrationTimerReset')?.addEventListener('click', resetHydrationTimer);
    document.getElementById('hydrationMarkDrank')?.addEventListener('click', markHydrationDrank);
    document.getElementById('hydrationAlarmOff')?.addEventListener('click', () => {
      stopHydrationAlarm();
      const offBtn = document.getElementById('hydrationAlarmOff');
      offBtn?.classList.add('hidden');
    });
    document.getElementById('hydrationIntervalInput')?.addEventListener('change', (e) => {
      const requestedMinutes = Number(e.target.value);
      const intervalMinutes = Number.isFinite(requestedMinutes)
        ? Math.min(
            MAX_HYDRATION_INTERVAL_MINUTES,
            Math.max(MIN_HYDRATION_INTERVAL_MINUTES, Math.round(requestedMinutes))
          )
        : DEFAULT_HYDRATION_INTERVAL_MINUTES;

      e.target.value = String(intervalMinutes);
      stopHydrationAlarm();
      hydrationTimer.intervalMinutes = intervalMinutes;
      if (hydrationTimer.running) {
        hydrationTimer.nextReminderAt =
          Date.now() + intervalMinutes * 60 * 1000;
      }
      hydrationTimer.remainingReminderMs =
        intervalMinutes * 60 * 1000;
      hydrationTimer.reminderActive = false;
      saveHydrationTimer();
      updateHydrationTimerUi();
    });
    startHydrationTick();
    updateHydrationTimerUi();
  }

  function buildPlainSummary(cur, daily, uvNow, usAqi, wmo, locationName) {
    const feels = Number(cur.apparent_temperature);
    const rainProbToday = Array.isArray(daily.precipitation_probability_max) ? Number(daily.precipitation_probability_max[0] || 0) : 0;
    const wind = Number(cur.wind_speed_10m || 0);

    const tempWord =
      feels >= 33 ? 'very hot' :
      feels >= 26 ? 'warm' :
      feels >= 17 ? 'comfortable and mild' :
      feels >= 8 ? 'cool' : 'cold';

    const airWord =
      usAqi === null ? '' :
      usAqi <= 50 ? 'Air quality is clean.' :
      usAqi <= 100 ? 'Air quality is moderate (acceptable for most people).' :
      'Air is polluted — sensitive groups should take it easy outdoors.';

    const rainWord =
      Number(cur.precipitation || 0) > 0 || rainProbToday >= 55
        ? 'Keep an umbrella or rain jacket handy.'
        : 'Little to no rain expected today.';

    const headline = `Right now in ${locationName}: ${tempWord} (${wmo.label.toLowerCase()}). ${rainWord} ${airWord}`.trim();

    const pills = [];
    if (feels <= 8) pills.push('🧥 Wear warm layers / coat');
    else if (feels <= 17) pills.push('🧶 Light sweater or jacket');
    else if (feels >= 30) pills.push('👕 Loose, breathable clothes');
    else pills.push('👕 Comfortable everyday wear');

    if (Number(cur.precipitation || 0) > 0 || rainProbToday >= 45) {
      pills.push('☔ Carry an umbrella');
    } else {
      pills.push('🌤️ Dry conditions');
    }

    if (uvNow !== null && uvNow >= 6) pills.push('🧴 Sunscreen & sunglasses');
    else if (uvNow !== null && uvNow >= 3) pills.push('🕶️ Sunglasses recommended');

    if (usAqi !== null && usAqi >= 151) pills.push('😷 Wear N95 mask outdoors');
    else if (usAqi !== null && usAqi >= 101) pills.push('🫁 Sensitive groups: pace exertion');
    else if (usAqi !== null && usAqi <= 50) pills.push('🌿 Clean fresh air');

    if (wind >= 35) pills.push('💨 Windy — hold hats & gear');

    return { headline, pills };
  }

  function simpleComfortPhrase(feelsC) {
    if (feelsC >= 35) return 'Very hot — stay cool & hydrated';
    if (feelsC >= 28) return 'Warm — wear light, breathable clothes';
    if (feelsC >= 20) return 'Pleasant & comfortable — everyday wear';
    if (feelsC >= 12) return 'Mildly cool — carry a light sweater';
    if (feelsC >= 4) return 'Chilly — wear a warm jacket';
    return 'Cold — wear warm coat & layers';
  }

  function simpleRainPhrase(precipNow, rainProbToday, rainSumToday) {
    if (Number(precipNow || 0) > 0) {
      return {
        value: `Raining right now (${CG.utils.formatPrecip(precipNow)})`,
        note: `Today's chance: ${Math.round(rainProbToday)}% · Take an umbrella`
      };
    }
    if (rainProbToday >= 60) {
      return {
        value: `Likely rain today (${Math.round(rainProbToday)}% chance)`,
        note: `Expected ~${CG.utils.formatPrecip(rainSumToday)} — carry an umbrella`
      };
    }
    if (rainProbToday >= 30) {
      return {
        value: `Possible light showers (${Math.round(rainProbToday)}%)`,
        note: `Small amount (~${CG.utils.formatPrecip(rainSumToday)}) — light rain gear helps`
      };
    }
    return {
      value: 'Dry skies expected today',
      note: `Low rain chance (${Math.round(rainProbToday)}%) — no umbrella needed`
    };
  }

  function simpleAirPhrase(usAqi, aqiCls) {
    if (usAqi === null) {
      return { value: 'Air data unavailable', note: 'Check Detailed Data tab for local updates' };
    }
    if (usAqi <= 50) {
      return { value: `Clean air (${Math.round(usAqi)} — ${aqiCls.label})`, note: 'Safe for everyone to breathe & exercise outdoors' };
    }
    if (usAqi <= 100) {
      return { value: `Moderate air (${Math.round(usAqi)})`, note: 'Acceptable for most; unusually sensitive people take care' };
    }
    if (usAqi <= 150) {
      return { value: `Caution for sensitive groups (${Math.round(usAqi)})`, note: 'Kids, elders & asthma patients should ease heavy exercise' };
    }
    return {
      value: `${aqiCls.label} air (${Math.round(usAqi)})`,
      note: 'Limit long outdoor exertion & wear an N95/KN95 mask outside'
    };
  }

  function simpleSunWindPhrase(uvNow, uvPeak, windKmh) {
    const uvPart =
      uvNow === null
        ? 'Sun UV: Check midday brightness'
        : uvPeak >= 8
          ? `Strong sun today (peak UV ${uvPeak.toFixed(1)}) — use SPF 30+`
          : uvPeak >= 3
            ? `Moderate midday sun (peak UV ${uvPeak.toFixed(1)}) — sunglasses help`
            : `Gentle sun today (peak UV ${uvPeak !== null ? uvPeak.toFixed(1) : '--'})`;
    const windWord = windKmh < 12 ? 'Calm breeze' : windKmh < 25 ? 'Noticeable breeze' : windKmh < 40 ? 'Breezy' : 'Strong wind';
    return {
      value: `${windWord} (${CG.utils.formatWind(windKmh)})`,
      note: uvPart
    };
  }

  function buildBreakSession(tMaxC, uvMax, rainProb, windKmh, aqiMax) {
    const temp = Number(tMaxC);
    const uv = Number(uvMax);
    const rain = Number(rainProb);
    const wind = Number(windKmh);
    const aqi = Number(aqiMax);

    if (
      (Number.isFinite(temp) && temp >= 35) ||
      (Number.isFinite(uv) && uv >= 8) ||
      (Number.isFinite(wind) && wind >= 40) ||
      (Number.isFinite(aqi) && aqi >= 151)
    ) {
      return { workMinutes: 30, breakMinutes: 10, level: 'Short sessions' };
    }
    if (
      (Number.isFinite(temp) && temp >= 30) ||
      (Number.isFinite(uv) && uv >= 6) ||
      (Number.isFinite(rain) && rain >= 80) ||
      (Number.isFinite(wind) && wind >= 30) ||
      (Number.isFinite(aqi) && aqi >= 101)
    ) {
      return { workMinutes: 45, breakMinutes: 10, level: 'Moderate sessions' };
    }
    if (
      (Number.isFinite(temp) && temp >= 26) ||
      (Number.isFinite(uv) && uv >= 4) ||
      (Number.isFinite(rain) && rain >= 60) ||
      (Number.isFinite(aqi) && aqi >= 51)
    ) {
      return { workMinutes: 60, breakMinutes: 10, level: 'Regular sessions' };
    }
    return { workMinutes: 90, breakMinutes: 15, level: 'Long sessions' };
  }

  function getDailyAqiMax(airQuality, dateStr) {
    const times = airQuality?.hourly?.time || [];
    const values = airQuality?.hourly?.us_aqi || [];
    let max = null;
    times.forEach((time, idx) => {
      if (time.slice(0, 10) === dateStr && values[idx] !== null && values[idx] !== undefined) {
        max = max === null ? Number(values[idx]) : Math.max(max, Number(values[idx]));
      }
    });
    return max;
  }

  CG.dashboardView = {
    render() {
      const container = document.getElementById('dashboardContent');
      if (!container) return;

      CG.mapView.destroyForDomReset();

      const { location, weather, airQuality, lastUpdated, loadingDashboard, uiMode } = CG.state;
      const isDetailed = uiMode === 'detailed';

      if (loadingDashboard && !weather) {
        container.innerHTML = `
          <div class="stack-lg">
            <div class="card skeleton" style="height: 110px;"></div>
            <div class="card skeleton" style="height: 290px;"></div>
            <div class="card skeleton" style="height: 240px;"></div>
          </div>
        `;
        return;
      }

      if (!weather || !weather.current) {
        container.innerHTML = `
          <div class="card">
            <h2>Unable to load live weather data</h2>
            <p class="card-subtitle">Please check your internet connection and click Refresh.</p>
          </div>
        `;
        return;
      }

      const cur = weather.current;
      const daily = weather.daily || {};
      const wmo = CG.getWmoInfo(cur.weather_code, cur.is_day);
      const uvNow = CG.api.resolveCurrentUv(weather, airQuality);
      const uvPeakToday = Array.isArray(daily.uv_index_max) && daily.uv_index_max[0] !== null && daily.uv_index_max[0] !== undefined
        ? Number(daily.uv_index_max[0])
        : uvNow;

      const aqCur = airQuality && airQuality.current ? airQuality.current : {};
      const usAqi = aqCur.us_aqi !== null && aqCur.us_aqi !== undefined ? Number(aqCur.us_aqi) : null;
      const aqiCls = CG.classifyAqi(usAqi);

      const sunrise = Array.isArray(daily.sunrise) ? CG.utils.formatTime(daily.sunrise[0]) : '--';
      const sunset = Array.isArray(daily.sunset) ? CG.utils.formatTime(daily.sunset[0]) : '--';
      const daylight = Array.isArray(daily.daylight_duration) ? CG.utils.formatDurationSeconds(daily.daylight_duration[0]) : '--';
      const elevationM = CG.utils.getElevation(location, weather);
      const healthPreview = CG.healthEngine.evaluate(weather, airQuality, CG.state.activityLevel, location);
      const plain = buildPlainSummary(cur, daily, uvNow, usAqi, wmo, location.name);
      if (healthPreview?.bestWindow) {
        plain.pills.push(`⏰ Best outdoor hour: ~${healthPreview.bestWindow.hourLabel}`);
      }

      const rainProbToday = Array.isArray(daily.precipitation_probability_max) ? Number(daily.precipitation_probability_max[0] || 0) : 0;
      const rainSumToday = Array.isArray(daily.precipitation_sum) ? Number(daily.precipitation_sum[0] || 0) : 0;
      const rainSimple = simpleRainPhrase(cur.precipitation, rainProbToday, rainSumToday);
      const airSimple = simpleAirPhrase(usAqi, aqiCls);
      const sunWindSimple = simpleSunWindPhrase(uvNow, uvPeakToday, Number(cur.wind_speed_10m || 0));
      const tLowToday = Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min[0] : null;
      const tHighToday = Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max[0] : null;

      const elevText = elevationM !== null ? ` &middot; ${Math.round(elevationM)} m elevation` : '';
      const tzText = weather.timezone_abbreviation ? ` &middot; Local ${CG.utils.formatTime(cur.time)} ${weather.timezone_abbreviation}` : '';
      const updatedText = lastUpdated ? `Updated ${new Date(lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '';

      const forecastCardsHtml = (daily.time || [])
        .slice(0, 7)
        .map((dateStr, idx) => {
          const dayWmo = CG.getWmoInfo(daily.weather_code[idx], 1);
          const tMax = daily.temperature_2m_max[idx];
          const tMin = daily.temperature_2m_min[idx];
          const rainProb = daily.precipitation_probability_max[idx];
          const rainMm = Array.isArray(daily.precipitation_sum) ? daily.precipitation_sum[idx] : null;
          const uvMax = daily.uv_index_max[idx];
          const windMax = Array.isArray(daily.wind_speed_10m_max) ? daily.wind_speed_10m_max[idx] : null;
          const aqiMax = getDailyAqiMax(airQuality, dateStr);
          const breakSession = buildBreakSession(tMax, uvMax, rainProb, windMax, aqiMax);
          return `
            <div class="forecast-day ${idx === 0 ? 'today' : ''}">
              <div class="forecast-day-name">${idx === 0 ? 'Today' : CG.utils.formatDayShort(dateStr)}</div>
              <div class="forecast-day-icon" title="${CG.utils.escapeHtml(dayWmo.label)}">${dayWmo.icon}</div>
              <div class="forecast-temps">
                <span>${CG.utils.formatTemp(tMax, 0)}</span>
                <span class="low">${CG.utils.formatTemp(tMin, 0)}</span>
              </div>
              <div class="forecast-desc">${CG.utils.escapeHtml(dayWmo.label)}</div>
              <div class="forecast-stats">
                <div class="forecast-stat-row">
                  <span>💧 Rain</span>
                  <strong>${rainProb !== null && rainProb !== undefined ? Math.round(rainProb) : 0}%${rainMm !== null && rainMm !== undefined ? ` · ${Number(rainMm).toFixed(1)}mm` : ''}</strong>
                </div>
                <div class="forecast-stat-row">
                  <span>☀️ Max UV</span>
                  <strong>${uvMax !== null && uvMax !== undefined ? uvMax.toFixed(1) : '--'}</strong>
                </div>
                <div class="forecast-stat-row">
                  <span>💨 Wind</span>
                  <strong>${windMax !== null && windMax !== undefined ? CG.utils.formatWind(windMax) : '--'}</strong>
                </div>
                <div class="forecast-break-session">
                  <span>⏱️ Avg. continuous outdoor work</span>
                  <strong>${breakSession.workMinutes} min work · ${breakSession.breakMinutes} min break</strong>
                  <small>${breakSession.level}</small>
                </div>
              </div>
            </div>
          `;
        })
        .join('');

      container.innerHTML = `
        <div class="stack-lg">
          <!-- Friendly Quick-Answer Banner -->
          <section class="plain-summary-card" aria-label="Plain English weather summary">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.75rem; flex-wrap:wrap;">
              <div>
                <div style="font-size:0.78rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:var(--brand-primary); margin-bottom:0.2rem;">
                  Quick Takeaway
                </div>
                <p class="plain-summary-headline" style="font-size:1.18rem;">${CG.utils.escapeHtml(plain.headline)}</p>
              </div>
              <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
                <button type="button" class="btn btn-secondary" id="openDetailedTabBtn">🔬 Detailed Data</button>
                <button type="button" class="btn btn-primary" id="askAiFromDashBtn">💬 Ask AI About ${CG.utils.escapeHtml(location.name)}</button>
              </div>
            </div>
            <div class="quick-checklist">
              ${plain.pills.map((p) => `<span class="checklist-pill">${CG.utils.escapeHtml(p)}</span>`).join('')}
            </div>
          </section>

          <!-- Outdoor Hydration Timer -->
          <section class="hydration-timer-card" aria-labelledby="hydrationTimerHeading">
            <div class="hydration-timer-copy">
              <span class="hydration-timer-eyebrow">Outdoor work timer</span>
              <h2 id="hydrationTimerHeading">Hydration Timer</h2>
              <p>Track your continuous outdoor work time and get a reminder when it is time to take a hydration break.</p>
            </div>
            <div class="hydration-timer-main">
              <div class="hydration-time-block">
                <span>Time working outdoors</span>
                <strong id="hydrationElapsed">00:00:00</strong>
              </div>
              <div class="hydration-countdown-block">
                <span id="hydrationTimerStatus" role="status" aria-live="polite">Start the timer when you begin outdoor work.</span>
                <strong id="hydrationCountdown">${DEFAULT_HYDRATION_INTERVAL_MINUTES}:00</strong>
              </div>
            </div>
            <div class="hydration-timer-actions">
              <label for="hydrationIntervalInput">Hydration interval (minutes)</label>
              <input
                type="number"
                id="hydrationIntervalInput"
                class="form-input"
                value="${hydrationTimer.intervalMinutes}"
                min="${MIN_HYDRATION_INTERVAL_MINUTES}"
                max="${MAX_HYDRATION_INTERVAL_MINUTES}"
                step="1"
                inputmode="numeric"
              />
              <button type="button" class="btn btn-primary" id="hydrationTimerToggle" aria-pressed="false">Start timer</button>
              <button type="button" class="btn btn-secondary" id="hydrationTimerReset">Reset</button>
            </div>
            <div id="hydrationReminder" class="hydration-reminder" role="alert" aria-live="assertive">
              <strong>Time for a hydration break!</strong>
              <span>Step into shade or indoors, drink water, and rest briefly.</span>
              <button type="button" class="btn btn-primary hidden" id="hydrationMarkDrank">I drank water</button>
              <button type="button" class="btn btn-secondary" id="hydrationAlarmOff">Turn off alarm</button>
            </div>
          </section>

          <!-- Hero + Interactive Map -->
          <div class="grid-dashboard-main">
            <article class="card hero-weather" id="dashboardHeading">
              <div class="hero-top">
                <div>
                  <span class="badge" style="background: rgba(255,255,255,0.2); color: #fff; margin-bottom: 0.5rem; font-size:0.84rem;">
                    Live Weather Right Now
                  </span>
                  <h1>${CG.utils.escapeHtml(CG.utils.formatLocationName(location))}</h1>
                  <div class="hero-location-meta">
                    ${isDetailed ? `${Number(location.latitude).toFixed(4)}°N, ${Number(location.longitude).toFixed(4)}°E` : 'Live local conditions'}${elevText}${tzText}
                    ${updatedText ? ` &middot; ${updatedText}` : ''}
                  </div>
                </div>
                <div style="text-align: right;">
                  <span class="badge ${aqiCls.badge}" style="background: rgba(255,255,255,0.95); font-size:0.88rem; padding:0.35rem 0.8rem;">
                    Air: ${aqiCls.label}${usAqi !== null ? ` (${Math.round(usAqi)})` : ''}
                  </span>
                </div>
              </div>

              <div class="hero-temp-row">
                <div class="hero-temp-main">${CG.utils.formatTemp(cur.temperature_2m)}</div>
                <div class="hero-condition-box">
                  <div class="hero-condition-label">
                    <span>${wmo.icon}</span>
                    <span>${CG.utils.escapeHtml(wmo.label)}</span>
                  </div>
                  <div class="hero-feels">
                    Feels like <strong>${CG.utils.formatTemp(cur.apparent_temperature)}</strong> &middot;
                    Humidity <strong>${cur.relative_humidity_2m ?? '--'}%</strong> &middot;
                    Clouds ${cur.cloud_cover ?? '--'}%
                  </div>
                </div>
              </div>

              <!-- Simple, Big-Font Everyday Guide inside Hero -->
              <div class="hero-simple-grid">
                <div class="hero-simple-tile">
                  <span class="hero-simple-title">🌡️ Comfort &amp; Today's Range</span>
                  <span class="hero-simple-value">${CG.utils.escapeHtml(simpleComfortPhrase(Number(cur.apparent_temperature)))}</span>
                  <span class="hero-simple-note">
                    ${tLowToday !== null && tHighToday !== null ? `Coolest ${CG.utils.formatTemp(tLowToday, 0)} &rarr; Warmest ${CG.utils.formatTemp(tHighToday, 0)}` : 'Check 7-day strip below'}
                  </span>
                </div>
                <div class="hero-simple-tile">
                  <span class="hero-simple-title">☔ Rain Outlook</span>
                  <span class="hero-simple-value">${CG.utils.escapeHtml(rainSimple.value)}</span>
                  <span class="hero-simple-note">${CG.utils.escapeHtml(rainSimple.note)}</span>
                </div>
                <div class="hero-simple-tile">
                  <span class="hero-simple-title">🫁 Air You Breathe</span>
                  <span class="hero-simple-value">${CG.utils.escapeHtml(airSimple.value)}</span>
                  <span class="hero-simple-note">${CG.utils.escapeHtml(airSimple.note)}</span>
                </div>
                <div class="hero-simple-tile">
                  <span class="hero-simple-title">☀️ Sun &amp; Wind</span>
                  <span class="hero-simple-value">${CG.utils.escapeHtml(sunWindSimple.value)}</span>
                  <span class="hero-simple-note">${CG.utils.escapeHtml(sunWindSimple.note)}</span>
                </div>
              </div>

              <div class="hero-sun-strip">
                <div>🌅 Sunrise: <strong>${sunrise}</strong></div>
                <div>🌇 Sunset: <strong>${sunset}</strong></div>
                <div>🕒 Daylight: <strong>${daylight}</strong></div>
                <div>💨 Wind: <strong>${CG.utils.formatWind(cur.wind_speed_10m)}</strong></div>
              </div>
            </article>

            <article class="card">
              <div class="card-header" style="flex-wrap:wrap;">
                <div>
                  <h2 class="card-title">Interactive World &amp; Nepal Map</h2>
                  <p class="card-subtitle">Tap any city dot or anywhere on the map to check weather there.</p>
                </div>
                <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
                  <button type="button" class="chip" id="mapWorldBtn">🌍 World</button>
                  <button type="button" class="chip" id="mapNepalBtn">🇳🇵 Nepal</button>
                  <button type="button" class="chip" id="mapCenterBtn">📍 Selected</button>
                  <button type="button" class="chip" id="mapExpandBtn">Expand</button>
                </div>
              </div>
              <div id="climateMap" class="map-box" aria-label="Interactive world weather map"></div>
              <div class="map-meta-bar">
                <div class="map-legend">
                  <span><span class="legend-dot" style="background:#14b8a6;"></span>Nepal Hubs</span>
                  <span><span class="legend-dot" style="background:#38bdf8;"></span>Global Cities</span>
                </div>
                <span id="mapCursorCoords">Tap anywhere on the map to check</span>
              </div>
            </article>
          </div>

          <!-- Vayu AI Chatbot (Full-Width Interactive Assistant) -->
          <section id="dashboardInlineChat" aria-label="Vayu AI Chatbot"></section>

          <!-- 7-Day Forecast Strip -->
          <article class="card" id="sevenDaySection">
            <div class="card-header">
              <div>
                <h2 class="card-title">Next 7 Days at a Glance</h2>
                <p class="card-subtitle">Daily high &amp; low temperatures, chance &amp; amount of rain, sun strength (UV), and wind</p>
              </div>
              <button type="button" class="btn btn-secondary" id="sevenDayDetailedBtn">View Hourly &amp; Detailed Data &rarr;</button>
            </div>
            <div class="forecast-strip">
              ${forecastCardsHtml}
            </div>
          </article>

        </div>
      `;

      CG.mapView.renderOrUpdate(location, weather, airQuality);
      CG.chatView?.renderInline();
      document.getElementById('mapWorldBtn')?.addEventListener('click', () => CG.mapView.setWorldView());
      document.getElementById('mapNepalBtn')?.addEventListener('click', () => CG.mapView.setNepalView());
      document.getElementById('mapCenterBtn')?.addEventListener('click', () => CG.mapView.centerActive());
      document.getElementById('mapExpandBtn')?.addEventListener('click', () => CG.mapView.toggleExpand());

      document.getElementById('openDetailedTabBtn')?.addEventListener('click', () => CG.switchTab('detailed'));
      document.getElementById('sevenDayDetailedBtn')?.addEventListener('click', () => CG.switchTab('detailed'));
      document.getElementById('askAiFromDashBtn')?.addEventListener('click', () => CG.chatView?.toggle(true));
      bindHydrationTimer();
    }
  };
})(window);
