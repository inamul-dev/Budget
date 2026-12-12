import fs from 'node:fs';
import path from 'node:path';
import express, { Request, Response, NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface VerifiedAuthUser {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  provider: 'email' | 'google';
  joinedDate: string;
  emailVerified: boolean;
}

export interface DecodedFirebaseClaims {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
  signInProvider?: string;
}

export interface AuthServiceOptions {
  verifyFirebaseToken?: (idToken: string) => Promise<DecodedFirebaseClaims>;
}

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const HTML_TAG_RE = /<\/?[^>]+(>|$)/g;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeText(val: unknown, maxLen = 120): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeEmail(val: unknown): string {
  return sanitizeText(val, 120).toLowerCase();
}

function loadFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const projectId = typeof raw?.projectId === 'string' ? raw.projectId.trim() : '';
    if (!projectId || projectId === 'remixed-project-id') return null;
    return projectId;
  } catch {
    return null;
  }
}

export async function defaultVerifyFirebaseToken(idToken: string): Promise<DecodedFirebaseClaims> {
  const projectId = loadFirebaseProjectId();
  if (!projectId) {
    throw new Error('Firebase project is not configured.');
  }

  const adminApp = getApps().length ? getApp() : initializeApp({ projectId });
  const decoded = await getAuth(adminApp).verifyIdToken(idToken);

  if (!decoded?.uid || typeof decoded.email !== 'string' || !decoded.email) {
    throw new Error('Identity token is missing required account claims.');
  }

  const signInProvider =
    typeof decoded.firebase?.sign_in_provider === 'string'
      ? decoded.firebase.sign_in_provider
      : 'password';

  return {
    uid: decoded.uid,
    email: decoded.email.toLowerCase(),
    emailVerified: Boolean(decoded.email_verified),
    name: typeof decoded.name === 'string' ? decoded.name : undefined,
    picture: typeof decoded.picture === 'string' ? decoded.picture : undefined,
    signInProvider,
  };
}

function createAuthRateLimiter(windowMs: number, maxRequests: number, label: string) {
  const hitsByIp = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.ip ||
      'unknown';
    const now = Date.now();
    const windowStart = now - windowMs;
    const timestamps = (hitsByIp.get(ip) || []).filter((t) => t > windowStart);

    if (timestamps.length >= maxRequests) {
      const oldest = timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        message: `Too many ${label} requests. Please wait ${retryAfterSec} seconds and try again.`,
      });
    }

    timestamps.push(now);
    hitsByIp.set(ip, timestamps);
    next();
  };
}

function extractBearerOrBodyToken(req: Request): string {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (typeof req.body?.idToken === 'string') {
    return req.body.idToken.trim();
  }
  return '';
}

function mapClaimsToUser(claims: DecodedFirebaseClaims): VerifiedAuthUser {
  const verifiedEmail = sanitizeEmail(claims.email);
  const provider: 'email' | 'google' =
    claims.signInProvider === 'google.com' ? 'google' : 'email';
  const fallbackName = sanitizeText(verifiedEmail.split('@')[0], 80) || 'BudgetPal User';
  const displayName =
    sanitizeText(claims.name, 80) ||
    fallbackName.charAt(0).toUpperCase() + fallbackName.slice(1);
  const safeAvatar =
    typeof claims.picture === 'string' && /^https:\/\//i.test(claims.picture)
      ? claims.picture.slice(0, 300)
      : undefined;

  return {
    id: sanitizeText(claims.uid, 80),
    name: displayName,
    email: verifiedEmail,
    avatar: safeAvatar,
    provider,
    joinedDate: new Date().toISOString().slice(0, 10),
    emailVerified: Boolean(claims.emailVerified),
  };
}

export function createAuthRouter(options: AuthServiceOptions = {}) {
  const router = express.Router();
  const verifyFirebaseToken = options.verifyFirebaseToken || defaultVerifyFirebaseToken;
  const authLimiter = createAuthRateLimiter(60_000, 60, 'authentication');

  // Verify a Firebase ID token and return trusted server-verified user claims
  router.post('/verify-session', authLimiter, async (req: Request, res: Response) => {
    const idToken = extractBearerOrBodyToken(req);
    if (!idToken || idToken.length < 20) {
      return res.status(401).json({
        success: false,
        code: 'MISSING_PROVIDER_TOKEN',
        message: 'A valid authentication token is required.',
      });
    }

    try {
      const claims = await verifyFirebaseToken(idToken);
      const verifiedEmail = sanitizeEmail(claims.email);
      if (!verifiedEmail || !EMAIL_RE.test(verifiedEmail)) {
        return res.status(401).json({
          success: false,
          code: 'INVALID_PROVIDER_CLAIMS',
          message: 'Verified identity token did not include a valid email address.',
        });
      }

      const user = mapClaimsToUser(claims);
      return res.json({
        success: true,
        user,
      });
    } catch {
      return res.status(401).json({
        success: false,
        code: 'INVALID_PROVIDER_TOKEN',
        message: 'Your session could not be verified or has expired. Please log in again.',
      });
    }
  });

  // Check active session via Bearer Firebase ID token
  router.get('/session', authLimiter, async (req: Request, res: Response) => {
    const idToken = extractBearerOrBodyToken(req);
    if (!idToken || idToken.length < 20) {
      return res.status(401).json({
        authenticated: false,
        code: 'SESSION_EXPIRED',
        message: 'Session is missing, expired, or signed out.',
      });
    }

    try {
      const claims = await verifyFirebaseToken(idToken);
      const user = mapClaimsToUser(claims);
      return res.json({
        authenticated: true,
        user,
      });
    } catch {
      return res.status(401).json({
        authenticated: false,
        code: 'SESSION_EXPIRED',
        message: 'Your session has expired. Please log in again.',
      });
    }
  });

  // Sign out acknowledgment
  router.post('/signout', (_req: Request, res: Response) => {
    return res.json({ success: true });
  });

  return router;
}
