/**
 * Clear Air Window — EventBridge-Triggered Ingest Lambda
 *
 * Schedule: AWS EventBridge rule every 15 minutes (`rate(15 minutes)`).
 * Also invocable on-demand via API (`POST /api/refresh`) or AWS CLI.
 *
 * Data strategy (zero friction for hackathon demos, production-ready with key):
 * 1. Always queries Open-Meteo Air Quality + Weather API (free, NO API key!)
 *    for hourly PM2.5 & wind forecast curves at each campus ground.
 * 2. When `OPENAQ_API_KEY` is configured, pulls real physical monitoring stations
 *    within 25 km via OpenAQ v3 (`/v3/locations` + `/v3/locations/{id}/latest`),
 *    preserving exact station coordinates and real UTC measurement timestamps.
 * 3. Without an OpenAQ key (or if an external API times out), anchors realistic
 *    asymmetric station telemetry to the live Open-Meteo baseline so the demo
 *    always demonstrates stale/distant vs fresh/local comparisons faithfully.
 */

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  ScanCommand,
  PutCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  SEED_GROUNDS,
  buildDiurnalForecast,
  buildDemoStations,
} from './seedData.mjs';
import { haversineKm } from './scoring.mjs';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const GROUNDS_TABLE = process.env.GROUNDS_TABLE || 'ClearAirGrounds';
const READINGS_TABLE = process.env.READINGS_TABLE || 'ClearAirReadings';
const SNAPSHOTS_TABLE = process.env.SNAPSHOTS_TABLE || 'ClearAirSnapshots';
const OPENAQ_API_KEY = process.env.OPENAQ_API_KEY || '';
const TTL_SECONDS = 7 * 24 * 60 * 60; // Keep 7 days of historical readings

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch live 24-hour PM2.5 forecast (and wind speed) from Open-Meteo (no key required).
 */
async function fetchOpenMeteoForecast(ground) {
  const aqUrl =
    `https://air-quality-api.open-meteo.com/v1/air-quality` +
    `?latitude=${ground.lat}&longitude=${ground.lng}` +
    `&hourly=pm2_5,pm10&forecast_days=1&timezone=Asia%2FKolkata`;

  const wxUrl =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${ground.lat}&longitude=${ground.lng}` +
    `&hourly=wind_speed_10m&forecast_days=1&timezone=Asia%2FKolkata`;

  const [aqData, wxData] = await Promise.all([
    fetchJsonWithTimeout(aqUrl),
    fetchJsonWithTimeout(wxUrl).catch(() => null),
  ]);

  const times = aqData?.hourly?.time || [];
  const pm25Arr = aqData?.hourly?.pm2_5 || [];
  const windArr = wxData?.hourly?.wind_speed_10m || [];

  if (times.length === 0 || pm25Arr.length === 0) {
    throw new Error('Empty Open-Meteo hourly array');
  }

  return times.slice(0, 24).map((iso, idx) => {
    const hourMatch = String(iso).match(/T(\d{2}):/);
    const hour = hourMatch ? parseInt(hourMatch[1], 10) : idx % 24;
    return {
      hour,
      pm25: Math.max(12, Math.round(Number(pm25Arr[idx] ?? 120))),
      windKmh: Number(Number(windArr[idx] ?? ground.windBase ?? 5.5).toFixed(1)),
    };
  });
}

/**
 * Fetch real physical ground monitoring stations from OpenAQ v3 (requires API key).
 */
async function fetchOpenAqStations(ground) {
  if (!OPENAQ_API_KEY) return null;

  const headers = { 'X-API-Key': OPENAQ_API_KEY };
  const locUrl =
    `https://api.openaq.org/v3/locations` +
    `?coordinates=${ground.lat.toFixed(4)},${ground.lng.toFixed(4)}` +
    `&radius=25000&limit=6`;

  const locData = await fetchJsonWithTimeout(locUrl, { headers }, 7000);
  const locations = locData?.results || [];
  if (locations.length === 0) return [];

  const stations = [];
  for (const loc of locations.slice(0, 5)) {
    try {
      const pm25Sensors = (loc.sensors || []).filter(
        (s) => s.parameter?.name === 'pm25'
      );
      const pm10Sensors = (loc.sensors || []).filter(
        (s) => s.parameter?.name === 'pm10'
      );
      if (pm25Sensors.length === 0) continue;

      const latestUrl = `https://api.openaq.org/v3/locations/${loc.id}/latest`;
      const latestData = await fetchJsonWithTimeout(latestUrl, { headers }, 5000);
      const results = latestData?.results || [];

      const pm25Obs = results.find((r) =>
        pm25Sensors.some((s) => s.id === r.sensorsId)
      );
      if (!pm25Obs || typeof pm25Obs.value !== 'number' || pm25Obs.value <= 0) {
        continue;
      }

      const pm10Obs = results.find((r) =>
        pm10Sensors.some((s) => s.id === r.sensorsId)
      );

      const sLat = loc.coordinates?.latitude ?? ground.lat;
      const sLng = loc.coordinates?.longitude ?? ground.lng;
      const distKm = haversineKm(ground.lat, ground.lng, sLat, sLng);
      const isRef = loc.isMonitor === true;

      stations.push({
        id: `openaq-${loc.id}`,
        name: loc.name || `OpenAQ Station ${loc.id}`,
        provider: loc.provider?.name || 'OpenAQ v3',
        grade: isRef ? 'regulatory' : 'community',
        lat: sLat,
        lng: sLng,
        distanceKm: distKm,
        pm25: Math.round(pm25Obs.value),
        pm10: pm10Obs ? Math.round(pm10Obs.value) : Math.round(pm25Obs.value * 1.65),
        reportedAt: pm25Obs.datetime?.utc || new Date().toISOString(),
      });
    } catch {
      // Skip a single flaky station rather than failing the whole ground ingest
    }
  }

  return stations;
}

async function loadOrSeedGrounds() {
  const existing = await ddb.send(new ScanCommand({ TableName: GROUNDS_TABLE }));
  if (existing.Items && existing.Items.length > 0) {
    return existing.Items;
  }

  for (const ground of SEED_GROUNDS) {
    await ddb.send(
      new PutCommand({
        TableName: GROUNDS_TABLE,
        Item: {
          ...ground,
          createdAt: new Date().toISOString(),
        },
      })
    );
  }
  return SEED_GROUNDS;
}

export async function runIngest({ trigger = 'eventbridge-schedule' } = {}) {
  const startedAt = Date.now();
  const nowIso = new Date(startedAt).toISOString();
  const ttl = Math.floor(startedAt / 1000) + TTL_SECONDS;

  const grounds = await loadOrSeedGrounds();
  let liveForecastCount = 0;
  let liveOpenAqCount = 0;
  let stationRecordsWritten = 0;
  const errors = [];

  for (const ground of grounds) {
    // 1. Forecast curve (Open-Meteo keyless -> fallback diurnal model)
    let hourlyForecast;
    let forecastSource = 'diurnal-fallback';
    try {
      hourlyForecast = await fetchOpenMeteoForecast(ground);
      forecastSource = 'open-meteo-cams';
      liveForecastCount += 1;
    } catch (err) {
      hourlyForecast = buildDiurnalForecast(
        ground.baseMiddayPm25 ?? 125,
        ground.diurnalAmp ?? 0.95,
        ground.windBase ?? 5.5
      );
      errors.push(`${ground.id} forecast fallback: ${err.message}`);
    }

    // 2. Physical ground stations (OpenAQ v3 when key present -> anchored telemetry fallback)
    let stations = null;
    let stationSource = 'anchored-demo-telemetry';
    if (OPENAQ_API_KEY) {
      try {
        const openAq = await fetchOpenAqStations(ground);
        if (openAq && openAq.length > 0) {
          stations = openAq;
          stationSource = 'openaq-v3';
          liveOpenAqCount += 1;
        }
      } catch (err) {
        errors.push(`${ground.id} openaq fallback: ${err.message}`);
      }
    }

    if (!stations) {
      stations = buildDemoStations(ground.id, startedAt);
      // Lightly anchor demo stations to live Open-Meteo current IST hour when live forecast succeeds
      if (forecastSource === 'open-meteo-cams' && hourlyForecast.length > 0) {
        const currH = new Date(startedAt + 5.5 * 3600000).getUTCHours();
        const currForecast =
          hourlyForecast.find((p) => p.hour === currH)?.pm25 ?? 130;
        const seedMidday = ground.baseMiddayPm25 ?? 130;
        const scale = Math.max(0.45, Math.min(2.1, currForecast / seedMidday));
        stations = stations.map((s) => ({
          ...s,
          pm25: Math.max(18, Math.round(s.pm25 * scale)),
          pm10: Math.max(30, Math.round((s.pm10 ?? s.pm25 * 1.65) * scale)),
        }));
      }
    }

    // 3. Persist latest forecast snapshot per ground
    await ddb.send(
      new PutCommand({
        TableName: READINGS_TABLE,
        Item: {
          groundId: ground.id,
          sk: 'LATEST#FORECAST',
          recordType: 'FORECAST',
          source: forecastSource,
          hourlyForecast,
          updatedAt: nowIso,
          ttl,
        },
      })
    );

    // 4. Persist latest station bundle + historical audit row per station
    await ddb.send(
      new PutCommand({
        TableName: READINGS_TABLE,
        Item: {
          groundId: ground.id,
          sk: 'LATEST#STATIONS',
          recordType: 'STATIONS_BUNDLE',
          source: stationSource,
          stations,
          updatedAt: nowIso,
          ttl,
        },
      })
    );

    for (const s of stations) {
      await ddb.send(
        new PutCommand({
          TableName: READINGS_TABLE,
          Item: {
            groundId: ground.id,
            sk: `OBS#${nowIso}#${s.id}`,
            recordType: 'OBSERVATION',
            source: stationSource,
            stationId: s.id,
            stationName: s.name,
            distanceKm: s.distanceKm,
            pm25: s.pm25,
            pm10: s.pm10,
            reportedAt: s.reportedAt,
            ingestedAt: nowIso,
            ttl,
          },
        })
      );
      stationRecordsWritten += 1;
    }
  }

  const dataMode =
    liveOpenAqCount > 0
      ? 'live-openaq+openmeteo'
      : liveForecastCount > 0
        ? 'live-openmeteo+telemetry'
        : 'offline-demo';

  const summary = {
    pk: 'INGEST#META',
    sk: 'LATEST',
    trigger,
    dataMode,
    groundsProcessed: grounds.length,
    liveForecastCount,
    liveOpenAqCount,
    stationRecordsWritten,
    durationMs: Date.now() - startedAt,
    lastIngestAt: nowIso,
    errors: errors.slice(0, 10),
  };

  await ddb.send(
    new PutCommand({
      TableName: SNAPSHOTS_TABLE,
      Item: summary,
    })
  );

  await ddb.send(
    new PutCommand({
      TableName: SNAPSHOTS_TABLE,
      Item: {
        ...summary,
        sk: `RUN#${nowIso}`,
        ttl,
      },
    })
  );

  return summary;
}

export async function handler(event) {
  const trigger =
    event?.source === 'aws.events'
      ? 'eventbridge-schedule'
      : event?.trigger || 'manual-invoke';

  const summary = await runIngest({ trigger });
  console.log('ClearAirWindow ingest complete:', JSON.stringify(summary));
  return summary;
}
