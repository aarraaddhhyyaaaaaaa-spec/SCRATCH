/**
 * Smart Health & Hydration Assistant Engine
 * Produces concise front-card summaries plus rich expandable advice & live-data reasons.
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  CG.healthEngine = {
    evaluate(weather, airQuality, activityLevel = 'moderate') {
      if (!weather || !weather.current) return null;

      const cur = weather.current;
      const daily = weather.daily || {};
      const tempC = Number(cur.temperature_2m);
      const feelsC = Number(cur.apparent_temperature);
      const humidity = Number(cur.relative_humidity_2m);
      const windKmh = Number(cur.wind_speed_10m);
      const precipMm = Number(cur.precipitation || 0);
      const wmo = CG.getWmoInfo(cur.weather_code, cur.is_day);

      const currentUv = CG.api.resolveCurrentUv(weather, airQuality);
      const peakUvToday =
        Array.isArray(daily.uv_index_max) && daily.uv_index_max[0] !== null && daily.uv_index_max[0] !== undefined
          ? Number(daily.uv_index_max[0])
          : currentUv;

      const usAqi =
        airQuality && airQuality.current && airQuality.current.us_aqi !== null
          ? Number(airQuality.current.us_aqi)
          : null;
      const pm25 =
        airQuality && airQuality.current && airQuality.current.pm2_5 !== null
          ? Number(airQuality.current.pm2_5)
          : null;

      const activityLabels = {
        light: 'Light outdoor walk / commute',
        moderate: 'Moderate sightseeing / day hike',
        strenuous: 'Strenuous exercise / trekking / manual labor'
      };
      const activityFactor = activityLevel === 'strenuous' ? 3 : activityLevel === 'moderate' ? 1.5 : 0;
      const effectiveHeatC = feelsC + activityFactor;

      const recommendations = [];

      // 1. Hydration & Electrolytes (no fixed medical water volumes)
      if (effectiveHeatC >= 34 || (tempC >= 30 && humidity >= 65)) {
        recommendations.push({
          id: 'hydration',
          category: 'Hydration & Electrolytes',
          severity: 'High Risk',
          title: 'Drink water often & rest in shade',
          shortSummary: `Hot & humid (${CG.utils.formatTemp(feelsC)} feels-like). Sip fluids regularly before thirst hits.`,
          advice:
            'Drink water regularly before feeling thirsty, take shaded rest pauses every 20–30 minutes during outdoor activity, and consider electrolyte-containing fluids if sweating heavily.',
          why: `Feels-like temperature is ${CG.utils.formatTemp(feelsC)} (air ${CG.utils.formatTemp(tempC)}) with ${humidity}% relative humidity under "${activityLabels[activityLevel]}", increasing sweat-based fluid loss.`,
          extraTip:
            'Fluid needs vary from person to person based on body size, sweat rate, altitude, and health—never rely on a single fixed volume.'
        });
      } else if (effectiveHeatC >= 25 || humidity <= 30 || activityLevel === 'strenuous') {
        recommendations.push({
          id: 'hydration',
          category: 'Hydration & Electrolytes',
          severity: 'Caution',
          title: 'Carry water & sip steadily',
          shortSummary: `Feels like ${CG.utils.formatTemp(feelsC)} with ${humidity}% humidity—keep a water bottle handy.`,
          advice:
            'Carry water with you and sip consistently at regular intervals. Dry air or brisk activity can mask sweat loss, especially at higher elevations.',
          why: `Air temperature is ${CG.utils.formatTemp(tempC)} (feels like ${CG.utils.formatTemp(feelsC)}), humidity is ${humidity}%, and selected activity is "${activityLabels[activityLevel]}".`,
          extraTip:
            'In cool or high-altitude Himalayan air, you lose moisture through breathing even when you do not feel sweaty. Individual hydration needs vary.'
        });
      } else {
        recommendations.push({
          id: 'hydration',
          category: 'Hydration & Electrolytes',
          severity: 'Normal',
          title: 'Normal hydration routine',
          shortSummary: `Mild ${CG.utils.formatTemp(tempC)} weather—drink whenever you feel thirsty.`,
          advice:
            'Keep water accessible and drink according to thirst and activity duration. Warm drinks can also support comfort in cool weather.',
          why: `Current temperature (${CG.utils.formatTemp(tempC)}), feels-like (${CG.utils.formatTemp(feelsC)}), and ${humidity}% humidity indicate low thermal fluid loss.`,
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
          why: `Apparent temperature (${CG.utils.formatTemp(feelsC)}) combined with "${activityLabels[activityLevel]}" creates significant heat-stress strain.`,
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
          why: `Apparent temperature is ${CG.utils.formatTemp(feelsC)} with ${humidity}% humidity during ${activityLevel} activity.`,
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
            'Use thermal base layers, wind-resistant outer shells, gloves, and head protection. Keep extremities dry if snow or drizzle is present.',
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
            'Standard breathable attire suits current conditions. Bring a light extra layer if heading into shaded valleys or higher altitudes.',
          why: `Air temperature ${CG.utils.formatTemp(tempC)} and feels-like ${CG.utils.formatTemp(feelsC)} sit comfortably within the mild range.`,
          extraTip: 'Temperatures drop quickly after sunset and at higher elevations across Nepal.'
        });
      }

      // 3. UV & Sun Protection
      const refUv = currentUv !== null ? currentUv : peakUvToday;
      const effectiveUv = Math.max(currentUv || 0, (peakUvToday || 0) * 0.75);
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
          shortSummary: `Very high UV (peak ${peakUvToday !== null ? peakUvToday.toFixed(1) : '--'}). Use SPF 30+, hat & sunglasses.`,
          advice:
            'Apply broad-spectrum SPF 30+ sunscreen every 2 hours, wear UV-blocking sunglasses and a wide-brimmed hat, and seek shade between 10:00 and 16:00.',
          why: `Current UV index is ${currentUv !== null ? currentUv.toFixed(1) : '--'} and today's peak UV reaches ${peakUvToday !== null ? peakUvToday.toFixed(1) : '--'} (Very High / Extreme range).`,
          extraTip: 'UV intensity increases roughly 10–12% for every 1,000 meters of elevation gain.'
        });
      } else if (effectiveUv >= 3 || (currentUv !== null && currentUv >= 3)) {
        recommendations.push({
          id: 'uv',
          category: 'UV & Sun Protection',
          severity: 'Caution',
          title: 'Wear sunscreen & sunglasses',
          shortSummary: `Moderate sun strength (peak UV ${peakUvToday !== null ? peakUvToday.toFixed(1) : '--'}). Protect skin & eyes.`,
          advice:
            'Wear SPF 30+ sunscreen on exposed skin and sunglasses during midday hours, especially at elevated locations where UV intensity rises.',
          why: `Current UV index is ${currentUv !== null ? currentUv.toFixed(1) : '--'} (today's forecast peak: ${peakUvToday !== null ? peakUvToday.toFixed(1) : '--'}), indicating Moderate-to-High solar exposure.`,
          extraTip: 'Midday hours (10:00–15:00) carry the strongest UV even on partly cloudy days.'
        });
      } else {
        recommendations.push({
          id: 'uv',
          category: 'UV & Sun Protection',
          severity: 'Normal',
          title: 'Low UV exposure right now',
          shortSummary: `Gentle sun (UV ${currentUv !== null ? currentUv.toFixed(1) : '0.0'}). Minimal sunburn risk.`,
          advice:
            'Minimal sun protection needed right now; keep sunglasses handy if today’s midday peak rises.',
          why: `Current UV index is ${currentUv !== null ? currentUv.toFixed(1) : '0.0'} (today's max forecast: ${peakUvToday !== null ? peakUvToday.toFixed(1) : '--'}).`,
          extraTip: 'UV naturally peaks around solar noon and drops to zero after sunset.'
        });
      }

      // 4. Air Quality & Breathing
      if (usAqi !== null) {
        const aqiCls = CG.classifyAqi(usAqi);
        if (usAqi >= 151) {
          recommendations.push({
            id: 'air',
            category: 'Air Quality & Breathing',
            severity: 'High Risk',
            title: 'Wear a mask & exercise indoors',
            shortSummary: `Air is ${aqiCls.label} (AQI ${Math.round(usAqi)}). Avoid hard outdoor workouts.`,
            advice:
              'Move workouts indoors, wear a well-fitted N95/KN95 mask outdoors, and keep windows closed when particulate levels peak.',
            why: `Live US AQI is ${Math.round(usAqi)} (${aqiCls.label})${pm25 !== null ? ` with PM2.5 at ${pm25.toFixed(1)} µg/m³` : ''}, posing respiratory irritation risks especially during "${activityLabels[activityLevel]}".`,
            extraTip: 'Cloth or loose surgical masks let fine PM2.5 dust pass through; a snug N95/KN95 filters fine particles effectively.'
          });
        } else if (usAqi >= 101 || (usAqi >= 51 && activityLevel === 'strenuous')) {
          recommendations.push({
            id: 'air',
            category: 'Air Quality & Breathing',
            severity: 'Caution',
            title: 'Take it easy if sensitive to dust',
            shortSummary: `Moderate/elevated air (AQI ${Math.round(usAqi)}). Choose quieter, less dusty routes.`,
            advice:
              'Consider lower-intensity routes away from heavy traffic or dust, and monitor breathing if you have asthma or cardiovascular sensitivity.',
            why: `US AQI is ${Math.round(usAqi)} (${aqiCls.label})${pm25 !== null ? `, PM2.5 is ${pm25.toFixed(1)} µg/m³` : ''}, and "${activityLabels[activityLevel]}" increases inhaled air volume.`,
            extraTip: 'Air pollution often dips in the afternoon when valley winds mix the air, and rises early morning/evening.'
          });
        } else {
          recommendations.push({
            id: 'air',
            category: 'Air Quality & Breathing',
            severity: 'Normal',
            title: 'Clean, breathable air',
            shortSummary: `Air quality is ${aqiCls.label} (AQI ${Math.round(usAqi)}). Safe for outdoor workouts.`,
            advice: 'Air quality supports normal outdoor activities and indoor ventilation.',
            why: `Live US AQI is ${Math.round(usAqi)}${pm25 !== null ? ` with PM2.5 at ${pm25.toFixed(1)} µg/m³` : ''}.`,
            extraTip: 'Under 50 US AQI is considered clean air with minimal health impact.'
          });
        }
      }

      // 5. Outdoor Conditions & Terrain
      if (wmo.severe || windKmh >= 45 || precipMm >= 8) {
        recommendations.push({
          id: 'outdoor',
          category: 'Outdoor Conditions & Terrain',
          severity: 'High Risk',
          title: `Watch out for ${wmo.label.toLowerCase()}`,
          shortSummary: `Rough weather outside (${CG.utils.formatWind(windKmh)} wind). Delay exposed outdoor trips.`,
          advice:
            'Postpone exposed ridge walks, cycling, or water activities until severe weather clears. Watch for slippery surfaces and reduced visibility.',
          why: `Active condition "${wmo.label}" (WMO ${cur.weather_code}), precipitation ${CG.utils.formatPrecip(precipMm)}, and wind ${CG.utils.formatWind(windKmh)} create hazardous outdoor conditions.`,
          extraTip: 'In hilly regions of Nepal, heavy rain increases landslide and slick-trail risk—check local road status before traveling.'
        });
      } else if (precipMm > 0 || windKmh >= 28 || cur.weather_code === 45 || cur.weather_code === 48) {
        recommendations.push({
          id: 'outdoor',
          category: 'Outdoor Conditions & Terrain',
          severity: 'Caution',
          title: 'Pack rain or wind gear',
          shortSummary: `${wmo.label} outside—bring a light waterproof shell and sturdy shoes.`,
          advice:
            'Carry a waterproof shell, choose grippy footwear, and allow extra travel time if fog or slick surfaces are present.',
          why: `Current observation shows "${wmo.label}", precipitation ${CG.utils.formatPrecip(precipMm)}, and wind speed ${CG.utils.formatWind(windKmh)}.`,
          extraTip: 'Morning fog usually clears by mid-morning as sunlight warms valley air.'
        });
      } else {
        recommendations.push({
          id: 'outdoor',
          category: 'Outdoor Conditions & Terrain',
          severity: 'Normal',
          title: 'Smooth outdoor conditions',
          shortSummary: `${wmo.label} and calm winds (${CG.utils.formatWind(windKmh)})—great for getting outside.`,
          advice: 'Current sky and wind conditions pose minimal weather disruption for planned outdoor activities.',
          why: `Observed condition is "${wmo.label}" with ${CG.utils.formatPrecip(precipMm)} precipitation and ${CG.utils.formatWind(windKmh)} wind.`,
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
        hydrationDisclaimer:
          'Hydration needs vary substantially from person to person based on body size, sweat rate, clothing, altitude, health status, and physical intensity. ClimateGuard provides contextual environmental cues rather than a fixed medical water prescription—listen to your body and consult a healthcare professional for personalized medical fluid guidance.'
      };
    }
  };
})(window);
