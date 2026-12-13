/**
 * Chart.js Visualization Manager
 * Manages lifecycle, dark/light theme colors, and °C/°F conversions for all charts.
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});
  const instances = {};

  function themePalette() {
    const isDark = CG.state.theme === 'dark';
    return {
      text: isDark ? '#cbd5e1' : '#475569',
      grid: isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)'
    };
  }

  function createOrReplace(canvasId, config) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof global.Chart === 'undefined') return null;
    if (instances[canvasId]) {
      instances[canvasId].destroy();
    }
    instances[canvasId] = new global.Chart(canvas.getContext('2d'), config);
    return instances[canvasId];
  }

  CG.charts = {
    renderForecastTrend(weather, canvasId = 'dashboardForecastChart') {
      if (!weather || !weather.daily) return;
      const d = weather.daily;
      const days = d.time.slice(0, 7);
      const labels = days.map((dt) => CG.utils.formatDayShort(dt));
      const highs = d.temperature_2m_max.slice(0, 7).map((v) => {
        const c = CG.utils.convertTemp(v);
        return c !== null ? Number(c.toFixed(1)) : null;
      });
      const lows = d.temperature_2m_min.slice(0, 7).map((v) => {
        const c = CG.utils.convertTemp(v);
        return c !== null ? Number(c.toFixed(1)) : null;
      });
      const rainProb = d.precipitation_probability_max.slice(0, 7).map((v) => Number(v || 0));
      const pal = themePalette();

      createOrReplace(canvasId, {
        data: {
          labels,
          datasets: [
            {
              type: 'line',
              label: `Max Temp (°${CG.state.unit})`,
              data: highs,
              borderColor: '#ea580c',
              backgroundColor: 'rgba(234, 88, 12, 0.15)',
              tension: 0.35,
              borderWidth: 2.5,
              pointRadius: 4,
              yAxisID: 'yTemp'
            },
            {
              type: 'line',
              label: `Min Temp (°${CG.state.unit})`,
              data: lows,
              borderColor: '#0284c7',
              backgroundColor: 'rgba(2, 132, 199, 0.12)',
              tension: 0.35,
              borderWidth: 2.5,
              pointRadius: 4,
              yAxisID: 'yTemp'
            },
            {
              type: 'bar',
              label: 'Rain Prob (%)',
              data: rainProb,
              backgroundColor: 'rgba(13, 148, 136, 0.25)',
              borderColor: 'rgba(13, 148, 136, 0.65)',
              borderWidth: 1,
              borderRadius: 6,
              yAxisID: 'yRain'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { labels: { color: pal.text, boxWidth: 12 } }
          },
          scales: {
            x: { ticks: { color: pal.text }, grid: { color: pal.grid } },
            yTemp: {
              type: 'linear',
              position: 'left',
              title: { display: true, text: `Temp (°${CG.state.unit})`, color: pal.text },
              ticks: { color: pal.text },
              grid: { color: pal.grid }
            },
            yRain: {
              type: 'linear',
              position: 'right',
              min: 0,
              max: 100,
              title: { display: true, text: 'Rain %', color: pal.text },
              ticks: { color: pal.text },
              grid: { drawOnChartArea: false }
            }
          }
        }
      });
    },

    renderHourlyAqiUv(weather, airQuality, canvasId = 'dashboardAqiUvChart') {
      if (!weather || !weather.hourly) return;
      const nowPrefix = weather.current && weather.current.time ? weather.current.time.slice(0, 13) : '';
      let startIdx = weather.hourly.time.findIndex((t) => t.startsWith(nowPrefix));
      if (startIdx < 0) startIdx = 0;

      const sliceTimes = weather.hourly.time.slice(startIdx, startIdx + 24);
      const labels = sliceTimes.map((t) => t.slice(11, 16));
      const uvVals = weather.hourly.uv_index.slice(startIdx, startIdx + 24).map((v) => (v !== null ? Number(v) : 0));

      const aqiSeries = sliceTimes.map((t) => {
        if (!airQuality || !airQuality.hourly || !airQuality.hourly.time) return null;
        const idx = airQuality.hourly.time.indexOf(t);
        return idx >= 0 && airQuality.hourly.us_aqi[idx] !== null ? Number(airQuality.hourly.us_aqi[idx]) : null;
      });

      const pal = themePalette();
      createOrReplace(canvasId, {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'US AQI (Next 24h)',
              data: aqiSeries,
              borderColor: '#7c3aed',
              backgroundColor: 'rgba(124, 58, 237, 0.14)',
              fill: true,
              tension: 0.3,
              borderWidth: 2,
              yAxisID: 'yAqi'
            },
            {
              label: 'UV Index',
              data: uvVals,
              borderColor: '#d97706',
              backgroundColor: 'rgba(217, 119, 6, 0.15)',
              tension: 0.3,
              borderWidth: 2,
              yAxisID: 'yUv'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { labels: { color: pal.text, boxWidth: 12 } }
          },
          scales: {
            x: { ticks: { color: pal.text, maxTicksLimit: 8 }, grid: { color: pal.grid } },
            yAqi: {
              type: 'linear',
              position: 'left',
              beginAtZero: true,
              title: { display: true, text: 'US AQI', color: pal.text },
              ticks: { color: pal.text },
              grid: { color: pal.grid }
            },
            yUv: {
              type: 'linear',
              position: 'right',
              min: 0,
              suggestedMax: 12,
              title: { display: true, text: 'UV Index', color: pal.text },
              ticks: { color: pal.text },
              grid: { drawOnChartArea: false }
            }
          }
        }
      });
    },

    renderVacationChart(assessment) {
      if (!assessment || !assessment.days || !assessment.days.length) return;
      const labels = assessment.days.map((d) => CG.utils.formatDayShort(d.date));
      const highs = assessment.days.map((d) => {
        const c = CG.utils.convertTemp(d.tMax);
        return c !== null ? Number(c.toFixed(1)) : null;
      });
      const lows = assessment.days.map((d) => {
        const c = CG.utils.convertTemp(d.tMin);
        return c !== null ? Number(c.toFixed(1)) : null;
      });
      const precip = assessment.days.map((d) => Number(d.precipMm.toFixed(1)));
      const pal = themePalette();

      createOrReplace('vacationTrendChart', {
        data: {
          labels,
          datasets: [
            {
              type: 'line',
              label: `High (°${CG.state.unit})`,
              data: highs,
              borderColor: '#ea580c',
              tension: 0.3,
              borderWidth: 2.5,
              yAxisID: 'yTemp'
            },
            {
              type: 'line',
              label: `Low (°${CG.state.unit})`,
              data: lows,
              borderColor: '#0284c7',
              tension: 0.3,
              borderWidth: 2.5,
              yAxisID: 'yTemp'
            },
            {
              type: 'bar',
              label: 'Precipitation (mm)',
              data: precip,
              backgroundColor: 'rgba(37, 99, 235, 0.28)',
              borderColor: 'rgba(37, 99, 235, 0.7)',
              borderWidth: 1,
              borderRadius: 5,
              yAxisID: 'yMm'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { labels: { color: pal.text, boxWidth: 12 } }
          },
          scales: {
            x: { ticks: { color: pal.text }, grid: { color: pal.grid } },
            yTemp: {
              type: 'linear',
              position: 'left',
              title: { display: true, text: `Temp (°${CG.state.unit})`, color: pal.text },
              ticks: { color: pal.text },
              grid: { color: pal.grid }
            },
            yMm: {
              type: 'linear',
              position: 'right',
              beginAtZero: true,
              title: { display: true, text: 'Rain (mm)', color: pal.text },
              ticks: { color: pal.text },
              grid: { drawOnChartArea: false }
            }
          }
        }
      });
    },

    renderClimateCharts(climateData) {
      if (!climateData) return;
      const pal = themePalette();
      const temps = climateData.annualTemps.map((t) => {
        const c = CG.utils.convertTemp(t);
        return c !== null ? Number(c.toFixed(2)) : null;
      });
      const rolling5 = (climateData.rollingMean5Yr || []).map((t) => {
        const c = CG.utils.convertTemp(t);
        return c !== null ? Number(c.toFixed(2)) : null;
      });
      const trend = climateData.trendLine.map((t) => {
        const c = CG.utils.convertTemp(t);
        return c !== null ? Number(c.toFixed(2)) : null;
      });

      const datasets = [
        {
          label: `Annual Mean Temp (°${CG.state.unit})`,
          data: temps,
          borderColor: '#0284c7',
          backgroundColor: 'rgba(2, 132, 199, 0.10)',
          fill: true,
          tension: 0.25,
          borderWidth: 1.8,
          pointRadius: 2.2
        },
        ...(rolling5.length
          ? [
              {
                label: '5-Year Rolling Mean',
                data: rolling5,
                borderColor: '#0f766e',
                borderWidth: 2.5,
                tension: 0.35,
                pointRadius: 0
              }
            ]
          : []),
        {
          label: '30-Year OLS Linear Trend',
          data: trend,
          borderColor: '#dc2626',
          borderDash: [6, 4],
          borderWidth: 2.2,
          pointRadius: 0
        }
      ];

      createOrReplace('climateTempTrendChart', {
        type: 'line',
        data: {
          labels: climateData.years,
          datasets
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: { legend: { labels: { color: pal.text, boxWidth: 12 } } },
          scales: {
            x: { ticks: { color: pal.text }, grid: { color: pal.grid } },
            y: {
              title: { display: true, text: `Mean Temp (°${CG.state.unit})`, color: pal.text },
              ticks: { color: pal.text },
              grid: { color: pal.grid }
            }
          }
        }
      });

      createOrReplace('climateSeasonalRainChart', {
        type: 'bar',
        data: {
          labels: climateData.seasonalComparison.map((s) => s.label),
          datasets: [
            {
              label: `Baseline (${climateData.baselineLabel})`,
              data: climateData.seasonalComparison.map((s) => Math.round(s.baselineMm)),
              backgroundColor: 'rgba(100, 116, 139, 0.45)',
              borderColor: 'rgba(100, 116, 139, 0.85)',
              borderWidth: 1,
              borderRadius: 6
            },
            {
              label: `Recent (${climateData.recentLabel})`,
              data: climateData.seasonalComparison.map((s) => Math.round(s.recentMm)),
              backgroundColor: 'rgba(13, 148, 136, 0.65)',
              borderColor: 'rgba(13, 148, 136, 1)',
              borderWidth: 1,
              borderRadius: 6
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: pal.text, boxWidth: 12 } } },
          scales: {
            x: { ticks: { color: pal.text }, grid: { color: pal.grid } },
            y: {
              beginAtZero: true,
              title: { display: true, text: 'Mean Seasonal Precipitation (mm)', color: pal.text },
              ticks: { color: pal.text },
              grid: { color: pal.grid }
            }
          }
        }
      });
    }
  };
})(window);
