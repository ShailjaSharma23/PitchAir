/**
 * Clear Air Window — REST API Lambda (API Gateway HTTP API)
 *
 * Routes:
 *   GET  /api/health
 *   GET  /api/grounds?risk=balanced&hour=14.5&duration=90
 *   GET  /api/grounds/{groundId}?risk=balanced
 *   POST /api/grounds            (add a custom campus cricket ground)
 *   POST /api/refresh            (trigger immediate ingest for judges / captains)
 */

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  ScanCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  compareGrounds,
  evaluateGround,
  buildHourlyCurve,
  MODEL_PARAMS,
} from './scoring.mjs';
import {
  SEED_GROUNDS,
  buildDiurnalForecast,
  buildDemoStations,
} from './seedData.mjs';
import { runIngest } from './ingest.mjs';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const GROUNDS_TABLE = process.env.GROUNDS_TABLE || 'ClearAirGrounds';
const READINGS_TABLE = process.env.READINGS_TABLE || 'ClearAirReadings';
const SNAPSHOTS_TABLE = process.env.SNAPSHOTS_TABLE || 'ClearAirSnapshots';

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function respond(statusCode, payload) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(payload),
  };
}

function slugify(name) {
  return String(name || 'custom-ground')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

async function loadMeta() {
  const res = await ddb.send(
    new GetCommand({
      TableName: SNAPSHOTS_TABLE,
      Key: { pk: 'INGEST#META', sk: 'LATEST' },
    })
  );
  return res.Item ?? null;
}

async function loadAllGroundBundles() {
  let grounds = (await ddb.send(new ScanCommand({ TableName: GROUNDS_TABLE }))).Items || [];
  if (grounds.length === 0) {
    await runIngest({ trigger: 'auto-seed-on-first-read' });
    grounds = (await ddb.send(new ScanCommand({ TableName: GROUNDS_TABLE }))).Items || SEED_GROUNDS;
  }

  const nowMs = Date.now();
  const bundles = await Promise.all(
    grounds.map(async (g) => {
      const [forecastRes, stationsRes] = await Promise.all([
        ddb.send(
          new GetCommand({
            TableName: READINGS_TABLE,
            Key: { groundId: g.id, sk: 'LATEST#FORECAST' },
          })
        ),
        ddb.send(
          new GetCommand({
            TableName: READINGS_TABLE,
            Key: { groundId: g.id, sk: 'LATEST#STATIONS' },
          })
        ),
      ]);

      const hourlyForecast =
        forecastRes.Item?.hourlyForecast ||
        buildDiurnalForecast(g.baseMiddayPm25 ?? 125, g.diurnalAmp ?? 0.95, g.windBase ?? 5.5);
      const stations =
        stationsRes.Item?.stations || buildDemoStations(g.id, nowMs);

      return {
        ground: { ...g, hourlyForecast },
        stations,
        sources: {
          forecast: forecastRes.Item?.source || 'diurnal-fallback',
          stations: stationsRes.Item?.source || 'anchored-demo-telemetry',
          updatedAt: stationsRes.Item?.updatedAt || new Date(nowMs).toISOString(),
        },
      };
    })
  );

  return bundles;
}

function getIstHourFloat(epochMs) {
  const ist = new Date(epochMs + 5.5 * 3600000);
  return ist.getUTCHours() + ist.getUTCMinutes() / 60;
}

export async function handler(event) {
  const method = event?.requestContext?.http?.method || event?.httpMethod || 'GET';
  const rawPath = event?.rawPath || event?.path || '/api/health';
  const path = rawPath.replace(/\/+$/, '') || '/';
  const qs = event?.queryStringParameters || {};

  if (method === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' };
  }

  try {
    // 1. Health & EventBridge status
    if (method === 'GET' && path === '/api/health') {
      const meta = await loadMeta();
      return respond(200, {
        status: 'ok',
        service: 'clear-air-window-api',
        awsStack: ['EventBridge', 'Lambda', 'DynamoDB', 'Amplify'],
        modelParams: MODEL_PARAMS,
        ingestMeta: meta,
      });
    }

    // 2. Compare all grounds
    if (method === 'GET' && path === '/api/grounds') {
      const riskMode = qs.risk || 'balanced';
      const durationMinutes = Math.min(180, Math.max(30, Number(qs.duration) || 90));
      const nowMs = Date.now();
      const currentHourFloat = getIstHourFloat(nowMs);
      const targetHourFloat =
        qs.hour !== undefined && !Number.isNaN(Number(qs.hour))
          ? Number(qs.hour)
          : currentHourFloat;

      const [bundles, meta] = await Promise.all([
        loadAllGroundBundles(),
        loadMeta(),
      ]);

      const comparison = compareGrounds(bundles, {
        riskMode,
        durationMinutes,
        referenceTimeMs: nowMs,
        currentHourFloat,
        targetHourFloat,
      });

      return respond(200, {
        ...comparison,
        meta,
        sourceBundles: bundles.map((b) => ({
          groundId: b.ground.id,
          ...b.sources,
        })),
      });
    }

    // 3. Detailed single ground view + recent DynamoDB observation history
    const groundMatch = path.match(/^\/api\/grounds\/([^/]+)$/);
    if (method === 'GET' && groundMatch) {
      const groundId = decodeURIComponent(groundMatch[1]);
      const riskMode = qs.risk || 'balanced';
      const nowMs = Date.now();

      const bundles = await loadAllGroundBundles();
      const found = bundles.find((b) => b.ground.id === groundId);
      if (!found) {
        return respond(404, { error: `Ground '${groundId}' not found` });
      }

      const evaluation = evaluateGround(found.ground, found.stations, {
        referenceTimeMs: nowMs,
        currentHourFloat: getIstHourFloat(nowMs),
        riskMode,
      });
      const hourlyCurve = buildHourlyCurve(found.ground, found.stations, {
        referenceTimeMs: nowMs,
        currentHourFloat: getIstHourFloat(nowMs),
        riskMode,
      });

      const historyRes = await ddb.send(
        new QueryCommand({
          TableName: READINGS_TABLE,
          KeyConditionExpression: 'groundId = :gid AND begins_with(sk, :prefix)',
          ExpressionAttributeValues: {
            ':gid': groundId,
            ':prefix': 'OBS#',
          },
          ScanIndexForward: false,
          Limit: 24,
        })
      );

      return respond(200, {
        evaluation,
        hourlyCurve,
        sources: found.sources,
        recentObservations: historyRes.Items || [],
      });
    }

    // 4. Add a custom campus cricket ground
    if (method === 'POST' && path === '/api/grounds') {
      const body = JSON.parse(event?.body || '{}');
      const name = String(body.name || '').trim();
      const lat = Number(body.lat);
      const lng = Number(body.lng);

      if (!name || Number.isNaN(lat) || Number.isNaN(lng)) {
        return respond(400, {
          error: 'Required fields: name (string), lat (number), lng (number)',
        });
      }

      const id = `${slugify(name)}-${Date.now().toString(36).slice(-4)}`;
      const item = {
        id,
        name,
        area: String(body.area || 'Custom Campus Ground').trim(),
        lat: Number(lat.toFixed(4)),
        lng: Number(lng.toFixed(4)),
        surface: String(body.surface || 'Natural Turf'),
        floodlights: Boolean(body.floodlights),
        netsCount: Math.max(0, Number(body.netsCount) || 2),
        baseMiddayPm25: 126,
        diurnalAmp: 0.94,
        windBase: 5.5,
        coverageNote: 'Custom ground added by captain; awaiting next EventBridge station sync.',
        createdAt: new Date().toISOString(),
      };

      await ddb.send(new PutCommand({ TableName: GROUNDS_TABLE, Item: item }));
      await runIngest({ trigger: 'new-ground-added' });

      return respond(201, { ground: item });
    }

    // 5. On-demand refresh trigger
    if (method === 'POST' && path === '/api/refresh') {
      const summary = await runIngest({ trigger: 'api-manual-refresh' });
      return respond(200, { ok: true, ingest: summary });
    }

    return respond(404, { error: `Unknown route: ${method} ${path}` });
  } catch (err) {
    console.error('API Error:', err);
    return respond(500, { error: err.message || 'Internal server error' });
  }
}
