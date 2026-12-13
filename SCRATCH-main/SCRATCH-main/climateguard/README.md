# ClimateGuard — Intelligent Climate & Weather Assistant

ClimateGuard is a modular, live-data climate, health, and travel intelligence web application built with HTML5, CSS3, and modular JavaScript, initially centered on Nepal while supporting locations worldwide.

## Key Features

1. **Home Dashboard (`js/ui/dashboardView.js`)**
   - Live current weather, feels-like temperature, relative humidity, wind speed & gusts, precipitation, UV index, US AQI, PM2.5, PM10, sunrise/sunset, and WMO weather description.
   - 7-day forecast strip and dual Chart.js visualizations (7-day temperature & rain probability + 24-hour UV & US AQI).
   - Interactive **Leaflet + OpenStreetMap** map with clickable Nepal hubs and click-anywhere coordinate inspection.
   - Browser geolocation ("Use My Location"), global city autocomplete search, `°C` / `°F` unit toggle, dark/light theme, and manual refresh.
   - Live severe-weather threshold advisories paired with official **DHM Nepal** links and public feed checks.

2. **Smart Health & Hydration Assistant (`js/engines/healthEngine.js`, `js/ui/healthView.js`)**
   - Evaluates live temperature, apparent temperature, humidity, UV index, air quality, and selected outdoor activity intensity (`Light`, `Moderate`, `Strenuous`).
   - Generates recommendations with `Normal`, `Caution`, and `High Risk` badges and explicit *"Why this was generated"* explanations citing live readings.
   - Avoids fixed medical water prescriptions and explicitly explains how hydration needs vary across individuals and activities.

3. **Vacation Destination Checker (`js/engines/vacationScorer.js`, `js/ui/vacationView.js`)**
   - Evaluates any destination worldwide across arrival and departure dates using a transparent weighted scoring model:
     - Temperature: **30%**
     - Rainfall: **25%**
     - Air quality: **20%**
     - UV conditions: **10%**
     - Wind: **15%**
   - Outputs a score out of 100, **Good / Mixed / Unfavourable** rating, factor bars, reasons, and day-by-day outlook.
   - Automatically enforces a **Severe Weather Override** (rating becomes `Unfavourable`) when hazardous weather or AQI is detected.
   - Automatically detects dates outside the 16-day forecast window and queries **5 years of historical ERA5 archive data** as seasonal climate context (explicitly labeled as *not* a future forecast).

4. **Climate History & Climate Change (`js/engines/climateEngine.js`, `js/ui/climateView.js`)**
   - Explains the distinction between short-term weather and 30-year climate.
   - Analyzes 30 years of daily Open-Meteo Historical Archive data to chart annual mean temperature trends, linear warming rate per decade, and seasonal rainfall shifts across Winter (DJF), Pre-Monsoon (MAM), Monsoon (JJAS), and Post-Monsoon (ON).

## Running the App

Because ClimateGuard uses modular deferred scripts with zero build tooling required, you can either:
- Open `index.html` directly in any modern browser, or
- Serve the folder from any static web server (e.g., `npx serve .` or `python -m http.server 8080`).

## Live APIs Used

- [Open-Meteo Weather Forecast API](https://api.open-meteo.com/v1/forecast)
- [Open-Meteo Air Quality API](https://air-quality-api.open-meteo.com/v1/air-quality)
- [Open-Meteo Historical Weather API](https://archive-api.open-meteo.com/v1/archive)
- [Open-Meteo Geocoding API](https://geocoding-api.open-meteo.com/v1/search)
- [OpenStreetMap & Nominatim](https://www.openstreetmap.org/)
- [DHM Nepal](https://dhm.gov.np/)
