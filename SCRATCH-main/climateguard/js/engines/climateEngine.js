/**
 * Climate History & Climate Change Analytics Engine
 * Fetches 30 years of daily Open-Meteo Archive reanalysis data and computes:
 * - Annual mean, daytime max, and nighttime min temperatures
 * - 5-year centered/trailing rolling mean & OLS linear trend (°C/decade, ± std error, R²)
 * - Baseline (first 15 yrs) vs Recent (last 15 yrs) temperature, extremes, and seasonal rainfall shifts
 * - Seasons tailored for Nepal & global monsoon hydrology: Winter (DJF), Pre-Monsoon (MAM), Monsoon (JJAS), Post-Monsoon (ON)
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  function linearRegressionWithStats(xs, ys) {
    const n = xs.length;
    if (n < 3) return { slope: 0, intercept: ys[0] || 0, stdErrSlope: 0, rSquared: 0 };
    const meanX = xs.reduce((a, b) => a + b, 0) / n;
    const meanY = ys.reduce((a, b) => a + b, 0) / n;
    let num = 0;
    let denX = 0;
    let denY = 0;
    for (let i = 0; i < n; i += 1) {
      const dx = xs[i] - meanX;
      const dy = ys[i] - meanY;
      num += dx * dy;
      denX += dx * dx;
      denY += dy * dy;
    }
    const slope = denX === 0 ? 0 : num / denX;
    const intercept = meanY - slope * meanX;

    let sse = 0;
    for (let i = 0; i < n; i += 1) {
      const pred = intercept + slope * xs[i];
      sse += (ys[i] - pred) ** 2;
    }
    const s2 = sse / (n - 2);
    const stdErrSlope = denX === 0 ? 0 : Math.sqrt(s2 / denX);
    const rSquared = denY === 0 ? 0 : (num * num) / (denX * denY);

    return { slope, intercept, stdErrSlope, rSquared };
  }

  function computeRollingMean(values, windowSize = 5) {
    const half = Math.floor(windowSize / 2);
    return values.map((_, i) => {
      const start = Math.max(0, i - half);
      const end = Math.min(values.length - 1, i + half);
      let sum = 0;
      let count = 0;
      for (let j = start; j <= end; j += 1) {
        if (values[j] !== null && values[j] !== undefined) {
          sum += values[j];
          count += 1;
        }
      }
      return count ? sum / count : null;
    });
  }

  function getSeasonKey(monthNum) {
    if (monthNum === 12 || monthNum <= 2) return 'winter';
    if (monthNum >= 3 && monthNum <= 5) return 'preMonsoon';
    if (monthNum >= 6 && monthNum <= 9) return 'monsoon';
    return 'postMonsoon';
  }

  CG.climateEngine = {
    async analyzeLocation(location) {
      const currentYear = new Date().getFullYear();
      const endYear = currentYear - 1;
      const startYear = endYear - (CG.CONFIG.CLIMATE_YEARS - 1);

      const startDate = `${startYear}-01-01`;
      const endDate = `${endYear}-12-31`;

      const raw = await CG.api.fetchHistoricalArchive(location.latitude, location.longitude, startDate, endDate);
      const d = raw.daily || {};
      const times = d.time || [];

      if (!times.length) {
        throw new Error('Historical archive returned no observations for this coordinate.');
      }

      const byYear = {};
      for (let y = startYear; y <= endYear; y += 1) {
        byYear[y] = {
          tempSum: 0,
          tempCount: 0,
          tmaxSum: 0,
          tmaxCount: 0,
          tminSum: 0,
          tminCount: 0,
          precipSum: 0,
          hotDays30: 0,
          frostDays0: 0,
          heavyRainDays20: 0,
          seasons: { winter: 0, preMonsoon: 0, monsoon: 0, postMonsoon: 0 }
        };
      }

      let validObservationDays = 0;
      times.forEach((dateStr, i) => {
        const y = Number(dateStr.slice(0, 4));
        const m = Number(dateStr.slice(5, 7));
        const bucket = byYear[y];
        if (!bucket) return;

        const tMean = d.temperature_2m_mean?.[i];
        const tMax = d.temperature_2m_max?.[i];
        const tMin = d.temperature_2m_min?.[i];
        const precip = d.precipitation_sum?.[i];

        if (tMean !== null && tMean !== undefined) {
          bucket.tempSum += Number(tMean);
          bucket.tempCount += 1;
          validObservationDays += 1;
        }
        if (tMax !== null && tMax !== undefined) {
          const mx = Number(tMax);
          bucket.tmaxSum += mx;
          bucket.tmaxCount += 1;
          if (mx >= 30) bucket.hotDays30 += 1;
        }
        if (tMin !== null && tMin !== undefined) {
          const mn = Number(tMin);
          bucket.tminSum += mn;
          bucket.tminCount += 1;
          if (mn <= 0) bucket.frostDays0 += 1;
        }
        if (precip !== null && precip !== undefined) {
          const p = Number(precip);
          bucket.precipSum += p;
          bucket.seasons[getSeasonKey(m)] += p;
          if (p >= 20) bucket.heavyRainDays20 += 1;
        }
      });

      const years = [];
      const annualTemps = [];
      const annualTmax = [];
      const annualTmin = [];
      const annualPrecip = [];
      const annualHotDays = [];
      const annualFrostDays = [];
      const annualHeavyRainDays = [];
      const seasonalSeries = [];

      for (let y = startYear; y <= endYear; y += 1) {
        const b = byYear[y];
        if (b.tempCount > 300) {
          years.push(y);
          annualTemps.push(b.tempSum / b.tempCount);
          annualTmax.push(b.tmaxCount ? b.tmaxSum / b.tmaxCount : b.tempSum / b.tempCount);
          annualTmin.push(b.tminCount ? b.tminSum / b.tminCount : b.tempSum / b.tempCount);
          annualPrecip.push(b.precipSum);
          annualHotDays.push(b.hotDays30);
          annualFrostDays.push(b.frostDays0);
          annualHeavyRainDays.push(b.heavyRainDays20);
          seasonalSeries.push({ year: y, ...b.seasons });
        }
      }

      if (years.length < 5) {
        throw new Error('Insufficient multi-year climate observations returned for trend calculation.');
      }

      const reg = linearRegressionWithStats(years, annualTemps);
      const regMax = linearRegressionWithStats(years, annualTmax);
      const regMin = linearRegressionWithStats(years, annualTmin);

      const trendLine = years.map((y) => reg.intercept + reg.slope * y);
      const rollingMean5Yr = computeRollingMean(annualTemps, 5);
      const warmingPerDecadeC = reg.slope * 10;
      const warmingStdErrPerDecadeC = reg.stdErrSlope * 10;
      const warmingCi95PerDecadeC = warmingStdErrPerDecadeC * 1.96;

      const splitIdx = Math.floor(years.length / 2);
      const baselineYears = years.slice(0, splitIdx);
      const recentYears = years.slice(splitIdx);

      const avgSlice = (arr, s, e) => {
        const sub = arr.slice(s, e);
        return sub.length ? sub.reduce((a, b) => a + b, 0) / sub.length : 0;
      };

      const baselineMeanTempC = avgSlice(annualTemps, 0, splitIdx);
      const recentMeanTempC = avgSlice(annualTemps, splitIdx, years.length);
      const tempAnomalyC = recentMeanTempC - baselineMeanTempC;

      const baselinePrecipMm = avgSlice(annualPrecip, 0, splitIdx);
      const recentPrecipMm = avgSlice(annualPrecip, splitIdx, years.length);

      const extremes = {
        hotDaysBaseline: avgSlice(annualHotDays, 0, splitIdx),
        hotDaysRecent: avgSlice(annualHotDays, splitIdx, years.length),
        frostDaysBaseline: avgSlice(annualFrostDays, 0, splitIdx),
        frostDaysRecent: avgSlice(annualFrostDays, splitIdx, years.length),
        heavyRainDaysBaseline: avgSlice(annualHeavyRainDays, 0, splitIdx),
        heavyRainDaysRecent: avgSlice(annualHeavyRainDays, splitIdx, years.length)
      };

      // Decadal averages (split into up to 3 ~10-year slices)
      const decades = [];
      for (let idx = 0; idx < years.length; idx += 10) {
        const endIdx = Math.min(years.length, idx + 10);
        decades.push({
          label: `${years[idx]}–${years[endIdx - 1]}`,
          meanTempC: avgSlice(annualTemps, idx, endIdx),
          meanPrecipMm: avgSlice(annualPrecip, idx, endIdx)
        });
      }

      const seasonKeys = ['winter', 'preMonsoon', 'monsoon', 'postMonsoon'];
      const seasonLabels = {
        winter: 'Winter (Dec–Feb)',
        preMonsoon: 'Pre-Monsoon / Spring (Mar–May)',
        monsoon: 'Monsoon / Summer (Jun–Sep)',
        postMonsoon: 'Post-Monsoon / Autumn (Oct–Nov)'
      };

      const seasonalComparison = seasonKeys.map((key) => {
        const baseAvg =
          seasonalSeries.slice(0, splitIdx).reduce((acc, row) => acc + row[key], 0) / Math.max(1, splitIdx);
        const recAvg =
          seasonalSeries.slice(splitIdx).reduce((acc, row) => acc + row[key], 0) /
          Math.max(1, seasonalSeries.length - splitIdx);
        return {
          key,
          label: seasonLabels[key],
          baselineMm: baseAvg,
          recentMm: recAvg,
          changePct: baseAvg > 0 ? ((recAvg - baseAvg) / baseAvg) * 100 : 0
        };
      });

      const warmestIdx = annualTemps.indexOf(Math.max(...annualTemps));
      const coolestIdx = annualTemps.indexOf(Math.min(...annualTemps));

      return {
        location,
        startYear: years[0],
        endYear: years[years.length - 1],
        totalYears: years.length,
        validObservationDays,
        baselineLabel: `${baselineYears[0]}–${baselineYears[baselineYears.length - 1]}`,
        recentLabel: `${recentYears[0]}–${recentYears[recentYears.length - 1]}`,
        years,
        annualTemps,
        annualTmax,
        annualTmin,
        rollingMean5Yr,
        trendLine,
        annualPrecip,
        warmingPerDecadeC,
        warmingStdErrPerDecadeC,
        warmingCi95PerDecadeC,
        rSquared: reg.rSquared,
        tmaxWarmingPerDecadeC: regMax.slope * 10,
        tminWarmingPerDecadeC: regMin.slope * 10,
        baselineMeanTempC,
        recentMeanTempC,
        tempAnomalyC,
        baselinePrecipMm,
        recentPrecipMm,
        extremes,
        decades,
        seasonalComparison,
        warmestYear: { year: years[warmestIdx], tempC: annualTemps[warmestIdx] },
        coolestYear: { year: years[coolestIdx], tempC: annualTemps[coolestIdx] }
      };
    }
  };
})(window);
