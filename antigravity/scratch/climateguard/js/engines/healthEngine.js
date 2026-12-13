/**
 * Smart Health & Hydration Assistant Engine
 * Generates contextual, severity-tagged health & hydration guidance directly from
 * live meteorological and air-quality observations, with transparent explanations.
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  CG.healthEngine = {
    /**
     * @param {Object} weather - Open-Meteo forecast payload
     * @param {Object} airQuality - Open-Meteo air-quality payload
     * @param {string} activityLevel - 'light' | 'moderate' | 'strenuous'
     */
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
      const peakUvToday = Array.isArray(daily.uv_index_max) && daily.uv_index_max[0] !== null
        ? Number(daily.uv_index_max[0])
        : currentUv;

      const usAqi = airQuality && airQuality.current && airQuality.current.us_aqi !== null
        ? Number(airQuality.current.us_aqi)
        : null;
      const pm25 = airQuality && airQuality.current && airQuality.current.pm2_5 !== null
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

      // 1. Hydration & Fluid Balance (NEVER fixed medical water volumes)
      if (effectiveHeatC >= 34 || (tempC >= 30 && humidity >= 65)) {
        recommendations.push({
          category: 'Hydration & Electrolytes',
          severity: 'High Risk',
          title: 'Prioritize frequent hydration breaks and electrolyte replenishment',
          advice:
            'Drink water regularly before feeling thirsty, take shaded rest pauses every 20–30 minutes during outdoor activity, and consider electrolyte-containing fluids if sweating heavily.',
          why: `Feels-like temperature is ${CG.utils.formatTemp(feelsC)} (air ${CG.utils.formatTemp(tempC)}) with ${humidity}% relative humidity under "${activityLabels[activityLevel]}", increasing sweat-based fluid loss and reducing evaporative cooling.`
        });
      } else if (effectiveHeatC >= 25 || humidity <= 30 || activityLevel === 'strenuous') {
        recommendations.push({
          category: 'Hydration & Electrolytes',
          severity: 'Caution',
          title: 'Maintain steady hydration throughout outdoor time',
          advice:
            'Carry water with you and sip consistently at regular intervals. Dry air or brisk activity can mask sweat loss, especially at higher elevations.',
          why: `Triggered by air temperature ${CG.utils.formatTemp(tempC)} (feels like ${CG.utils.formatTemp(feelsC)}), ${humidity}% humidity, and your selected "${activityLabels[activityLevel]}" intensity.`
        });
      } else {
        recommendations.push({
          category: 'Hydration & Electrolytes',
          severity: 'Normal',
          title: 'Standard everyday hydration habits apply',
          advice:
            'Keep water accessible and drink according to thirst and activity duration. Warm drinks can also support comfort in cool weather.',
          why: `Current temperature (${CG.utils.formatTemp(tempC)}), feels-like (${CG.utils.formatTemp(feelsC)}), and ${humidity}% humidity indicate mild thermal moisture loss.`
        });
      }

      // 2. Thermal Comfort & Exertion
      if (effectiveHeatC >= 37) {
        recommendations.push({
          category: 'Heat & Exertion',
          severity: 'High Risk',
          title: 'Avoid prolonged strenuous outdoor activity during peak heat',
          advice:
            'Reschedule intense exertion to early morning or evening, stay in shaded or ventilated spaces, wear loose light-colored clothing, and watch for dizziness or nausea.',
          why: `Apparent temperature (${CG.utils.formatTemp(feelsC)}) combined with "${activityLabels[activityLevel]}" creates significant heat-stress strain.`
        });
      } else if (effectiveHeatC >= 28) {
        recommendations.push({
          category: 'Heat & Exertion',
          severity: 'Caution',
          title: 'Pace outdoor exertion and take regular shade breaks',
          advice:
            'Slow your pace during midday hours, rest in shaded areas periodically, and wear breathable layers.',
          why: `Apparent temperature is ${CG.utils.formatTemp(feelsC)} with ${humidity}% humidity, raising thermal workload during ${activityLevel} activity.`
        });
      } else if (feelsC <= 2) {
        recommendations.push({
          category: 'Cold & Exposure',
          severity: feelsC <= -8 ? 'High Risk' : 'Caution',
          title: feelsC <= -8 ? 'Severe cold-exposure precautions required' : 'Dress in insulated windproof layers',
          advice:
            'Use thermal base layers, wind-resistant outer shells, gloves, and head protection. Keep extremities dry if snow or drizzle is present.',
          why: `Apparent temperature drops to ${CG.utils.formatTemp(feelsC)} (air ${CG.utils.formatTemp(tempC)}, wind ${CG.utils.formatWind(windKmh)}), accelerating wind-chill heat loss.`
        });
      } else {
        recommendations.push({
          category: 'Thermal Comfort',
          severity: 'Normal',
          title: 'Comfortable thermal conditions for outdoor movement',
          advice:
            'Standard breathable attire suits current conditions. Bring a light extra layer if heading into shaded valleys or higher altitudes.',
          why: `Air temperature ${CG.utils.formatTemp(tempC)} and feels-like ${CG.utils.formatTemp(feelsC)} sit comfortably within the mild range.`
        });
      }

      // 3. UV & Sun Protection
      const refUv = currentUv !== null ? currentUv : peakUvToday;
      const effectiveUv = Math.max(currentUv || 0, (peakUvToday || 0) * 0.75);
      if (refUv === null) {
        recommendations.push({
          category: 'UV & Sun Protection',
          severity: 'Normal',
          title: 'UV index reading currently unavailable',
          advice: 'Check sky brightness locally and wear sunglasses/sunscreen during midday sun.',
          why: 'Live UV telemetry did not return a numeric reading for this interval.'
        });
      } else if (effectiveUv >= 8 || (currentUv !== null && currentUv >= 8)) {
        recommendations.push({
          category: 'UV & Sun Protection',
          severity: 'High Risk',
          title: 'Strict sun protection strongly advised',
          advice:
            'Apply broad-spectrum SPF 30+ sunscreen every 2 hours, wear UV-blocking sunglasses and a wide-brimmed hat, and seek shade between 10:00 and 16:00.',
          why: `Current UV index is ${currentUv !== null ? currentUv.toFixed(1) : '--'} and today's peak UV reaches ${peakUvToday !== null ? peakUvToday.toFixed(1) : '--'} (Very High / Extreme range).`
        });
      } else if (effectiveUv >= 3 || (currentUv !== null && currentUv >= 3)) {
        recommendations.push({
          category: 'UV & Sun Protection',
          severity: 'Caution',
          title: 'Use sunscreen and sun-protective eyewear outdoors',
          advice:
            'Wear SPF 30+ sunscreen on exposed skin and sunglasses during midday hours, especially at elevated locations where UV intensity rises.',
          why: `Current UV index is ${currentUv !== null ? currentUv.toFixed(1) : '--'} (today's forecast peak: ${peakUvToday !== null ? peakUvToday.toFixed(1) : '--'}), indicating Moderate-to-High solar exposure.`
        });
      } else {
        recommendations.push({
          category: 'UV & Sun Protection',
          severity: 'Normal',
          title: 'Low immediate UV exposure',
          advice:
            'Minimal sun protection needed right now; keep sunglasses handy if today’s midday peak rises.',
          why: `Current UV index is ${currentUv !== null ? currentUv.toFixed(1) : '0.0'} (today's max forecast: ${peakUvToday !== null ? peakUvToday.toFixed(1) : '--'}).`
        });
      }

      // 4. Air Quality & Respiratory Guidance
      if (usAqi !== null) {
        const aqiCls = CG.classifyAqi(usAqi);
        if (usAqi >= 151) {
          recommendations.push({
            category: 'Air Quality & Breathing',
            severity: 'High Risk',
            title: `Reduce outdoor exertion — ${aqiCls.label} air quality`,
            advice:
              'Move workouts indoors, wear a well-fitted N95/KN95 mask outdoors, and keep windows closed when particulate levels peak.',
            why: `Live US AQI is ${Math.round(usAqi)} (${aqiCls.label})${pm25 !== null ? ` with PM2.5 at ${pm25.toFixed(1)} µg/m³` : ''}, posing respiratory irritation risks especially during "${activityLabels[activityLevel]}".`
          });
        } else if (usAqi >= 101 || (usAqi >= 51 && activityLevel === 'strenuous')) {
          recommendations.push({
            category: 'Air Quality & Breathing',
            severity: 'Caution',
            title: 'Sensitive groups and heavy exercisers should limit exposure',
            advice:
              'Consider lower-intensity routes away from heavy traffic or dust, and monitor breathing if you have asthma or cardiovascular sensitivity.',
            why: `US AQI is ${Math.round(usAqi)} (${aqiCls.label})${pm25 !== null ? `, PM2.5 is ${pm25.toFixed(1)} µg/m³` : ''}, and "${activityLabels[activityLevel]}" increases inhaled air volume.`
          });
        } else {
          recommendations.push({
            category: 'Air Quality & Breathing',
            severity: 'Normal',
            title: `Clean breathing conditions (${aqiCls.label} AQI)`,
            advice: 'Air quality supports normal outdoor activities and ventilation.',
            why: `Live US AQI is ${Math.round(usAqi)}${pm25 !== null ? ` with PM2.5 at ${pm25.toFixed(1)} µg/m³` : ''}.`
          });
        }
      }

      // 5. Outdoor Activity & Weather Hazard Check
      if (wmo.severe || windKmh >= 45 || precipMm >= 8) {
        recommendations.push({
          category: 'Outdoor Conditions & Terrain',
          severity: 'High Risk',
          title: `Use extreme caution outdoors (${wmo.label})`,
          advice:
            'Postpone exposed ridge walks, cycling, or water activities until severe weather clears. Watch for slippery surfaces and reduced visibility.',
          why: `Active condition "${wmo.label}" (WMO ${cur.weather_code}), precipitation ${CG.utils.formatPrecip(precipMm)}, and wind ${CG.utils.formatWind(windKmh)} create hazardous outdoor conditions.`
        });
      } else if (precipMm > 0 || windKmh >= 28 || cur.weather_code === 45 || cur.weather_code === 48) {
        recommendations.push({
          category: 'Outdoor Conditions & Terrain',
          severity: 'Caution',
          title: 'Prepare wet-weather or wind protection',
          advice:
            'Carry a waterproof shell, choose grippy footwear, and allow extra travel time if fog or slick surfaces are present.',
          why: `Current observation shows "${wmo.label}", precipitation ${CG.utils.formatPrecip(precipMm)}, and wind speed ${CG.utils.formatWind(windKmh)}.`
        });
      } else {
        recommendations.push({
          category: 'Outdoor Conditions & Terrain',
          severity: 'Normal',
          title: 'Favorable surface weather for outdoor plans',
          advice: 'Current sky and wind conditions pose minimal weather disruption for planned outdoor activities.',
          why: `Observed condition is "${wmo.label}" with ${CG.utils.formatPrecip(precipMm)} precipitation and ${CG.utils.formatWind(windKmh)} wind.`
        });
      }

      // Overall status summary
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
