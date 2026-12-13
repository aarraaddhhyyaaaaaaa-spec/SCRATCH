/**
 * Smart Health & Hydration Assistant Engine
 * Evaluates live weather, dew point, elevation, multi-pollutant air quality,
 * and next-12-hour hourly conditions to produce accurate outdoor guidance.
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  function findBestOutdoorWindow(weather, airQuality) {
    if (!weather || !weather.hourly || !Array.isArray(weather.hourly.time)) return null;
    const startIdx = CG.api.resolveCurrentHourIndex(weather);
    const limit = Math.min(weather.hourly.time.length, startIdx + 12);
    const aqTimes = airQuality && airQuality.hourly && Array.isArray(airQuality.hourly.time) ? airQuality.hourly.time : null;

    let best = null;
    for (let i = startIdx; i < limit; i += 1) {
      const t = weather.hourly.time[i];
      const temp = Number(weather.hourly.temperature_2m?.[i] ?? 20);
      const appTemp = Number(weather.hourly.apparent_temperature?.[i] ?? temp);
      const rainProb = Number(weather.hourly.precipitation_probability?.[i] ?? 0);
      const precip = Number(weather.hourly.precipitation?.[i] ?? 0);
      const uv = Number(weather.hourly.uv_index?.[i] ?? 0);
      const wind = Number(weather.hourly.wind_speed_10m?.[i] ?? 0);
      const wCode = weather.hourly.weather_code?.[i];
      const wmo = CG.getWmoInfo(wCode, 1);

      let aqi = null;
      if (aqTimes) {
        const aqIdx = aqTimes.indexOf(t);
        if (aqIdx >= 0 && airQuality.hourly.us_aqi?.[aqIdx] !== null && airQuality.hourly.us_aqi?.[aqIdx] !== undefined) {
          aqi = Number(airQuality.hourly.us_aqi[aqIdx]);
        }
      }

      // Compute hour comfort score (higher = safer/more pleasant outdoors)
      let score = 100;
      if (wmo.severe) score -= 55;
      score -= rainProb * 0.45;
      if (precip > 0.5) score -= Math.min(35, precip * 6);
      if (appTemp > 27) score -= (appTemp - 27) * 3.5;
      if (appTemp < 10) score -= (10 - appTemp) * 2.5;
      if (uv >= 6) score -= (uv - 5) * 4;
      if (wind >= 25) score -= (wind - 25) * 1.2;
      if (aqi !== null && aqi > 50) score -= Math.min(45, (aqi - 50) * 0.35);

      if (!best || score > best.score) {
        best = {
          time: t,
          hourLabel: CG.utils.formatTime(t),
          score: Math.round(Math.max(0, Math.min(100, score))),
          temp,
          appTemp,
          rainProb,
          precip,
          uv,
          wind,
          aqi,
          wmo
        };
      }
    }
    return best;
  }

  function summarizeUpcoming12h(weather, airQuality) {
    if (!weather || !weather.hourly || !Array.isArray(weather.hourly.time)) return null;
    const startIdx = CG.api.resolveCurrentHourIndex(weather);
    const limit = Math.min(weather.hourly.time.length, startIdx + 12);
    const aqTimes = airQuality && airQuality.hourly && Array.isArray(airQuality.hourly.time) ? airQuality.hourly.time : null;

    let maxRainProb = 0;
    let maxPrecip = 0;
    let maxWind = 0;
    let maxUv = 0;
    let maxAqi = null;
    let severeHour = null;

    for (let i = startIdx; i < limit; i += 1) {
      const t = weather.hourly.time[i];
      const rp = Number(weather.hourly.precipitation_probability?.[i] ?? 0);
      const pr = Number(weather.hourly.precipitation?.[i] ?? 0);
      const ws = Number(weather.hourly.wind_speed_10m?.[i] ?? 0);
      const uv = Number(weather.hourly.uv_index?.[i] ?? 0);
      const wmo = CG.getWmoInfo(weather.hourly.weather_code?.[i], 1);
      if (rp > maxRainProb) maxRainProb = rp;
      if (pr > maxPrecip) maxPrecip = pr;
      if (ws > maxWind) maxWind = ws;
      if (uv > maxUv) maxUv = uv;
      if (wmo.severe && !severeHour) severeHour = { time: t, label: wmo.label };

      if (aqTimes) {
        const aqIdx = aqTimes.indexOf(t);
        if (aqIdx >= 0 && airQuality.hourly.us_aqi?.[aqIdx] !== null && airQuality.hourly.us_aqi?.[aqIdx] !== undefined) {
          const val = Number(airQuality.hourly.us_aqi[aqIdx]);
          maxAqi = maxAqi === null ? val : Math.max(maxAqi, val);
        }
      }
    }

    return { maxRainProb, maxPrecip, maxWind, maxUv, maxAqi, severeHour };
  }

  function identifyPrimaryPollutant(aqCur) {
    if (!aqCur) return null;
    const ratios = [
      { name: 'PM2.5', val: aqCur.pm2_5, guide: 15, unit: 'µg/m³' },
      { name: 'PM10', val: aqCur.pm10, guide: 45, unit: 'µg/m³' },
      { name: 'Ozone (O₃)', val: aqCur.ozone, guide: 100, unit: 'µg/m³' },
      { name: 'NO₂', val: aqCur.nitrogen_dioxide, guide: 25, unit: 'µg/m³' },
      { name: 'SO₂', val: aqCur.sulphur_dioxide, guide: 40, unit: 'µg/m³' }
    ]
      .filter((p) => p.val !== null && p.val !== undefined && !Number.isNaN(Number(p.val)))
      .map((p) => ({ ...p, val: Number(p.val), ratio: Number(p.val) / p.guide }))
      .sort((a, b) => b.ratio - a.ratio);

    return ratios.length ? ratios[0] : null;
  }

  CG.healthEngine = {
    evaluate(weather, airQuality, activityLevel = 'moderate', location = null) {
      if (!weather || !weather.current) return null;

      const cur = weather.current;
      const daily = weather.daily || {};
      const tempC = Number(cur.temperature_2m);
      const feelsC = Number(cur.apparent_temperature);
      const humidity = Number(cur.relative_humidity_2m);
      const dewPointC = cur.dew_point_2m !== null && cur.dew_point_2m !== undefined ? Number(cur.dew_point_2m) : null;
      const windKmh = Number(cur.wind_speed_10m);
      const gustKmh = cur.wind_gusts_10m !== null && cur.wind_gusts_10m !== undefined ? Number(cur.wind_gusts_10m) : null;
      const windDir = cur.wind_direction_10m !== null && cur.wind_direction_10m !== undefined ? Number(cur.wind_direction_10m) : null;
      const precipMm = Number(cur.precipitation || 0);
      const pressureHpa = cur.pressure_msl !== null && cur.pressure_msl !== undefined ? Number(cur.pressure_msl) : null;
      const visibilityM = CG.api.resolveCurrentVisibility(weather);
      const elevationM = CG.utils.getElevation(location, weather);
      const wmo = CG.getWmoInfo(cur.weather_code, cur.is_day);

      const currentUv = CG.api.resolveCurrentUv(weather, airQuality);
      const peakUvToday =
        Array.isArray(daily.uv_index_max) && daily.uv_index_max[0] !== null && daily.uv_index_max[0] !== undefined
          ? Number(daily.uv_index_max[0])
          : currentUv;

      const aqCur = airQuality && airQuality.current ? airQuality.current : {};
      const usAqi = aqCur.us_aqi !== null && aqCur.us_aqi !== undefined ? Number(aqCur.us_aqi) : null;
      const euAqi = aqCur.european_aqi !== null && aqCur.european_aqi !== undefined ? Number(aqCur.european_aqi) : null;
      const pm25 = aqCur.pm2_5 !== null && aqCur.pm2_5 !== undefined ? Number(aqCur.pm2_5) : null;
      const pm10 = aqCur.pm10 !== null && aqCur.pm10 !== undefined ? Number(aqCur.pm10) : null;
      const ozone = aqCur.ozone !== null && aqCur.ozone !== undefined ? Number(aqCur.ozone) : null;
      const no2 = aqCur.nitrogen_dioxide !== null && aqCur.nitrogen_dioxide !== undefined ? Number(aqCur.nitrogen_dioxide) : null;
      const primaryPollutant = identifyPrimaryPollutant(aqCur);

      const bestWindow = findBestOutdoorWindow(weather, airQuality);
      const upcoming12h = summarizeUpcoming12h(weather, airQuality);

      const activityLabels = {
        light: 'Light outdoor walk / commute',
        moderate: 'Moderate sightseeing / day hike',
        strenuous: 'Strenuous exercise / trekking / manual labor'
      };
      const activityFactor = activityLevel === 'strenuous' ? 3 : activityLevel === 'moderate' ? 1.5 : 0;
      const effectiveHeatC = feelsC + activityFactor;
      const isMuggy = dewPointC !== null ? dewPointC >= 20 : (tempC >= 28 && humidity >= 65);
      const isVeryDry = dewPointC !== null ? dewPointC <= 0 : humidity <= 30;
      const isHighAltitude = elevationM !== null && elevationM >= 2500;
      const isElevated = elevationM !== null && elevationM >= 1400;

      const recommendations = [];

      // 1. Hydration & Electrolytes (no fixed medical water volumes)
      const dewText = dewPointC !== null ? `, dew point ${CG.utils.formatTemp(dewPointC)}` : '';
      const altHydrationNote = isHighAltitude
        ? ` At ${Math.round(elevationM)} m elevation, faster breathing in thin dry air increases respiratory moisture loss even when you don’t feel sweaty.`
        : '';

      if (effectiveHeatC >= 34 || (tempC >= 30 && isMuggy)) {
        recommendations.push({
          id: 'hydration',
          category: 'Hydration & Electrolytes',
          severity: 'High Risk',
          title: 'Drink water often & rest in shade',
          shortSummary: `Hot${isMuggy ? ' & muggy' : ''} (${CG.utils.formatTemp(feelsC)} feels-like${dewText}). Sip fluids regularly before thirst hits.`,
          advice:
            'Drink water regularly before feeling thirsty, take shaded rest pauses every 20–30 minutes during outdoor activity, and consider electrolyte-containing fluids if sweating heavily.',
          why: `Feels-like temperature is ${CG.utils.formatTemp(feelsC)} (air ${CG.utils.formatTemp(tempC)}${dewText}) with ${humidity}% relative humidity under "${activityLabels[activityLevel]}", slowing sweat evaporation and increasing fluid loss.`,
          extraTip:
            'Fluid needs vary from person to person based on body size, sweat rate, altitude, and health—never rely on a single fixed volume.'
        });
      } else if (effectiveHeatC >= 25 || isVeryDry || isHighAltitude || activityLevel === 'strenuous') {
        recommendations.push({
          id: 'hydration',
          category: 'Hydration & Electrolytes',
          severity: 'Caution',
          title: 'Carry water & sip steadily',
          shortSummary: `Feels like ${CG.utils.formatTemp(feelsC)}${isVeryDry ? ' with dry air' : ''} (${humidity}% RH)—keep water handy.`,
          advice:
            `Carry water with you and sip consistently at regular intervals.${altHydrationNote} Dry air or brisk activity can mask sweat loss.`,
          why: `Air temperature is ${CG.utils.formatTemp(tempC)} (feels like ${CG.utils.formatTemp(feelsC)}${dewText}), humidity is ${humidity}%${elevationM !== null ? `, elevation ${Math.round(elevationM)} m` : ''}, and activity is "${activityLabels[activityLevel]}".`,
          extraTip:
            'In cool, dry, or high-altitude air, you lose moisture through breathing even when you do not feel sweaty. Individual hydration needs vary.'
        });
      } else {
        recommendations.push({
          id: 'hydration',
          category: 'Hydration & Electrolytes',
          severity: 'Normal',
          title: 'Normal hydration routine',
          shortSummary: `Mild ${CG.utils.formatTemp(tempC)} weather (${humidity}% RH)—drink whenever you feel thirsty.`,
          advice:
            'Keep water accessible and drink according to thirst and activity duration. Warm drinks can also support comfort in cool weather.',
          why: `Current temperature (${CG.utils.formatTemp(tempC)}), feels-like (${CG.utils.formatTemp(feelsC)}${dewText}), and ${humidity}% humidity indicate low thermal fluid loss.`,
          extraTip:
            'Everyone’s hydration requirement differs by body weight, exertion, and medical needs.'
        });
      }

      // 2. Thermal Comfort & Exertion
      if (effectiveHeatC >= 37) {
        recommendations.push({
          id: 'thermal',
          category: 'Heat & Exertion',
          severity: 'High Risk',
          title: 'Avoid heavy outdoor exertion',
          shortSummary: `Feels like ${CG.utils.formatTemp(feelsC)}. Stay in shade and move workouts to cooler hours.`,
          advice:
            'Reschedule intense exertion to early morning or evening, stay in shaded or ventilated spaces, wear loose light-colored clothing, and watch for dizziness or nausea.',
          why: `Apparent temperature (${CG.utils.formatTemp(feelsC)}${dewText}) combined with "${activityLabels[activityLevel]}" creates significant heat-stress strain.`,
          extraTip: 'Early symptoms of heat exhaustion include headache, heavy sweating, weakness, and nausea.'
        });
      } else if (effectiveHeatC >= 28) {
        recommendations.push({
          id: 'thermal',
          category: 'Heat & Exertion',
          severity: 'Caution',
          title: 'Pace yourself & take shade breaks',
          shortSummary: `Warm ${CG.utils.formatTemp(feelsC)} conditions—slow down during midday heat.`,
          advice:
            'Slow your pace during midday hours, rest in shaded areas periodically, and wear breathable layers.',
          why: `Apparent temperature is ${CG.utils.formatTemp(feelsC)} with ${humidity}% humidity${dewText} during ${activityLevel} activity.`,
          extraTip: 'Light-colored, loose cotton or moisture-wicking fabrics help your body cool down naturally.'
        });
      } else if (feelsC <= 2) {
        recommendations.push({
          id: 'thermal',
          category: 'Cold & Exposure',
          severity: feelsC <= -8 ? 'High Risk' : 'Caution',
          title: feelsC <= -8 ? 'Severe cold protection needed' : 'Wear warm windproof layers',
          shortSummary: `Feels like ${CG.utils.formatTemp(feelsC)}—dress warmly and protect hands & ears.`,
          advice:
            `Use thermal base layers, wind-resistant outer shells, gloves, and head protection.${isHighAltitude ? ` At ${Math.round(elevationM)} m, pace ascents gradually and watch for altitude headache or dizziness.` : ''}`,
          why: `Apparent temperature drops to ${CG.utils.formatTemp(feelsC)} (air ${CG.utils.formatTemp(tempC)}, wind ${CG.utils.formatWind(windKmh)}), accelerating wind-chill heat loss.`,
          extraTip: 'Layering lets you remove a layer if you warm up while walking uphill so sweat does not chill you later.'
        });
      } else {
        recommendations.push({
          id: 'thermal',
          category: 'Thermal Comfort',
          severity: 'Normal',
          title: 'Comfortable outdoor temperature',
          shortSummary: `Pleasant ${CG.utils.formatTemp(feelsC)} feels-like—great for walking or travel.`,
          advice:
            `Standard breathable attire suits current conditions.${isHighAltitude ? ` At ${Math.round(elevationM)} m, carry a windproof warm layer for sudden shade or post-sunset chills.` : ' Bring a light extra layer if heading into shaded valleys or higher altitudes.'}`,
          why: `Air temperature ${CG.utils.formatTemp(tempC)} and feels-like ${CG.utils.formatTemp(feelsC)} sit comfortably within the mild range.`,
          extraTip: 'Temperatures drop quickly after sunset and at higher elevations.'
        });
      }

      // 3. UV & Sun Protection (altitude-aware: ~10% stronger UV per 1,000 m above sea level)
      const refUv = currentUv !== null ? currentUv : peakUvToday;
      const effectiveUv = Math.max(currentUv || 0, (peakUvToday || 0) * 0.75);
      const altitudeUvNote = isElevated
        ? ` At ${Math.round(elevationM)} m elevation, UV radiation is roughly ${Math.round((elevationM / 1000) * 10)}% stronger than at sea level.`
        : '';

      if (refUv === null) {
        recommendations.push({
          id: 'uv',
          category: 'UV & Sun Protection',
          severity: 'Normal',
          title: 'UV reading unavailable',
          shortSummary: 'Wear sunglasses and sunscreen if outdoors under bright midday sun.',
          advice: 'Check sky brightness locally and wear sunglasses/sunscreen during midday sun.',
          why: 'Live UV telemetry did not return a numeric reading for this interval.',
          extraTip: 'UV rays remain strong at high altitudes even when the air feels cool.'
        });
      } else if (effectiveUv >= 8 || (currentUv !== null && currentUv >= 8)) {
        recommendations.push({
          id: 'uv',
          category: 'UV & Sun Protection',
          severity: 'High Risk',
          title: 'Strong sun protection needed',
          shortSummary: `Very high UV (now ${currentUv !== null ? currentUv.toFixed(1) : '--'}, peak ${peakUvToday !== null ? peakUvToday.toFixed(1) : '--'}). Use SPF 30+, hat & sunglasses.`,
          advice:
            `Apply broad-spectrum SPF 30+ sunscreen every 2 hours, wear UV-blocking sunglasses and a wide-brimmed hat, and seek shade between 10:00 and 16:00.${altitudeUvNote}`,
          why: `Current UV index is ${currentUv !== null ? currentUv.toFixed(1) : '--'} and today's peak UV reaches ${peakUvToday !== null ? peakUvToday.toFixed(1) : '--'} (Very High / Extreme range).`,
          extraTip: 'UV intensity increases roughly 10–12% for every 1,000 meters of elevation gain.'
        });
      } else if (effectiveUv >= 3 || (currentUv !== null && currentUv >= 3)) {
        recommendations.push({
          id: 'uv',
          category: 'UV & Sun Protection',
          severity: 'Caution',
          title: 'Wear sunscreen & sunglasses',
          shortSummary: `Moderate sun strength (now ${currentUv !== null ? currentUv.toFixed(1) : '--'}, peak ${peakUvToday !== null ? peakUvToday.toFixed(1) : '--'}). Protect skin & eyes.`,
          advice:
            `Wear SPF 30+ sunscreen on exposed skin and sunglasses during midday hours.${altitudeUvNote}`,
          why: `Current UV index is ${currentUv !== null ? currentUv.toFixed(1) : '--'} (today's forecast peak: ${peakUvToday !== null ? peakUvToday.toFixed(1) : '--'}), indicating Moderate-to-High solar exposure.`,
          extraTip: 'Midday hours (10:00–15:00) carry the strongest UV even on partly cloudy days.'
        });
      } else {
        recommendations.push({
          id: 'uv',
          category: 'UV & Sun Protection',
          severity: 'Normal',
          title: 'Low UV exposure right now',
          shortSummary: `Gentle sun (UV ${currentUv !== null ? currentUv.toFixed(1) : '0.0'}, peak ${peakUvToday !== null ? peakUvToday.toFixed(1) : '--'}). Minimal sunburn risk.`,
          advice:
            'Minimal sun protection needed right now; keep sunglasses handy if today’s midday peak rises.',
          why: `Current UV index is ${currentUv !== null ? currentUv.toFixed(1) : '0.0'} (today's max forecast: ${peakUvToday !== null ? peakUvToday.toFixed(1) : '--'}).`,
          extraTip: 'UV naturally peaks around solar noon and drops to zero after sunset.'
        });
      }

      // 4. Air Quality & Breathing (Multi-pollutant + upcoming 12h AQI)
      if (usAqi !== null) {
        const aqiCls = CG.classifyAqi(usAqi);
        const pollutantSnippet = [
          pm25 !== null ? `PM2.5 ${pm25.toFixed(1)} µg/m³` : null,
          pm10 !== null ? `PM10 ${pm10.toFixed(1)} µg/m³` : null,
          ozone !== null ? `O₃ ${ozone.toFixed(1)} µg/m³` : null,
          no2 !== null ? `NO₂ ${no2.toFixed(1)} µg/m³` : null
        ].filter(Boolean).join(', ');
        const primaryNote = primaryPollutant
          ? ` Primary driver: ${primaryPollutant.name} (${primaryPollutant.val.toFixed(1)} ${primaryPollutant.unit} vs WHO ${primaryPollutant.guide} ${primaryPollutant.unit} guide).`
          : '';

        if (usAqi >= 151) {
          recommendations.push({
            id: 'air',
            category: 'Air Quality & Breathing',
            severity: 'High Risk',
            title: 'Wear a mask & exercise indoors',
            shortSummary: `Air is ${aqiCls.label} (US AQI ${Math.round(usAqi)}${euAqi !== null ? `, EU ${Math.round(euAqi)}` : ''}). Avoid hard outdoor workouts.`,
            advice:
              `Move workouts indoors, wear a well-fitted N95/KN95 mask outdoors, and keep windows closed when particulate levels peak.${bestWindow && bestWindow.aqi !== null && bestWindow.aqi < usAqi ? ` Cleanest upcoming hour: ~${bestWindow.hourLabel} (AQI ~${Math.round(bestWindow.aqi)}).` : ''}`,
            why: `Live US AQI is ${Math.round(usAqi)} (${aqiCls.label}; ${pollutantSnippet}), posing respiratory irritation risks especially during "${activityLabels[activityLevel]}".${primaryNote}`,
            extraTip: 'Cloth or loose surgical masks let fine PM2.5 dust pass through; a snug N95/KN95 filters fine particles effectively.'
          });
        } else if (usAqi >= 101 || (usAqi >= 51 && activityLevel === 'strenuous') || (upcoming12h?.maxAqi !== null && upcoming12h?.maxAqi >= 151)) {
          recommendations.push({
            id: 'air',
            category: 'Air Quality & Breathing',
            severity: 'Caution',
            title: 'Take it easy if sensitive to dust',
            shortSummary: `Moderate/elevated air (AQI ${Math.round(usAqi)}${upcoming12h?.maxAqi && upcoming12h.maxAqi > usAqi ? `, peaking ~${Math.round(upcoming12h.maxAqi)} in 12h` : ''}).`,
            advice:
              `Consider lower-intensity routes away from heavy traffic or dust, and monitor breathing if you have asthma or cardiovascular sensitivity.${bestWindow ? ` Best upcoming outdoor hour: ~${bestWindow.hourLabel}.` : ''}`,
            why: `US AQI is ${Math.round(usAqi)} (${aqiCls.label}; ${pollutantSnippet}), and "${activityLabels[activityLevel]}" increases inhaled air volume.${primaryNote}`,
            extraTip: 'Air pollution often dips in the afternoon when valley winds mix the air, and rises early morning/evening.'
          });
        } else {
          recommendations.push({
            id: 'air',
            category: 'Air Quality & Breathing',
            severity: 'Normal',
            title: 'Clean, breathable air',
            shortSummary: `Air quality is ${aqiCls.label} (US AQI ${Math.round(usAqi)}${pm25 !== null ? `, PM2.5 ${pm25.toFixed(1)} µg/m³` : ''}). Safe for outdoor workouts.`,
            advice: 'Air quality supports normal outdoor activities and indoor ventilation.',
            why: `Live US AQI is ${Math.round(usAqi)}${pollutantSnippet ? ` (${pollutantSnippet})` : ''}.${primaryNote}`,
            extraTip: 'Under 50 US AQI is considered clean air with minimal health impact.'
          });
        }
      }

      // 5. Outdoor Conditions & Terrain (including next-12h storm & visibility awareness)
      const lowVis = visibilityM !== null && visibilityM < 1000;
      const windLabel = `${CG.utils.formatWind(windKmh)}${windDir !== null ? ` ${CG.utils.formatWindDirection(windDir)}` : ''}`;
      if (wmo.severe || windKmh >= 45 || (gustKmh !== null && gustKmh >= 60) || precipMm >= 8) {
        recommendations.push({
          id: 'outdoor',
          category: 'Outdoor Conditions & Terrain',
          severity: 'High Risk',
          title: `Watch out for ${wmo.label.toLowerCase()}`,
          shortSummary: `Rough weather outside (${CG.utils.formatWind(windKmh)} wind${gustKmh ? `, gusts ${CG.utils.formatWind(gustKmh)}` : ''}). Delay exposed trips.`,
          advice:
            'Postpone exposed ridge walks, cycling, or water activities until severe weather clears. Watch for slippery surfaces and reduced visibility.',
          why: `Active condition "${wmo.label}" (WMO ${cur.weather_code}), precipitation ${CG.utils.formatPrecip(precipMm)}, and wind ${windLabel} create hazardous outdoor conditions.`,
          extraTip: 'In hilly or mountainous terrain, heavy rain increases landslide and slick-trail risk—check local road status before traveling.'
        });
      } else if (
        precipMm > 0 ||
        windKmh >= 28 ||
        cur.weather_code === 45 ||
        cur.weather_code === 48 ||
        lowVis ||
        Boolean(upcoming12h?.severeHour) ||
        (upcoming12h && upcoming12h.maxRainProb >= 65)
      ) {
        const upcomingNote = upcoming12h?.severeHour
          ? ` Forecast indicates ${upcoming12h.severeHour.label.toLowerCase()} around ${CG.utils.formatTime(upcoming12h.severeHour.time)}.`
          : upcoming12h && upcoming12h.maxRainProb >= 65
            ? ` Rain probability rises to ${Math.round(upcoming12h.maxRainProb)}% within 12 hours.`
            : '';
        recommendations.push({
          id: 'outdoor',
          category: 'Outdoor Conditions & Terrain',
          severity: 'Caution',
          title: upcoming12h?.severeHour ? 'Pack gear & watch upcoming storm' : 'Pack rain or wind gear',
          shortSummary: `${wmo.label} now${upcoming12h?.maxRainProb >= 65 ? ` (${Math.round(upcoming12h.maxRainProb)}% rain chance in 12h)` : ''}—bring waterproof layers.`,
          advice:
            `Carry a waterproof shell, choose grippy footwear, and allow extra travel time.${upcomingNote}${lowVis ? ` Visibility is ${CG.utils.formatVisibility(visibilityM)}.` : ''}`,
          why: `Current observation shows "${wmo.label}", precipitation ${CG.utils.formatPrecip(precipMm)}, wind ${windLabel}${visibilityM !== null ? `, visibility ${CG.utils.formatVisibility(visibilityM)}` : ''}.${upcomingNote}`,
          extraTip: 'Morning fog usually clears by mid-morning as sunlight warms valley air.'
        });
      } else {
        recommendations.push({
          id: 'outdoor',
          category: 'Outdoor Conditions & Terrain',
          severity: 'Normal',
          title: 'Smooth outdoor conditions',
          shortSummary: `${wmo.label} and calm winds (${CG.utils.formatWind(windKmh)})—great for getting outside.`,
          advice: `Current sky and wind conditions pose minimal weather disruption.${bestWindow ? ` Best upcoming 12h outdoor window: ~${bestWindow.hourLabel} (${bestWindow.wmo.label}, ${CG.utils.formatTemp(bestWindow.temp)}).` : ''}`,
          why: `Observed condition is "${wmo.label}" with ${CG.utils.formatPrecip(precipMm)} precipitation and ${windLabel} wind${pressureHpa !== null ? `, pressure ${CG.utils.formatPressure(pressureHpa)}` : ''}.`,
          extraTip: 'Always check the 7-day outlook before heading into mountain trails.'
        });
      }

      const hasHigh = recommendations.some((r) => r.severity === 'High Risk');
      const hasCaution = recommendations.some((r) => r.severity === 'Caution');
      const overallSeverity = hasHigh ? 'High Risk' : hasCaution ? 'Caution' : 'Normal';

      return {
        overallSeverity,
        activityLevel,
        activityLabel: activityLabels[activityLevel],
        recommendations,
        bestWindow,
        upcoming12h,
        primaryPollutant,
        metrics: {
          tempC,
          feelsC,
          dewPointC,
          humidity,
          windKmh,
          gustKmh,
          windDir,
          pressureHpa,
          visibilityM,
          elevationM,
          currentUv,
          peakUvToday,
          usAqi,
          euAqi,
          pm25,
          pm10,
          ozone,
          no2
        },
        hydrationDisclaimer:
          'Hydration needs vary substantially from person to person based on body size, sweat rate, clothing, altitude, health status, and physical intensity. ClimateGuard provides contextual environmental cues rather than a fixed medical water prescription—listen to your body and consult a healthcare professional for personalized medical fluid guidance.'
      };
    }
  };
})(window);
