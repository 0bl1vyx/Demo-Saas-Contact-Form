# SignalPulse AI — Intent Signals & GTM Automation

A minimal, production-style dark-mode B2B SaaS landing page and Node.js relay backend built to demonstrate live inbound lead capture, strict input validation, domain normalization, and resilient webhook delivery to an **n8n** AI enrichment & scoring pipeline.

## Architecture

- **Frontend (`public/`)**: Vanilla HTML, CSS, and JavaScript inspired by Linear and Vercel (`#09090b` dark theme, Inter + JetBrains Mono). Includes one-click Demo Helper buttons and a live pipeline result panel with structured AI lead scoring (`intent_score`, `priority`, `reason`, `outreach_draft`) plus a collapsible Raw JSON inspector.
- **Backend (`server.js`)**: Node.js 20+ with Express, `dotenv`, and native `fetch()`.
  - Serves static files from `./public`.
  - Logs every request as `[ISO_TIMESTAMP] METHOD /path -> STATUS (duration ms)`.
  - Validates inputs and normalizes `companyDomain` before touching the upstream webhook.
  - Relays payloads to `N8N_WEBHOOK_URL` with a **25-second `AbortController` timeout** and **1 automatic retry** (1s backoff) on network errors, `429`, or `5xx` responses (never retrying non-429 `4xx` errors).

## Project Structure

```text
signalpulse-demo/
├── server.js
├── public/
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── package.json
├── .env
├── .env.example
├── .gitignore
├── Dockerfile
└── README.md
```

## Quick Start (Local)

1. **Install dependencies** (Node.js 20+ required):
   ```bash
   npm install
   ```

2. **Configure environment variables** in `.env` (see `.env.example`):
   ```env
   PORT=3000
   N8N_WEBHOOK_URL=https://your-static-domain.ngrok-free.app/webhook-test/your-webhook-id
   ```

3. **Run the server**:
   ```bash
   npm start
   ```
   Open [http://localhost:3000](http://localhost:3000).

## API Endpoints

### `GET /health`
Returns service health and uptime:
```json
{
  "status": "ok",
  "service": "signalpulse-demo",
  "uptimeSeconds": 12
}
```

### `POST /api/demo-request`
Accepts `{ fullName, workEmail, companyName, companyDomain, teamSize, useCase }`:
- **`400 Bad Request`**: Returned immediately when required fields, email format, `teamSize`, or normalized `companyDomain` fail validation.
- **`200 OK`**: Returned when n8n responds with `2xx`, containing `{ ok: true, statusCode, latencyMs, n8nResponse }`.
- **`429 Too Many Requests` / `502 Bad Gateway` / `504 Gateway Timeout`**: Returned cleanly if the upstream n8n pipeline rate-limits, fails, or times out after retry.

## Docker

```bash
docker build -t signalpulse-demo .
docker run -p 3000:3000 --env-file .env signalpulse-demo
```
