/**
 * Vacation Destination Suitability Checker Engine
 * Weighted scoring:
 *   Temperature 30% | Rainfall 25% | Air Quality 20% | UV 10% | Wind 15%
 * Supports:
 * - Live 16-day forecast evaluation (with daily mean + peak AQI & hourly detail)
 * - 5-year historical seasonal context when dates fall beyond forecast horizon
 * - Hybrid blending when a trip straddles the 16-day forecast boundary
 * - Automatic Severe Weather Override
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  function clamp(val, min = 0, max = 100) {
    return Math.max(min, Math.min(max, val));
  }

  function scoreTemperatureComfort(avgHighC, avgLowC, avgAppMaxC = null) {
    const meanDayC = (avgHighC + avgLowC) / 2;
    let score = 96;
    if (meanDayC >= 17 && meanDayC <= 26) {
      score = 96;
    } else if (meanDayC > 26) {
      score = 96 - (meanDayC - 26) * 5.2;
    } else {
      score = 96 - (17 - meanDayC) * 4.2;
    }

    // Account for oppressive daytime highs, apparent heat stress, freezing nights, and wide diurnal swings
    const effectiveHigh = avgAppMaxC !== null && !Number.isNaN(avgAppMaxC) ? Math.max(avgHighC, avgAppMaxC) : avgHighC;
    if (effectiveHigh >= 34) score -= (effectiveHigh - 34) * 3.2;
    if (avgHighC >= 37) score -= 10;
    if (avgLowC <= 2) score -= (2 - avgLowC) * 1.8;
    if (avgLowC <= -5) score -= 8;

    const diurnalSwing = avgHighC - avgLowC;
    if (diurnalSwing > 16) {
      score -= Math.min(12, (diurnalSwing - 16) * 1.3);
    }

    return Math.round(clamp(score));
  }

  function scoreRainfall(avgRainProb, avgRainMm, maxRainMm = null, wetDaysFrac = null) {
    let score = 100;
    if (avgRainProb !== null && avgRainProb !== undefined) {
      score -= avgRainProb * 0.50;
    }
    if (avgRainMm !== null && avgRainMm !== undefined && avgRainMm > 1.5) {
      score -= Math.min(44, (avgRainMm - 1.5) * 2.2);
    }
    if (maxRainMm !== null && maxRainMm > 20) {
      score -= Math.min(14, (maxRainMm - 20) * 0.45);
    }
    if (wetDaysFrac !== null && wetDaysFrac > 0.5) {
      score -= (wetDaysFrac - 0.5) * 16;
    }
    return Math.round(clamp(score));
  }

  function aqiToScore(aqi) {
    if (aqi === null || aqi === undefined) return null;
    if (aqi <= 35) return 98;
    if (aqi <= 50) return 90;
    if (aqi <= 100) return 88 - ((aqi - 50) / 50) * 23;
    if (aqi <= 150) return 65 - ((aqi - 100) / 50) * 25;
    if (aqi <= 200) return 40 - ((aqi - 150) / 50) * 22;
    return clamp(18 - ((aqi - 200) / 100) * 18);
  }

  function scoreAirQuality(avgMeanAqi, avgPeakAqi = null) {
    if (avgMeanAqi === null || avgMeanAqi === undefined) return null;
    const meanS = aqiToScore(avgMeanAqi);
    if (avgPeakAqi === null || avgPeakAqi === undefined) return Math.round(meanS);
    const peakS = aqiToScore(avgPeakAqi);
    return Math.round(clamp(meanS * 0.72 + peakS * 0.28));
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

  function buildDateForYear(year, month, day) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const safeDay = month === 2 && day === 29 && !isLeap ? 28 : day;
    return `${year}-${String(month).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
  }

  function addUtcDays(isoDate, days) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days));
    return dt.toISOString().slice(0, 10);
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

      if (arrivalDate >= todayIso && departureDate <= maxForecastIso) {
        return this._evaluateLiveForecast(destination, arrivalDate, departureDate);
      }
      if (arrivalDate >= todayIso && arrivalDate <= maxForecastIso && departureDate > maxForecastIso) {
        return this._evaluateHybrid(destination, arrivalDate, departureDate, todayIso, maxForecastIso);
      }
      return this._evaluateHistoricalContext(destination, arrivalDate, departureDate, todayIso, maxForecastIso);
    },

    async _evaluateHybrid(destination, arrivalDate, departureDate, todayIso, maxForecastIso) {
      const histStart = addUtcDays(maxForecastIso, 1);
      const [livePart, histPart] = await Promise.all([
        this._evaluateLiveForecast(destination, arrivalDate, maxForecastIso),
        this._evaluateHistoricalContext(destination, histStart, departureDate, todayIso, maxForecastIso)
      ]);

      const days = [...livePart.days, ...histPart.days];
      const avgHigh = days.reduce((s, d) => s + d.tMax, 0) / days.length;
      const avgLow = days.reduce((s, d) => s + d.tMin, 0) / days.length;
      const avgRainProb = days.reduce((s, d) => s + d.rainProb, 0) / days.length;
      const avgRainMm = days.reduce((s, d) => s + d.precipMm, 0) / days.length;
      const maxRainMm = Math.max(...days.map((d) => d.precipMm));
      const wetDaysFrac = days.filter((d) => d.precipMm >= 1 || d.rainProb >= 55).length / days.length;
      const avgWind = days.reduce((s, d) => s + d.windMax, 0) / days.length;

      const tempScore = scoreTemperatureComfort(avgHigh, avgLow);
      const rainScore = scoreRainfall(avgRainProb, avgRainMm, maxRainMm, wetDaysFrac);
      const windScore = scoreWind(avgWind);

      const liveW = livePart.tripDays / days.length;
      const histW = histPart.tripDays / days.length;
      const aqiScore = Math.round(livePart.factors.find((f) => f.key === 'airQuality').score * liveW + 70 * histW);
      const uvScore = Math.round(livePart.factors.find((f) => f.key === 'uv').score * liveW + 70 * histW);

      const W = CG.CONFIG.VACATION_WEIGHTS;
      const rawWeighted = Math.round(
        tempScore * W.temperature +
        rainScore * W.rainfall +
        aqiScore * W.airQuality +
        uvScore * W.uv +
        windScore * W.wind
      );

      const severeReasons = [...livePart.severeReasons, ...histPart.severeReasons];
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
          detail: `Blended highs ${CG.utils.formatTemp(avgHigh)} and lows ${CG.utils.formatTemp(avgLow)} (${livePart.tripDays}d live forecast + ${histPart.tripDays}d 5-yr climate).`
        },
        {
          key: 'rainfall',
          label: 'Rainfall & Wet Weather',
          weight: '25%',
          score: rainScore,
          color: progressColorForScore(rainScore),
          detail: `Mean rain likelihood ${Math.round(avgRainProb)}%, avg ${CG.utils.formatPrecip(avgRainMm)}/day (peak ${CG.utils.formatPrecip(maxRainMm)}).`
        },
        {
          key: 'airQuality',
          label: 'Air Quality (Partial Forecast)',
          weight: '20%',
          score: aqiScore,
          color: progressColorForScore(aqiScore),
          detail: `Uses live AQI where available (${livePart.tripDays}d forecast window) and neutral 70/100 beyond.`
        },
        {
          key: 'uv',
          label: 'UV Conditions (Partial Forecast)',
          weight: '10%',
          score: uvScore,
          color: progressColorForScore(uvScore),
          detail: `Uses live UV forecast for first ${livePart.tripDays} day(s) and neutral 70/100 beyond.`
        },
        {
          key: 'wind',
          label: 'Wind Conditions',
          weight: '15%',
          score: windScore,
          color: progressColorForScore(windScore),
          detail: `Blended mean daily max wind ${CG.utils.formatWind(avgWind)}.`
        }
      ];

      const reasons = this._buildReasons(factors, severeOverride, severeReasons, 'hybrid');

      return {
        mode: 'hybrid',
        liveDaysCount: livePart.tripDays,
        historicalDaysCount: histPart.tripDays,
        yearsUsed: histPart.yearsUsed,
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
          `First ${livePart.tripDays} day(s) use live forecast data; remaining ${histPart.tripDays} day(s) beyond the ${CG.CONFIG.FORECAST_WINDOW_DAYS}-day horizon use 5-year historical seasonal averages (not a future prediction).`
      };
    },

    async _evaluateLiveForecast(destination, arrivalDate, departureDate) {
      const [weather, airQuality] = await Promise.all([
        CG.api.fetchWeatherForecast(destination.latitude, destination.longitude),
        CG.api.fetchAirQuality(destination.latitude, destination.longitude).catch(() => null)
      ]);

      const daily = weather.daily || {};
      const times = daily.time || [];

      // Map daily mean & max US AQI from hourly AQI series where available (first 7 days)
      const dailyAqiBuckets = {};
      if (airQuality && airQuality.hourly && Array.isArray(airQuality.hourly.time)) {
        airQuality.hourly.time.forEach((t, idx) => {
          const dayKey = t.slice(0, 10);
          const val = airQuality.hourly.us_aqi[idx];
          if (val !== null && val !== undefined) {
            if (!dailyAqiBuckets[dayKey]) dailyAqiBuckets[dayKey] = { sum: 0, count: 0, max: 0 };
            const num = Number(val);
            dailyAqiBuckets[dayKey].sum += num;
            dailyAqiBuckets[dayKey].count += 1;
            dailyAqiBuckets[dayKey].max = Math.max(dailyAqiBuckets[dayKey].max, num);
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
          const appMax = daily.apparent_temperature_max?.[i] !== null && daily.apparent_temperature_max?.[i] !== undefined
            ? Number(daily.apparent_temperature_max[i])
            : tMax;
          const precipMm = Number(daily.precipitation_sum[i] || 0);
          const rainProb = daily.precipitation_probability_max[i] !== null ? Number(daily.precipitation_probability_max[i]) : 0;
          const uvMax = daily.uv_index_max[i] !== null ? Number(daily.uv_index_max[i]) : null;
          const windMax = Number(daily.wind_speed_10m_max[i] || 0);
          const gustMax = Number(daily.wind_gusts_10m_max[i] || 0);
          const aqiBucket = dailyAqiBuckets[dateStr];
          const dayAqiMean = aqiBucket && aqiBucket.count ? aqiBucket.sum / aqiBucket.count : null;
          const dayAqiMax = aqiBucket ? aqiBucket.max : null;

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
          if (dayAqiMax !== null && dayAqiMax >= 201) {
            severeReasons.push(`${CG.utils.formatDayShort(dateStr)}: Very Unhealthy / Hazardous air peak (AQI ${Math.round(dayAqiMax)})`);
          }

          days.push({
            date: dateStr,
            code,
            wmo,
            tMax,
            tMin,
            appMax,
            precipMm,
            rainProb,
            uvMax,
            windMax,
            gustMax,
            aqi: dayAqiMax,
            aqiMean: dayAqiMean
          });
        }
      });

      if (!days.length) {
        throw new Error('No forecast days matched the selected dates.');
      }

      const avgHigh = days.reduce((s, d) => s + d.tMax, 0) / days.length;
      const avgLow = days.reduce((s, d) => s + d.tMin, 0) / days.length;
      const avgAppMax = days.reduce((s, d) => s + d.appMax, 0) / days.length;
      const avgRainProb = days.reduce((s, d) => s + d.rainProb, 0) / days.length;
      const avgRainMm = days.reduce((s, d) => s + d.precipMm, 0) / days.length;
      const maxRainMm = Math.max(...days.map((d) => d.precipMm));
      const wetDaysFrac = days.filter((d) => d.precipMm >= 1 || d.rainProb >= 60).length / days.length;
      const avgWind = days.reduce((s, d) => s + d.windMax, 0) / days.length;

      const uvVals = days.map((d) => d.uvMax).filter((v) => v !== null);
      const avgUv = uvVals.length ? uvVals.reduce((s, v) => s + v, 0) / uvVals.length : null;

      const aqiMeanVals = days.map((d) => d.aqiMean).filter((v) => v !== null);
      const aqiMaxVals = days.map((d) => d.aqi).filter((v) => v !== null);
      const avgMeanAqi = aqiMeanVals.length ? aqiMeanVals.reduce((s, v) => s + v, 0) / aqiMeanVals.length : null;
      const avgPeakAqi = aqiMaxVals.length ? aqiMaxVals.reduce((s, v) => s + v, 0) / aqiMaxVals.length : null;

      const tempScore = scoreTemperatureComfort(avgHigh, avgLow, avgAppMax);
      const rainScore = scoreRainfall(avgRainProb, avgRainMm, maxRainMm, wetDaysFrac);
      const aqiScore = avgMeanAqi !== null ? scoreAirQuality(avgMeanAqi, avgPeakAqi) : 70;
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
          detail: `Avg highs ${CG.utils.formatTemp(avgHigh)} (feels ${CG.utils.formatTemp(avgAppMax)}) and lows ${CG.utils.formatTemp(avgLow)}.`
        },
        {
          key: 'rainfall',
          label: 'Rainfall & Wet Weather',
          weight: '25%',
          score: rainScore,
          color: progressColorForScore(rainScore),
          detail: `Avg rain probability ${Math.round(avgRainProb)}%, avg ${CG.utils.formatPrecip(avgRainMm)}/day (peak ${CG.utils.formatPrecip(maxRainMm)}).`
        },
        {
          key: 'airQuality',
          label: 'Air Quality',
          weight: '20%',
          score: aqiScore,
          color: progressColorForScore(aqiScore),
          detail: avgMeanAqi !== null
            ? `Daily mean US AQI ${Math.round(avgMeanAqi)} (peak ${Math.round(avgPeakAqi)}, ${CG.classifyAqi(avgMeanAqi).label}) across ${aqiMeanVals.length} AQI day(s).`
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

      const tripLen = CG.utils.diffDaysInclusive(arrivalDate, departureDate);
      const dayBuckets = Array.from({ length: tripLen }, () => ({
        tMaxList: [],
        tMinList: [],
        precipList: [],
        windList: []
      }));

      archiveResponses.forEach((resp, wIdx) => {
        const wStart = windows[wIdx].start;
        const d = resp.daily || {};
        const times = d.time || [];
        times.forEach((dateStr, i) => {
          const offsetIdx = CG.utils.diffDaysInclusive(wStart, dateStr) - 1;
          if (offsetIdx >= 0 && offsetIdx < tripLen) {
            const tMax = d.temperature_2m_max?.[i];
            const tMin = d.temperature_2m_min?.[i];
            const precip = d.precipitation_sum?.[i];
            const wind = d.wind_speed_10m_max?.[i];
            if (tMax !== null && tMax !== undefined) dayBuckets[offsetIdx].tMaxList.push(Number(tMax));
            if (tMin !== null && tMin !== undefined) dayBuckets[offsetIdx].tMinList.push(Number(tMin));
            if (precip !== null && precip !== undefined) dayBuckets[offsetIdx].precipList.push(Number(precip));
            if (wind !== null && wind !== undefined) dayBuckets[offsetIdx].windList.push(Number(wind));
          }
        });
      });

      const days = dayBuckets.map((bucket, idx) => {
        const dateStr = addUtcDays(arrivalDate, idx);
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
          tMaxRange: bucket.tMaxList.length ? [Math.min(...bucket.tMaxList), Math.max(...bucket.tMaxList)] : null,
          tMinRange: bucket.tMinList.length ? [Math.min(...bucket.tMinList), Math.max(...bucket.tMinList)] : null,
          precipMm,
          precipMaxHist: bucket.precipList.length ? Math.max(...bucket.precipList) : null,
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
      const maxRainMm = Math.max(...days.map((d) => d.precipMm));
      const wetDaysFrac = days.filter((d) => d.rainProb >= 50).length / days.length;
      const avgWind = days.reduce((s, d) => s + d.windMax, 0) / days.length;

      const allHighs = dayBuckets.flatMap((b) => b.tMaxList);
      const allLows = dayBuckets.flatMap((b) => b.tMinList);
      const histHighMin = allHighs.length ? Math.min(...allHighs) : avgHigh;
      const histHighMax = allHighs.length ? Math.max(...allHighs) : avgHigh;
      const histLowMin = allLows.length ? Math.min(...allLows) : avgLow;
      const histLowMax = allLows.length ? Math.max(...allLows) : avgLow;

      const tempScore = scoreTemperatureComfort(avgHigh, avgLow);
      const rainScore = scoreRainfall(avgRainProb, avgRainMm, maxRainMm, wetDaysFrac);
      const windScore = scoreWind(avgWind);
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
          detail: `5-yr mean highs ${CG.utils.formatTemp(avgHigh)} (range ${CG.utils.formatTemp(histHighMin, 0)}–${CG.utils.formatTemp(histHighMax, 0)}) & lows ${CG.utils.formatTemp(avgLow)} (range ${CG.utils.formatTemp(histLowMin, 0)}–${CG.utils.formatTemp(histLowMax, 0)}).`
        },
        {
          key: 'rainfall',
          label: 'Historical Seasonal Rain',
          weight: '25%',
          score: rainScore,
          color: progressColorForScore(rainScore),
          detail: `Rainy-day frequency ~${Math.round(avgRainProb)}% historically (≥1 mm/day); mean ${CG.utils.formatPrecip(avgRainMm)}/day.`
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
        sampleObservations: allHighs.length,
        tempSpread: { histHighMin, histHighMax, histLowMin, histLowMax },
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
