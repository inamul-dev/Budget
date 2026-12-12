import compression from 'compression';
import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import { createAuthRouter, defaultVerifyFirebaseToken } from './server/auth';
import { createAARouter } from './server/aa/router';

dotenv.config();

const app = express();
const PORT = 3000;

// Enable gzip / deflate HTTP compression for JS, CSS, HTML, JSON, SVG, XML assets
app.use(compression());

// Sanitization helpers (server-side enforcement)
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const HTML_TAG_RE = /<\/?[^>]+(>|$)/g;
const SAFE_HOST_RE = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;
const SAFE_PATH_RE = /^\/[a-zA-Z0-9/_-]*$/;

function sanitizeText(val: unknown, maxLen = 300): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeNumber(val: unknown, fallback = 0, min = 0, max = 1e11): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function escapeHtmlAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveSeoContext(req: Request): {
  origin: string;
  canonicalUrl: string;
  ogImageUrl: string;
  robotsContent: 'index, follow' | 'noindex, nofollow';
  isStagingOrPreview: boolean;
} {
  const configuredOrigin = (process.env.CANONICAL_ORIGIN || process.env.APP_URL || '').trim().replace(/\/+$/, '');
  let origin = '';
  let hostname = '';

  if (configuredOrigin && /^https?:\/\/[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(configuredOrigin)) {
    origin = configuredOrigin;
    try {
      hostname = new URL(configuredOrigin).hostname.toLowerCase();
    } catch {
      hostname = '';
    }
  } else {
    const rawHostHeader = req.headers['x-forwarded-host'] || req.headers.host || '';
    const candidateHost = (Array.isArray(rawHostHeader) ? rawHostHeader[0] : rawHostHeader)
      .split(',')[0]
      .trim();
    if (SAFE_HOST_RE.test(candidateHost)) {
      hostname = candidateHost.split(':')[0].toLowerCase();
      const rawProto = req.headers['x-forwarded-proto'];
      const protoHeader = (Array.isArray(rawProto) ? rawProto[0] : rawProto || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0';
      const proto = protoHeader === 'http' || protoHeader === 'https' ? protoHeader : isLocal ? 'http' : 'https';
      origin = `${proto}://${candidateHost}`;
    }
  }

  const appEnv = (process.env.APP_ENV || '').toLowerCase();
  const vercelEnv = (process.env.VERCEL_ENV || '').toLowerCase();
  const isPreviewHost =
    !hostname ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname.startsWith('ais-dev-') ||
    hostname.startsWith('ais-pre-') ||
    /(^|\.)(staging|preview|dev|test)(\.|-|$)/i.test(hostname);

  const isStagingOrPreview =
    process.env.ALLOW_INDEXING === 'false' ||
    appEnv === 'staging' ||
    appEnv === 'preview' ||
    vercelEnv === 'preview' ||
    (process.env.ALLOW_INDEXING !== 'true' && isPreviewHost);

  const robotsContent = isStagingOrPreview ? 'noindex, nofollow' : 'index, follow';
  const rawPath = req.path || '/';
  const safePath = SAFE_PATH_RE.test(rawPath) ? rawPath : '/';
  const canonicalUrl = origin ? `${origin}${safePath}` : safePath;
  const ogImageUrl = origin ? `${origin}/og-image.png` : '/og-image.png';

  return {
    origin,
    canonicalUrl,
    ogImageUrl,
    robotsContent,
    isStagingOrPreview,
  };
}

function injectSeoIntoHtml(html: string, req: Request): { html: string; robotsContent: string } {
  const seo = resolveSeoContext(req);
  const safeCanonical = escapeHtmlAttr(seo.canonicalUrl);
  const safeOgImage = escapeHtmlAttr(seo.ogImageUrl);
  const safeOriginOrRoot = escapeHtmlAttr(seo.origin || '/');

  const transformed = html
    .replace(/<meta name="robots" content="[^"]*"\s*\/?>/i, `<meta name="robots" content="${seo.robotsContent}" />`)
    .replace(/<link rel="canonical" href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${safeCanonical}" />`)
    .replace(/<meta property="og:url" content="[^"]*"\s*\/?>/i, `<meta property="og:url" content="${safeCanonical}" />`)
    .replace(/<meta property="og:image" content="[^"]*"\s*\/?>/i, `<meta property="og:image" content="${safeOgImage}" />`)
    .replace(/<meta name="twitter:image" content="[^"]*"\s*\/?>/i, `<meta name="twitter:image" content="${safeOgImage}" />`)
    .replace(/"url":\s*"[^"]*"/, `"url": "${safeOriginOrRoot}"`);

  return { html: transformed, robotsContent: seo.robotsContent };
}

// Sliding-window in-memory rate limiter
function createRateLimiter(options: { windowMs: number; maxRequests: number; label: string }) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.ip ||
      'unknown';
    const now = Date.now();
    const windowStart = now - options.windowMs;
    const timestamps = (hits.get(ip) || []).filter((t) => t > windowStart);

    if (timestamps.length >= options.maxRequests) {
      const oldest = timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        message: `Too many ${options.label} requests. Please wait ${retryAfterSec} seconds and try again.`,
      });
    }

    timestamps.push(now);
    hits.set(ip, timestamps);

    // Periodic cleanup of stale IP entries
    if (hits.size > 1000) {
      for (const [key, list] of hits.entries()) {
        if (list.every((t) => t <= windowStart)) {
          hits.delete(key);
        }
      }
    }

    next();
  };
}

const aiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
  label: 'AI insight',
});

const apiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  label: 'API',
});

// Security Middleware: Force HTTPS & Strict Headers
app.use((req, res, next) => {
  const proto = req.headers['x-forwarded-proto'];
  if (proto && proto !== 'https' && process.env.NODE_ENV === 'production') {
    const safeHost = typeof req.headers.host === 'string' && SAFE_HOST_RE.test(req.headers.host) ? req.headers.host : '';
    if (safeHost) {
      return res.redirect(301, `https://${safeHost}${req.url}`);
    }
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  next();
});

// Strict request size limit (16 KB) on JSON bodies + rawBody capture for signed webhooks
app.use(
  express.json({
    limit: '16kb',
    verify: (req, _res, buf) => {
      (req as any).rawBody = buf.toString('utf8');
    },
  })
);

// JSON body parse & payload-too-large error handler
app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
  if (!err) return next();
  if (err.type === 'entity.too.large' || err.status === 413) {
    return res.status(413).json({
      success: false,
      message: 'Request payload is too large. Send summarized metrics only (max 16 KB).',
    });
  }
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({
      success: false,
      message: 'Malformed JSON request body.',
    });
  }
  next(err);
});

// Dynamic robots.txt endpoint (staging & preview environments block indexing)
app.get('/robots.txt', (req, res) => {
  const seo = resolveSeoContext(req);
  res.type('text/plain');
  res.setHeader('X-Robots-Tag', seo.robotsContent);
  if (seo.isStagingOrPreview) {
    return res.send('User-agent: *\nDisallow: /\n');
  }
  const sitemapLine = seo.origin ? `Sitemap: ${seo.origin}/sitemap.xml\n` : '';
  return res.send(`User-agent: *\nAllow: /\nDisallow: /api/\n${sitemapLine}`);
});

// Dynamic sitemap.xml endpoint
app.get('/sitemap.xml', (req, res) => {
  const seo = resolveSeoContext(req);
  const origin = seo.origin;
  const today = new Date().toISOString().split('T')[0];
  res.type('application/xml');
  res.setHeader('X-Robots-Tag', seo.robotsContent);
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${origin}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${origin}/monthly</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.8</priority>
  </url>
  <url>
    <loc>${origin}/yearly</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
  <url>
    <loc>${origin}/life</loc>
    <lastmod>${today}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>
  <url>
    <loc>${origin}/privacy</loc>
    <lastmod>${today}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>
  <url>
    <loc>${origin}/terms</loc>
    <lastmod>${today}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>
</urlset>`);
});

// Privacy-Preserving First-Party Analytics Event Collector
app.post('/api/analytics/event', apiRateLimiter, (req, res) => {
  const eventName = sanitizeText(req.body?.eventName, 64);
  if (!eventName) {
    return res.status(400).json({ success: false, message: 'Valid eventName is required.' });
  }
  res.json({ success: true, recorded: true });
});

// Daily-cached USD <-> INR Exchange Rate Endpoint (free API with 24h cache + offline fallback)
interface CachedExchangeRate {
  base: 'USD';
  target: 'INR';
  rate: number;
  date: string;
  updatedAt: string;
  fetchedAtMs: number;
  source: string;
  isLive: boolean;
}

const FX_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
let cachedFxRate: CachedExchangeRate | null = null;

async function fetchJsonWithTimeout(url: string, timeoutMs = 4000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function resolveDailyUsdToInrRate(): Promise<CachedExchangeRate> {
  const now = Date.now();
  const todayStr = new Date(now).toISOString().split('T')[0];

  if (
    cachedFxRate &&
    cachedFxRate.date === todayStr &&
    now - cachedFxRate.fetchedAtMs < FX_CACHE_TTL_MS &&
    cachedFxRate.isLive
  ) {
    return cachedFxRate;
  }

  // Primary free no-key API: open.er-api.com
  try {
    const data = await fetchJsonWithTimeout('https://open.er-api.com/v6/latest/USD', 4000);
    const rate = Number(data?.rates?.INR);
    if (Number.isFinite(rate) && rate > 10 && rate < 500) {
      const rounded = Math.round(rate * 10000) / 10000;
      cachedFxRate = {
        base: 'USD',
        target: 'INR',
        rate: rounded,
        date: todayStr,
        updatedAt: new Date(now).toISOString(),
        fetchedAtMs: now,
        source: 'ExchangeRate-API',
        isLive: true,
      };
      return cachedFxRate;
    }
  } catch {
    // Try secondary provider
  }

  // Secondary free no-key API: Frankfurter (ECB reference rates)
  try {
    const data = await fetchJsonWithTimeout('https://api.frankfurter.app/latest?from=USD&to=INR', 4000);
    const rate = Number(data?.rates?.INR);
    if (Number.isFinite(rate) && rate > 10 && rate < 500) {
      const rounded = Math.round(rate * 10000) / 10000;
      cachedFxRate = {
        base: 'USD',
        target: 'INR',
        rate: rounded,
        date: typeof data?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : todayStr,
        updatedAt: new Date(now).toISOString(),
        fetchedAtMs: now,
        source: 'Frankfurter (ECB)',
        isLive: true,
      };
      return cachedFxRate;
    }
  } catch {
    // Fallback below
  }

  if (cachedFxRate) {
    return cachedFxRate;
  }

  cachedFxRate = {
    base: 'USD',
    target: 'INR',
    rate: 85,
    date: todayStr,
    updatedAt: new Date(now).toISOString(),
    fetchedAtMs: now,
    source: 'Baseline Reference',
    isLive: false,
  };
  return cachedFxRate;
}

app.get('/api/exchange-rate', apiRateLimiter, async (_req, res) => {
  const fx = await resolveDailyUsdToInrRate();
  res.json({
    success: true,
    base: fx.base,
    target: fx.target,
    rate: fx.rate,
    date: fx.date,
    updatedAt: fx.updatedAt,
    source: fx.source,
    isLive: fx.isLive,
  });
});

// Lazy-initialized Gemini instance (server-side key only)
let aiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  if (!process.env.GEMINI_API_KEY) {
    return null;
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

// Account Aggregator Provider & Router (authenticated via Firebase Bearer ID tokens + SQLite DB)
const aaRouter = createAARouter(defaultVerifyFirebaseToken);

// Health check endpoint (never exposes secrets)
app.get('/api/health', (_req, res) => {
  const aaStatus = (aaRouter as any).aaProviderStatus?.() || {
    provider: 'setu',
    configured: Boolean(
      process.env.SETU_CLIENT_ID &&
        process.env.SETU_CLIENT_SECRET &&
        process.env.SETU_PRODUCT_INSTANCE_ID
    ),
  };
  res.json({
    status: 'ok',
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    aaProvider: aaStatus.provider,
    aaConfigured: aaStatus.configured,
  });
});

// Authentication & Identity Verification Routes
app.use('/api/auth', createAuthRouter());

// Account Aggregator (FIU) Routes
app.use('/api/aa', aaRouter);

// Helper: Reject requests attempting to transmit raw transaction lists to AI summary routes
function rejectRawTransactionsPayload(body: any, res: Response): boolean {
  if (
    Array.isArray(body?.transactions) ||
    Array.isArray(body?.context?.transactions) ||
    Array.isArray(body?.rawTransactions)
  ) {
    res.status(400).json({
      success: false,
      message: 'Raw transactions are not accepted by AI endpoints. Send summarized category totals and trends only.',
    });
    return true;
  }
  return false;
}

function summarizeCategoryTotalsForPrompt(rawTotals: unknown, currencySymbol: string): string {
  if (!Array.isArray(rawTotals) || rawTotals.length === 0) return 'No category totals provided';
  return rawTotals
    .slice(0, 12)
    .map((item: any) => {
      const cat = sanitizeText(item?.category, 40) || 'Other';
      const spent = sanitizeNumber(item?.spent, 0);
      const limit = sanitizeNumber(item?.limit, 0);
      return `${cat}: ${currencySymbol}${spent} / ${currencySymbol}${limit}`;
    })
    .join('; ');
}

function summarizeTrendForPrompt(rawTrend: unknown, currencySymbol: string): string {
  if (!Array.isArray(rawTrend) || rawTrend.length === 0) return 'Stable';
  return rawTrend
    .slice(0, 6)
    .map((w: any) => {
      const label = sanitizeText(w?.weekLabel, 20) || 'Week';
      const spent = sanitizeNumber(w?.spent, 0);
      return `${label}: ${currencySymbol}${spent}`;
    })
    .join(', ');
}

// Monthly Review AI Insight Endpoint (Summarized Dataset Only)
app.post('/api/ai/advisor', aiRateLimiter, async (req, res) => {
  try {
    if (rejectRawTransactionsPayload(req.body, res)) return;

    const currency = req.body?.currency === 'USD' ? 'USD' : 'INR';
    const monthlyIncome = sanitizeNumber(req.body?.monthlyIncome, 0);
    const monthlySpent = sanitizeNumber(req.body?.monthlySpent, 0);
    const savingsRate = sanitizeNumber(req.body?.savingsRate, 0, 0, 100);
    const exceededCategories = Array.isArray(req.body?.exceededCategories)
      ? req.body.exceededCategories.slice(0, 10).map((c: unknown) => sanitizeText(c, 40)).filter(Boolean)
      : [];
    const topExpenseCategory = sanitizeText(req.body?.topExpenseCategory, 50) || 'General';
    const trendDirection = sanitizeText(req.body?.trendDirection, 20) || 'stable';

    const gemini = getGeminiClient();
    if (!gemini) {
      return res.status(503).json({
        success: false,
        code: 'AI_UNAVAILABLE',
        message: 'Insights unavailable right now because the AI service is not configured on this server.',
      });
    }

    const currencySymbol = currency === 'USD' ? '$' : '₹';
    const categorySummary = summarizeCategoryTotalsForPrompt(req.body?.categoryTotals, currencySymbol);
    const weeklyTrendSummary = summarizeTrendForPrompt(req.body?.weeklyTrend, currencySymbol);

    const prompt = `You are a friendly personal finance advisor for BudgetPal.
Use plain, simple English without emojis.

Summarized monthly metrics (no raw transactions):
- Currency: ${currency} (${currencySymbol})
- Monthly Income: ${currencySymbol}${monthlyIncome}
- Monthly Spent: ${currencySymbol}${monthlySpent}
- Savings Rate: ${savingsRate}%
- Spending Trend: ${trendDirection} (${weeklyTrendSummary})
- Exceeded Categories: ${exceededCategories.length > 0 ? exceededCategories.join(', ') : 'None'}
- Top Category: ${topExpenseCategory}
- Category Totals: ${categorySummary}

Give 3 practical budgeting tips in everyday English.
Return ONLY valid JSON:
{
  "greeting": "Short 1-sentence opening greeting",
  "summaryHeadline": "1-sentence summary of their spending and savings health",
  "tips": [
    { "title": "Short 3-word title", "description": "1-2 simple sentences of practical budgeting advice" },
    { "title": "Short 3-word title", "description": "1-2 simple sentences of practical budgeting advice" },
    { "title": "Short 3-word title", "description": "1-2 simple sentences of practical budgeting advice" }
  ],
  "cheer": "Short encouraging closing sentence"
}`;

    const response = await gemini.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const text = response.text?.trim() || '';
    if (!text) {
      return res.status(502).json({
        success: false,
        message: 'The AI service returned an empty summary. Please try again.',
      });
    }

    const parsed = JSON.parse(text);
    const safeTips = Array.isArray(parsed.tips)
      ? parsed.tips.slice(0, 5).map((t: any) => ({
          title: sanitizeText(t?.title, 80),
          description: sanitizeText(t?.description, 320),
        }))
      : [];

    return res.json({
      success: true,
      data: {
        greeting: sanitizeText(parsed.greeting, 200),
        summaryHeadline: sanitizeText(parsed.summaryHeadline, 260),
        tips: safeTips,
        cheer: sanitizeText(parsed.cheer, 200),
      },
      aiPowered: true,
    });
  } catch (error: any) {
    console.error('Error in /api/ai/advisor:', error);
    return res.status(502).json({
      success: false,
      message: 'Unable to generate your monthly review right now. Please try again shortly.',
    });
  }
});

// Interactive Ask Endpoint (Summarized Dataset Context Only)
app.post('/api/ai/chat', aiRateLimiter, async (req, res) => {
  try {
    if (rejectRawTransactionsPayload(req.body, res)) return;

    const message = sanitizeText(req.body?.message, 600);
    if (!message) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a question (up to 600 characters).',
      });
    }

    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const context = req.body?.context && typeof req.body.context === 'object' ? req.body.context : {};

    const gemini = getGeminiClient();
    if (!gemini) {
      return res.status(503).json({
        success: false,
        code: 'AI_UNAVAILABLE',
        message: 'Insights unavailable right now because the AI service is not configured on this server.',
      });
    }

    const currency = context.currency === 'USD' ? 'USD' : 'INR';
    const currencySymbol = currency === 'USD' ? '$' : '₹';
    const monthlyIncome = sanitizeNumber(context.monthlyIncome, 0);
    const monthlySpent = sanitizeNumber(context.monthlySpent, 0);
    const savingsRate = sanitizeNumber(context.savingsRate, 0, 0, 100);
    const exceededCategories = Array.isArray(context.exceededCategories)
      ? context.exceededCategories.slice(0, 10).map((c: unknown) => sanitizeText(c, 40)).filter(Boolean)
      : [];
    const topExpenseCategory = sanitizeText(context.topExpenseCategory, 50) || 'General';
    const trendDirection = sanitizeText(context.trendDirection, 20) || 'stable';
    const categorySummary = summarizeCategoryTotalsForPrompt(context.categoryTotals, currencySymbol);
    const weeklyTrendSummary = summarizeTrendForPrompt(context.weeklyTrend, currencySymbol);
    const milestones = Array.isArray(context.milestoneTargets)
      ? context.milestoneTargets.slice(0, 6).map((m: any) => {
          const title = sanitizeText(m?.title, 60);
          const yrs = sanitizeNumber(m?.targetYears, 1, 1, 60);
          return `${title} (Year ${yrs})`;
        })
      : [];

    const systemInstruction = `You are a helpful, practical personal finance guide for BudgetPal.
Use simple, plain everyday English without emojis.
Primary currency is Indian Rupee (INR - ₹), with USD ($) as secondary when selected.

Ground advice strictly in the user's summarized monthly metrics (no raw transactions):
- Currency: ${currency} (${currencySymbol})
- Monthly Income: ${currencySymbol}${monthlyIncome.toLocaleString()}
- Monthly Spent: ${currencySymbol}${monthlySpent.toLocaleString()}
- Savings Rate: ${savingsRate}%
- Spending Trend: ${trendDirection} (${weeklyTrendSummary})
- Category Totals: ${categorySummary}
- Over-limit Categories: ${exceededCategories.length > 0 ? exceededCategories.join(', ') : 'None'}
- Top Expense Category: ${topExpenseCategory}
- Life Milestones: ${milestones.join(', ') || 'General Wealth Building'}

Provide clear, practical steps in plain text.`;

    const conversationContents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];

    for (const h of history.slice(-6)) {
      if ((h?.role === 'user' || h?.role === 'model') && typeof h?.text === 'string') {
        const cleanTurn = sanitizeText(h.text, 600);
        if (cleanTurn) {
          conversationContents.push({
            role: h.role,
            parts: [{ text: cleanTurn }],
          });
        }
      }
    }

    conversationContents.push({
      role: 'user',
      parts: [{ text: message }],
    });

    const response = await gemini.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: conversationContents,
      config: {
        systemInstruction,
      },
    });

    const reply = response.text?.trim() || '';
    if (!reply) {
      return res.status(502).json({
        success: false,
        message: 'The AI service did not return an answer. Please try again.',
      });
    }

    return res.json({
      success: true,
      reply,
      aiPowered: true,
    });
  } catch (err: any) {
    console.error('Error in /api/ai/chat:', err);
    return res.status(502).json({
      success: false,
      message: 'Unable to reach the AI advisor right now. Please try again shortly.',
    });
  }
});

function isHtmlNavigationRequest(req: Request): boolean {
  if (req.method !== 'GET') return false;
  if (req.path.startsWith('/api') || req.path.startsWith('/@') || req.path.startsWith('/src') || req.path.startsWith('/node_modules')) {
    return false;
  }
  if (req.path.includes('.')) return false;
  const accept = req.headers.accept || '';
  return accept.includes('text/html') || accept.includes('*/*');
}

// Vite middleware & Static SPA handling
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get('*', async (req, res, next) => {
      if (!isHtmlNavigationRequest(req)) return next();
      try {
        const templatePath = path.resolve(process.cwd(), 'index.html');
        const rawTemplate = fs.readFileSync(templatePath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const { html, robotsContent } = injectSeoIntoHtml(transformed, req);
        res.setHeader('Content-Type', 'text/html');
        res.setHeader('X-Robots-Tag', robotsContent);
        return res.status(200).send(html);
      } catch (e) {
        return next(e);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        index: false,
        maxAge: '1y',
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      const distIndex = path.join(distPath, 'index.html');
      const rawHtml = fs.readFileSync(distIndex, 'utf-8');
      const { html, robotsContent } = injectSeoIntoHtml(rawHtml, req);
      res.setHeader('Content-Type', 'text/html');
      res.setHeader('X-Robots-Tag', robotsContent);
      res.send(html);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    process.stdout.write(`BudgetPal server running on port ${PORT}\n`);
  });
}

startServer();
