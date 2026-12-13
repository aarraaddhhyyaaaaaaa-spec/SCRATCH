/**
 * Vacation Destination Suitability Checker Engine
 * Implements weighted scoring:
 *   Temperature 30% | Rainfall 25% | Air Quality 20% | UV 10% | Wind 15%
 * Supports live 16-day forecast evaluation + 5-year historical seasonal context
 * when dates fall outside the forecast horizon, with severe weather override.
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  function clamp(val, min = 0, max = 100) {
    return Math.max(min, Math.min(max, val));
  }

  function scoreTemperatureComfort(avgHighC, avgLowC) {
    const meanDayC = (avgHighC + avgLowC) / 2;
    // Ideal daytime travel comfort ~18°C - 26°C mean (roughly 22-28°C highs, 12-18°C lows)
    let score = 100;
    if (meanDayC >= 17 && meanDayC <= 26) {
      score = 96;
    } else if (meanDayC > 26) {
      score = 96 - (meanDayC - 26) * 5.2;
    } else {
      score = 96 - (17 - meanDayC) * 4.2;
    }
    if (avgHighC >= 37) score -= 14;
    if (avgLowC <= 0) score -= 10;
    return Math.round(clamp(score));
  }

  function scoreRainfall(avgRainProb, avgRainMm) {
    let score = 100;
    if (avgRainProb !== null && avgRainProb !== undefined) {
      score -= avgRainProb * 0.55;
    }
    if (avgRainMm !== null && avgRainMm !== undefined) {
      if (avgRainMm > 2) score -= Math.min(45, (avgRainMm - 2) * 2.2);
    }
    return Math.round(clamp(score));
  }

  function scoreAirQuality(avgAqi) {
    if (avgAqi === null || avgAqi === undefined) return null;
    if (avgAqi <= 35) return 98;
    if (avgAqi <= 50) return 90;
    if (avgAqi <= 100) return Math.round(88 - ((avgAqi - 50) / 50) * 23);
    if (avgAqi <= 150) return Math.round(65 - ((avgAqi - 100) / 50) * 25);
    if (avgAqi <= 200) return Math.round(40 - ((avgAqi - 150) / 50) * 22);
    return Math.round(clamp(18 - ((avgAqi - 200) / 100) * 18));
  }

  function scoreUv(avgUvMax) {
    if (avgUvMax === null || avgUvMax === undefined) return null;
    if (avgUvMax <= 5) return 95;
    if (avgUvMax <= 7) return 80;
    if (avgUvMax <= 9) return 62;
    if (avgUvMax <= 11) return 45;
    return 30;
  }

  function scoreWind(avgWindMaxKmh) {
    if (avgWindMaxKmh <= 18) return 96;
    if (avgWindMaxKmh <= 28) return 82;
    if (avgWindMaxKmh <= 40) return 62;
    if (avgWindMaxKmh <= 55) return 38;
    return 18;
  }

  function progressColorForScore(score) {
    if (score >= 75) return 'var(--status-good)';
    if (score >= 50) return 'var(--status-caution)';
    return 'var(--status-danger)';
  }

  /**
   * Maps a calendar MM-DD into a valid date for a target year (clamping Feb 29 on non-leap years).
   */
  function buildDateForYear(year, month, day) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const safeDay = month === 2 && day === 29 && !isLeap ? 28 : day;
    return `${year}-${String(month).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
  }

  CG.vacationScorer = {
    async evaluateDestination(destination, arrivalDate, departureDate) {
      if (!destination || !arrivalDate || !departureDate) {
        throw new Error('Please choose a destination, arrival date, and departure date.');
      }
      if (departureDate < arrivalDate) {
        throw new Error('Departure date must be on or after the arrival date.');
      }

      const tripDays = CG.utils.diffDaysInclusive(arrivalDate, departureDate);
      if (tripDays > 31) {
        throw new Error('Please select a travel window of 31 days or fewer.');
      }

      const todayIso = CG.utils.isoDateOffset(0);
      const maxForecastIso = CG.utils.isoDateOffset(CG.CONFIG.FORECAST_WINDOW_DAYS - 1);

      const inForecastRange = arrivalDate >= todayIso && departureDate <= maxForecastIso;

      if (inForecastRange) {
        return this._evaluateLiveForecast(destination, arrivalDate, departureDate);
      }
      return this._evaluateHistoricalContext(destination, arrivalDate, departureDate, todayIso, maxForecastIso);
    },

    async _evaluateLiveForecast(destination, arrivalDate, departureDate) {
      const [weather, airQuality] = await Promise.all([
        CG.api.fetchWeatherForecast(destination.latitude, destination.longitude),
        CG.api.fetchAirQuality(destination.latitude, destination.longitude).catch(() => null)
      ]);

      const daily = weather.daily || {};
      const times = daily.time || [];

      // Map daily max US AQI from hourly AQI series where available (first 7 days)
      const dailyAqiMap = {};
      if (airQuality && airQuality.hourly && Array.isArray(airQuality.hourly.time)) {
        airQuality.hourly.time.forEach((t, idx) => {
          const dayKey = t.slice(0, 10);
          const val = airQuality.hourly.us_aqi[idx];
          if (val !== null && val !== undefined) {
            dailyAqiMap[dayKey] = Math.max(dailyAqiMap[dayKey] || 0, Number(val));
          }
        });
      }

      const days = [];
      const severeReasons = [];

      times.forEach((dateStr, i) => {
        if (dateStr >= arrivalDate && dateStr <= departureDate) {
          const code = daily.weather_code[i];
          const wmo = CG.getWmoInfo(code, 1);
          const tMax = Number(daily.temperature_2m_max[i]);
          const tMin = Number(daily.temperature_2m_min[i]);
          const appMax = Number(daily.apparent_temperature_max[i]);
          const precipMm = Number(daily.precipitation_sum[i] || 0);
          const rainProb = daily.precipitation_probability_max[i] !== null ? Number(daily.precipitation_probability_max[i]) : 0;
          const uvMax = daily.uv_index_max[i] !== null ? Number(daily.uv_index_max[i]) : null;
          const windMax = Number(daily.wind_speed_10m_max[i] || 0);
          const gustMax = Number(daily.wind_gusts_10m_max[i] || 0);
          const dayAqi = dailyAqiMap[dateStr] !== undefined ? dailyAqiMap[dateStr] : null;

          // Severe weather override triggers
          if (wmo.severe) {
            severeReasons.push(`${CG.utils.formatDayShort(dateStr)}: ${wmo.label} (WMO ${code})`);
          }
          if (precipMm >= 40) {
            severeReasons.push(`${CG.utils.formatDayShort(dateStr)}: Heavy precipitation (${CG.utils.formatPrecip(precipMm)})`);
          }
          if (windMax >= 55 || gustMax >= 75) {
            severeReasons.push(`${CG.utils.formatDayShort(dateStr)}: Dangerous winds (${CG.utils.formatWind(windMax)} / gusts ${CG.utils.formatWind(gustMax)})`);
          }
          if (appMax >= 40) {
            severeReasons.push(`${CG.utils.formatDayShort(dateStr)}: Extreme heat (${CG.utils.formatTemp(appMax)} apparent max)`);
          }
          if (tMin <= -12) {
            severeReasons.push(`${CG.utils.formatDayShort(dateStr)}: Extreme cold (${CG.utils.formatTemp(tMin)} min)`);
          }
          if (dayAqi !== null && dayAqi >= 201) {
            severeReasons.push(`${CG.utils.formatDayShort(dateStr)}: Very Unhealthy / Hazardous air (AQI ${Math.round(dayAqi)})`);
          }

          days.push({
            date: dateStr,
            code,
            wmo,
            tMax,
            tMin,
            precipMm,
            rainProb,
            uvMax,
            windMax,
            gustMax,
            aqi: dayAqi
          });
        }
      });

      if (!days.length) {
        throw new Error('No forecast days matched the selected dates.');
      }

      const avgHigh = days.reduce((s, d) => s + d.tMax, 0) / days.length;
      const avgLow = days.reduce((s, d) => s + d.tMin, 0) / days.length;
      const avgRainProb = days.reduce((s, d) => s + d.rainProb, 0) / days.length;
      const avgRainMm = days.reduce((s, d) => s + d.precipMm, 0) / days.length;
      const avgWind = days.reduce((s, d) => s + d.windMax, 0) / days.length;

      const uvVals = days.map((d) => d.uvMax).filter((v) => v !== null);
      const avgUv = uvVals.length ? uvVals.reduce((s, v) => s + v, 0) / uvVals.length : null;

      const aqiVals = days.map((d) => d.aqi).filter((v) => v !== null);
      const avgAqi = aqiVals.length ? aqiVals.reduce((s, v) => s + v, 0) / aqiVals.length : null;

      const tempScore = scoreTemperatureComfort(avgHigh, avgLow);
      const rainScore = scoreRainfall(avgRainProb, avgRainMm);
      const aqiScore = avgAqi !== null ? scoreAirQuality(avgAqi) : 70;
      const uvScore = avgUv !== null ? scoreUv(avgUv) : 75;
      const windScore = scoreWind(avgWind);

      const W = CG.CONFIG.VACATION_WEIGHTS;
      const rawWeighted = Math.round(
        tempScore * W.temperature +
        rainScore * W.rainfall +
        aqiScore * W.airQuality +
        uvScore * W.uv +
        windScore * W.wind
      );

      const severeOverride = severeReasons.length > 0;
      const finalScore = severeOverride ? Math.min(rawWeighted, 42) : rawWeighted;
      const rating = severeOverride
        ? 'Unfavourable'
        : finalScore >= 75
          ? 'Good'
          : finalScore >= 50
            ? 'Mixed'
            : 'Unfavourable';

      const factors = [
        {
          key: 'temperature',
          label: 'Temperature Comfort',
          weight: '30%',
          score: tempScore,
          color: progressColorForScore(tempScore),
          detail: `Avg daily highs ${CG.utils.formatTemp(avgHigh)} and lows ${CG.utils.formatTemp(avgLow)}.`
        },
        {
          key: 'rainfall',
          label: 'Rainfall & Wet Weather',
          weight: '25%',
          score: rainScore,
          color: progressColorForScore(rainScore),
          detail: `Avg rain probability ${Math.round(avgRainProb)}%, avg daily rainfall ${CG.utils.formatPrecip(avgRainMm)}.`
        },
        {
          key: 'airQuality',
          label: 'Air Quality',
          weight: '20%',
          score: aqiScore,
          color: progressColorForScore(aqiScore),
          detail: avgAqi !== null
            ? `Peak daily US AQI averages ${Math.round(avgAqi)} (${CG.classifyAqi(avgAqi).label}) across ${aqiVals.length} AQI-forecast day(s).`
            : 'Air quality forecast unavailable beyond 7 days; neutral baseline (70/100) applied.'
        },
        {
          key: 'uv',
          label: 'UV Conditions',
          weight: '10%',
          score: uvScore,
          color: progressColorForScore(uvScore),
          detail: avgUv !== null
            ? `Avg daily peak UV index is ${avgUv.toFixed(1)} (${CG.classifyUv(avgUv).label}).`
            : 'UV forecast unavailable; neutral baseline applied.'
        },
        {
          key: 'wind',
          label: 'Wind Conditions',
          weight: '15%',
          score: windScore,
          color: progressColorForScore(windScore),
          detail: `Avg daily maximum wind speed ${CG.utils.formatWind(avgWind)}.`
        }
      ];

      const reasons = this._buildReasons(factors, severeOverride, severeReasons, 'forecast');

      return {
        mode: 'forecast',
        destination,
        arrivalDate,
        departureDate,
        tripDays: days.length,
        score: finalScore,
        rawScore: rawWeighted,
        rating,
        severeOverride,
        severeReasons,
        factors,
        reasons,
        days,
        disclaimer:
          'Suitability scores reflect live forecast models and are never a guarantee of safety or favorable weather. Monitor official national warnings and local terrain advisories before departure.'
      };
    },

    async _evaluateHistoricalContext(destination, arrivalDate, departureDate, todayIso, maxForecastIso) {
      // Query last 5 completed years for the same calendar month/day window
      const currentYear = new Date().getFullYear();
      const maxArchiveDate = CG.utils.isoDateOffset(-6);

      const [, arrM, arrD] = arrivalDate.split('-').map(Number);
      const [, depM, depD] = departureDate.split('-').map(Number);
      const crossesYearBoundary = depM < arrM || (depM === arrM && depD < arrD);

      const windows = [];
      for (let offset = 1; offset <= 5; offset += 1) {
        const y = currentYear - offset;
        const start = buildDateForYear(y, arrM, arrD);
        const endYear = crossesYearBoundary ? y + 1 : y;
        const end = buildDateForYear(endYear, depM, depD);
        if (end <= maxArchiveDate) {
          windows.push({ refYear: y, start, end });
        }
      }

      if (!windows.length) {
        throw new Error('Historical archive range could not be resolved for these dates.');
      }

      const archiveResponses = await Promise.all(
        windows.map((w) => CG.api.fetchHistoricalArchive(destination.latitude, destination.longitude, w.start, w.end))
      );

      // Aggregate by relative day index within the trip window
      const tripLen = CG.utils.diffDaysInclusive(arrivalDate, departureDate);
      const dayBuckets = Array.from({ length: tripLen }, () => ({
        tMaxList: [],
        tMinList: [],
        precipList: [],
        windList: []
      }));

      archiveResponses.forEach((resp) => {
        const d = resp.daily || {};
        const times = d.time || [];
        times.forEach((_, idx) => {
          if (idx < tripLen) {
            const tMax = d.temperature_2m_max?.[idx];
            const tMin = d.temperature_2m_min?.[idx];
            const precip = d.precipitation_sum?.[idx];
            const wind = d.wind_speed_10m_max?.[idx];
            if (tMax !== null && tMax !== undefined) dayBuckets[idx].tMaxList.push(Number(tMax));
            if (tMin !== null && tMin !== undefined) dayBuckets[idx].tMinList.push(Number(tMin));
            if (precip !== null && precip !== undefined) dayBuckets[idx].precipList.push(Number(precip));
            if (wind !== null && wind !== undefined) dayBuckets[idx].windList.push(Number(wind));
          }
        });
      });

      const days = dayBuckets.map((bucket, idx) => {
        const dt = new Date(`${arrivalDate}T00:00:00Z`);
        dt.setUTCDate(dt.getUTCDate() + idx);
        const dateStr = dt.toISOString().slice(0, 10);

        const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
        const tMax = avg(bucket.tMaxList);
        const tMin = avg(bucket.tMinList);
        const precipMm = avg(bucket.precipList);
        const wetDaysPct = bucket.precipList.length
          ? (bucket.precipList.filter((p) => p >= 1).length / bucket.precipList.length) * 100
          : 0;
        const windMax = avg(bucket.windList);

        return {
          date: dateStr,
          tMax,
          tMin,
          precipMm,
          rainProb: Math.round(wetDaysPct),
          uvMax: null,
          windMax,
          aqi: null,
          wmo: {
            label: precipMm >= 8 ? 'Historically wet day' : wetDaysPct >= 40 ? 'Occasional historical rain' : 'Typically drier day',
            icon: precipMm >= 8 ? '🌧️' : wetDaysPct >= 40 ? '🌦️' : '🌤️',
            severe: false
          }
        };
      });

      const avgHigh = days.reduce((s, d) => s + d.tMax, 0) / days.length;
      const avgLow = days.reduce((s, d) => s + d.tMin, 0) / days.length;
      const avgRainProb = days.reduce((s, d) => s + d.rainProb, 0) / days.length;
      const avgRainMm = days.reduce((s, d) => s + d.precipMm, 0) / days.length;
      const avgWind = days.reduce((s, d) => s + d.windMax, 0) / days.length;

      const tempScore = scoreTemperatureComfort(avgHigh, avgLow);
      const rainScore = scoreRainfall(avgRainProb, avgRainMm);
      const windScore = scoreWind(avgWind);
      // Historical ERA5 archive does not provide AQI or UV index directly; apply neutral 70 baseline & disclose clearly
      const aqiScore = 70;
      const uvScore = 70;

      const W = CG.CONFIG.VACATION_WEIGHTS;
      const finalScore = Math.round(
        tempScore * W.temperature +
        rainScore * W.rainfall +
        aqiScore * W.airQuality +
        uvScore * W.uv +
        windScore * W.wind
      );

      // Historical seasonal extreme climate flags (not live warnings)
      const severeReasons = [];
      if (avgRainMm >= 25) {
        severeReasons.push(`Historical daily rainfall averages ${CG.utils.formatPrecip(avgRainMm)}/day during this seasonal window (peak monsoon/wet period).`);
      }
      if (avgHigh >= 39) {
        severeReasons.push(`Historical afternoon highs average ${CG.utils.formatTemp(avgHigh)}, indicating extreme seasonal heat.`);
      }
      if (avgLow <= -12) {
        severeReasons.push(`Historical overnight lows average ${CG.utils.formatTemp(avgLow)}, indicating severe winter cold.`);
      }

      const severeOverride = severeReasons.length > 0;
      const adjustedScore = severeOverride ? Math.min(finalScore, 45) : finalScore;
      const rating = severeOverride
        ? 'Unfavourable'
        : adjustedScore >= 75
          ? 'Good'
          : adjustedScore >= 50
            ? 'Mixed'
            : 'Unfavourable';

      const factors = [
        {
          key: 'temperature',
          label: 'Historical Temp Comfort',
          weight: '30%',
          score: tempScore,
          color: progressColorForScore(tempScore),
          detail: `5-year seasonal mean highs ${CG.utils.formatTemp(avgHigh)} and lows ${CG.utils.formatTemp(avgLow)}.`
        },
        {
          key: 'rainfall',
          label: 'Historical Seasonal Rain',
          weight: '25%',
          score: rainScore,
          color: progressColorForScore(rainScore),
          detail: `Rainy-day frequency ~${Math.round(avgRainProb)}% historically; mean ${CG.utils.formatPrecip(avgRainMm)}/day.`
        },
        {
          key: 'airQuality',
          label: 'Air Quality (Archive N/A)',
          weight: '20%',
          score: aqiScore,
          color: progressColorForScore(aqiScore),
          detail: 'Historical archive does not include AQI observations; neutral baseline (70/100) applied.'
        },
        {
          key: 'uv',
          label: 'UV Conditions (Archive N/A)',
          weight: '10%',
          score: uvScore,
          color: progressColorForScore(uvScore),
          detail: 'Historical UV index unavailable in archive; neutral baseline (70/100) applied.'
        },
        {
          key: 'wind',
          label: 'Historical Wind Speeds',
          weight: '15%',
          score: windScore,
          color: progressColorForScore(windScore),
          detail: `5-year mean daily peak wind ${CG.utils.formatWind(avgWind)}.`
        }
      ];

      const reasons = this._buildReasons(factors, severeOverride, severeReasons, 'historical');

      return {
        mode: 'historical',
        todayIso,
        maxForecastIso,
        yearsUsed: windows.map((w) => w.refYear),
        destination,
        arrivalDate,
        departureDate,
        tripDays: days.length,
        score: adjustedScore,
        rawScore: finalScore,
        rating,
        severeOverride,
        severeReasons,
        factors,
        reasons,
        days,
        disclaimer:
          'Selected dates fall outside the 16-day live forecast window. This assessment uses 5-year historical seasonal averages as climate context ONLY—it is NOT a prediction of future weather and never guarantees travel safety or suitability.'
      };
    },

    _buildReasons(factors, severeOverride, severeReasons, mode) {
      const reasons = [];
      if (severeOverride) {
        reasons.push(
          mode === 'forecast'
            ? `Severe weather override triggered: ${severeReasons.join('; ')}.`
            : `Seasonal hazard context triggered: ${severeReasons.join(' ')}`
        );
      }

      const sorted = [...factors].sort((a, b) => a.score - b.score);
      const weakest = sorted[0];
      const strongest = sorted[sorted.length - 1];

      if (strongest) {
        reasons.push(`Strongest factor: ${strongest.label} (${strongest.score}/100) — ${strongest.detail}`);
      }
      if (weakest && weakest.key !== strongest.key) {
        reasons.push(`Primary limiting factor: ${weakest.label} (${weakest.score}/100) — ${weakest.detail}`);
      }
      return reasons;
    }
  };
})(window);
