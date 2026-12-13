/**
 * Climate History & Climate Change Analytics Engine
 * Fetches 30 years of daily Open-Meteo Archive reanalysis data and computes:
 * - Annual mean temperatures, 5-year rolling mean, and linear warming trend (°C/decade)
 * - Baseline (first 15 yrs) vs Recent (last 15 yrs) temperature & seasonal rainfall comparison
 * - Seasons tailored for Nepal & global monsoon hydrology: Winter (DJF), Pre-Monsoon (MAM), Monsoon (JJAS), Post-Monsoon (ON)
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  function linearRegression(xs, ys) {
    const n = xs.length;
    if (n < 2) return { slope: 0, intercept: ys[0] || 0 };
    const meanX = xs.reduce((a, b) => a + b, 0) / n;
    const meanY = ys.reduce((a, b) => a + b, 0) / n;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i += 1) {
      num += (xs[i] - meanX) * (ys[i] - meanY);
      den += (xs[i] - meanX) ** 2;
    }
    const slope = den === 0 ? 0 : num / den;
    return { slope, intercept: meanY - slope * meanX };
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
          precipSum: 0,
          seasons: { winter: 0, preMonsoon: 0, monsoon: 0, postMonsoon: 0 }
        };
      }

      times.forEach((dateStr, i) => {
        const y = Number(dateStr.slice(0, 4));
        const m = Number(dateStr.slice(5, 7));
        const bucket = byYear[y];
        if (!bucket) return;

        const tMean = d.temperature_2m_mean[i];
        const precip = d.precipitation_sum[i];

        if (tMean !== null && tMean !== undefined) {
          bucket.tempSum += Number(tMean);
          bucket.tempCount += 1;
        }
        if (precip !== null && precip !== undefined) {
          const p = Number(precip);
          bucket.precipSum += p;
          bucket.seasons[getSeasonKey(m)] += p;
        }
      });

      const years = [];
      const annualTemps = [];
      const annualPrecip = [];
      const seasonalSeries = [];

      for (let y = startYear; y <= endYear; y += 1) {
        const b = byYear[y];
        if (b.tempCount > 300) {
          years.push(y);
          annualTemps.push(b.tempSum / b.tempCount);
          annualPrecip.push(b.precipSum);
          seasonalSeries.push({ year: y, ...b.seasons });
        }
      }

      const reg = linearRegression(years, annualTemps);
      const trendLine = years.map((y) => reg.intercept + reg.slope * y);
      const warmingPerDecadeC = reg.slope * 10;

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
        baselineLabel: `${baselineYears[0]}–${baselineYears[baselineYears.length - 1]}`,
        recentLabel: `${recentYears[0]}–${recentYears[recentYears.length - 1]}`,
        years,
        annualTemps,
        trendLine,
        annualPrecip,
        warmingPerDecadeC,
        baselineMeanTempC,
        recentMeanTempC,
        tempAnomalyC,
        baselinePrecipMm,
        recentPrecipMm,
        seasonalComparison,
        warmestYear: { year: years[warmestIdx], tempC: annualTemps[warmestIdx] },
        coolestYear: { year: years[coolestIdx], tempC: annualTemps[coolestIdx] }
      };
    }
  };
})(window);
