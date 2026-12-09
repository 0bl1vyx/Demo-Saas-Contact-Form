require("dotenv").config();
const path = require("path");
const express = require("express");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL;
const WEBHOOK_TIMEOUT_MS = 25_000;
const RETRY_DELAY_MS = 1_000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DOMAIN_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,}$/;
const ALLOWED_TEAM_SIZES = new Set(["1-10", "11-50", "51-200", "200+"]);

app.use(express.json());

// Request logger middleware: [ISO_TIMESTAMP] METHOD /path -> STATUS (duration ms)
app.use((req, res, next) => {
  const startMs = Date.now();
  res.on("finish", () => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - startMs} ms)`);
  });
  next();
});

app.use(express.static(path.join(__dirname, "public")));

// Domain normalization: lowercase and strip protocol, www., ports, paths, and trailing dots
function normalizeDomain(rawDomain = "") {
  return String(rawDomain).trim().toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#:]/)[0]
    .replace(/\.+$/, "");
}

// Strict input validation: enforces required fields, email format, domain syntax, and team size
function validateDemoPayload(body = {}) {
  const errors = [];
  const cleaned = {
    fullName: String(body.fullName || "").trim(),
    workEmail: String(body.workEmail || "").trim().toLowerCase(),
    companyName: String(body.companyName || "").trim(),
    companyDomain: normalizeDomain(body.companyDomain),
    teamSize: String(body.teamSize || "").trim(),
    useCase: String(body.useCase || "").trim(),
  };

  if (!cleaned.fullName) errors.push("Full Name is required.");
  if (!cleaned.workEmail || !EMAIL_REGEX.test(cleaned.workEmail)) errors.push("A valid Work Email is required.");
  if (!cleaned.companyName) errors.push("Company Name is required.");
  if (!cleaned.companyDomain || !DOMAIN_REGEX.test(cleaned.companyDomain)) errors.push("A valid Company Domain (e.g., razorpay.com) is required.");
  if (!ALLOWED_TEAM_SIZES.has(cleaned.teamSize)) errors.push("Team Size must be one of: 1-10, 11-50, 51-200, 200+.");
  if (!cleaned.useCase) errors.push("Use Case description is required.");

  return { valid: errors.length === 0, errors, cleaned };
}

// Safely parse JSON from n8n, falling back to plain text if upstream returns non-JSON
async function parseWebhookBody(response) {
  const rawText = await response.text();
  if (!rawText) return {};
  try { return JSON.parse(rawText); } catch { return { message: rawText }; }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Timeout/retry handling: 25s AbortController timeout + 1 retry (1s delay) on network, 429, or 5xx errors; never retry 4xx
async function sendToN8nWithRetry(payload) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);

    try {
      const response = await fetch(N8N_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "true" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const body = await parseWebhookBody(response);
      if (!response.ok && (response.status === 429 || response.status >= 500) && attempt === 1) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      return { response, body, timedOut: false };
    } catch (err) {
      if (attempt === 1) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      return { response: null, body: null, timedOut: err.name === "AbortError", error: err };
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", service: "signalpulse-demo", uptimeSeconds: Math.floor(process.uptime()) });
});

// HTTP status codes: 400 validation error, 429 rate-limited, 504 timeout, 502 upstream/network failure, 200 success
app.post("/api/demo-request", async (req, res) => {
  const { valid, errors, cleaned } = validateDemoPayload(req.body);
  if (!valid) return res.status(400).json({ ok: false, error: "Validation failed", details: errors });

  if (!N8N_WEBHOOK_URL) {
    console.error("[Webhook Error] N8N_WEBHOOK_URL is not configured in .env");
    return res.status(502).json({ ok: false, error: "Webhook destination is not configured." });
  }

  const outboundPayload = { ...cleaned, submittedAt: new Date().toISOString(), source: "signalpulse-web-form" };
  const webhookStart = Date.now();
  const result = await sendToN8nWithRetry(outboundPayload);
  const latencyMs = Date.now() - webhookStart;

  if (result.timedOut) {
    console.error(`[Webhook Timeout] n8n timed out after ${latencyMs} ms`);
    return res.status(504).json({ ok: false, error: "n8n pipeline timed out after retry.", latencyMs });
  }
  if (!result.response) {
    console.error(`[Webhook Network Error] ${result.error?.message || "Unknown error"} (${latencyMs} ms)`);
    return res.status(502).json({ ok: false, error: "Failed to reach n8n webhook.", latencyMs });
  }

  const { status, ok } = result.response;
  if (status === 429) {
    console.warn(`[Webhook Rate Limit] n8n returned 429 (${latencyMs} ms)`);
    return res.status(429).json({ ok: false, error: "Upstream pipeline rate-limited (429). Please retry shortly.", latencyMs });
  }
  if (!ok) {
    console.error(`[Webhook Upstream Error] n8n returned HTTP ${status} (${latencyMs} ms)`, result.body);
    return res.status(502).json({ ok: false, error: `n8n webhook returned HTTP ${status}.`, statusCode: status, latencyMs });
  }

  return res.status(200).json({ ok: true, statusCode: status, latencyMs, n8nResponse: result.body });
});

app.listen(PORT, () => console.log(`SignalPulse AI running at http://localhost:${PORT}`));
