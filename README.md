# PitchAir

A small AWS app to help a campus cricket captain pick a ground and practice time during winter smog.

The tricky part is comparing grounds when one has a fresh monitor right outside the gate and another only has a reading from a station 11 km away that hasn't updated in hours. Ranking by the lowest raw number alone can send the team to a worse ground just because its sensor is stale.

PitchAir handles that by weighting each station based on how close it is and how recently it reported, adjusting stale readings using the hourly PM2.5 curve from Open-Meteo, and showing a plausible PM2.5 range instead of a single fake-precise number.

## What's in here

- `frontend/` — React + Vite + Tailwind app (runs standalone in demo mode and can also fetch live Open-Meteo forecasts from the browser)
- `backend/` — Node.js 20 Lambda handlers (`ingest.mjs`, `api.mjs`), the scoring logic (`scoring.mjs`), seed data for 5 Delhi-NCR grounds, and a small test script (`test-scoring.mjs`)
- `infra/template.yaml` — AWS SAM template setting up:
  - **EventBridge** rule to run ingestion every 15 minutes
  - **Lambda** functions for ingest and the REST API
  - **DynamoDB** tables (grounds, readings with 7-day TTL, ingest snapshots)
  - **HTTP API Gateway** in front of the API Lambda
- `amplify.yml` — AWS Amplify build config pointing at `frontend/`

## Running locally

```bash
node backend/src/test-scoring.mjs
cd frontend
npm install
npm run dev
```

Even without AWS deployed, you can switch between `Cautious`, `Balanced`, and `Naive (Raw)` ranking, scrub through practice times, and test what-if scenarios (like the nearest sensor going stale by 4 hours).

## Deploying on AWS

1. Deploy the backend (from your machine or AWS CloudShell):
   ```bash
   cd infra
   sam build
   sam deploy --guided
   ```
   `OpenAqApiKey` is optional. If you leave it blank, the ingest Lambda uses keyless Open-Meteo forecasts paired with realistic station staleness profiles. If you add a free [OpenAQ v3](https://openaq.org/) key, it pulls real ground stations within 25 km.

2. Copy the `ApiEndpoint` output from `sam deploy`.

3. Connect this repo in **AWS Amplify**, let it pick up `amplify.yml`, add the environment variable `VITE_API_URL` set to that `ApiEndpoint`, and deploy. The badge in the header switches to `AWS LIVE` once connected.

## Notes

- Built for AWS WinterHacks.
- The PM2.5 bands are meant for comparing grounds and picking better windows, not as medical advice.
