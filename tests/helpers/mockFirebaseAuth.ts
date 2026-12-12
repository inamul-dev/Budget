import { Page, Route } from '@playwright/test';

export interface MockFirebaseUserRecord {
  uid: string;
  email: string;
  password: string;
  displayName: string;
  emailVerified: boolean;
  provider: 'email' | 'google';
}

export interface MockFirebaseController {
  users: Map<string, MockFirebaseUserRecord>;
  sentResetEmails: string[];
  sentVerificationEmails: string[];
  setForceNetworkError: (enabled: boolean) => void;
}

function toBase64Url(obj: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
}

function buildMockIdToken(user: MockFirebaseUserRecord, expOffsetSec = 3600): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = toBase64Url({ alg: 'RS256', typ: 'JWT', kid: 'mock-key-1' });
  const payload = toBase64Url({
    iss: 'https://securetoken.google.com/marklar-xray-j14dk',
    aud: 'marklar-xray-j14dk',
    auth_time: nowSec,
    user_id: user.uid,
    sub: user.uid,
    iat: nowSec,
    exp: nowSec + expOffsetSec,
    email: user.email,
    email_verified: user.emailVerified,
    name: user.displayName,
    firebase: {
      identities: { email: [user.email] },
      sign_in_provider: user.provider === 'google' ? 'google.com' : 'password',
    },
  });
  return `${header}.${payload}.mock-signature`;
}

function decodeMockJwtPayload(token: string): Record<string, any> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const raw = Buffer.from(parts[1], 'base64url').toString('utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function installMockFirebaseAuth(
  page: Page,
  seedUsers: Array<Partial<MockFirebaseUserRecord> & { email: string; password: string }> = []
): Promise<MockFirebaseController> {
  const users = new Map<string, MockFirebaseUserRecord>();
  const usersByUid = new Map<string, MockFirebaseUserRecord>();
  const sentResetEmails: string[] = [];
  const sentVerificationEmails: string[] = [];
  let forceNetworkError = false;
  let seq = 1;

  for (const seed of seedUsers) {
    const email = seed.email.toLowerCase();
    const record: MockFirebaseUserRecord = {
      uid: seed.uid || `mock-uid-${seq++}`,
      email,
      password: seed.password,
      displayName: seed.displayName || email.split('@')[0],
      emailVerified: seed.emailVerified ?? true,
      provider: seed.provider || 'email',
    };
    users.set(email, record);
    usersByUid.set(record.uid, record);
  }

  const firebaseError = (route: Route, message: string, code = 400) =>
    route.fulfill({
      status: code,
      contentType: 'application/json',
      body: JSON.stringify({
        error: {
          code,
          message,
          errors: [{ message, domain: 'global', reason: 'invalid' }],
        },
      }),
    });

  await page.route('https://identitytoolkit.googleapis.com/**', async (route) => {
    if (forceNetworkError) {
      await route.abort('failed');
      return;
    }

    const req = route.request();
    const url = req.url();
    const body = req.postDataJSON?.() || {};

    if (url.includes('accounts:signUp')) {
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!email) return firebaseError(route, 'INVALID_EMAIL');
      if (users.has(email)) return firebaseError(route, 'EMAIL_EXISTS');
      if (password.length < 6) return firebaseError(route, 'WEAK_PASSWORD : Password should be at least 6 characters');

      const record: MockFirebaseUserRecord = {
        uid: `mock-uid-${seq++}`,
        email,
        password,
        displayName: String(body.displayName || email.split('@')[0]),
        emailVerified: false,
        provider: 'email',
      };
      users.set(email, record);
      usersByUid.set(record.uid, record);

      const idToken = buildMockIdToken(record);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'identitytoolkit#SignupNewUserResponse',
          idToken,
          email: record.email,
          refreshToken: `mock-refresh:${record.uid}`,
          expiresIn: '3600',
          localId: record.uid,
        }),
      });
    }

    if (url.includes('accounts:signInWithPassword')) {
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const record = users.get(email);
      if (!record || record.password !== password) {
        return firebaseError(route, 'INVALID_LOGIN_CREDENTIALS');
      }

      const idToken = buildMockIdToken(record);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'identitytoolkit#VerifyPasswordResponse',
          localId: record.uid,
          email: record.email,
          displayName: record.displayName,
          idToken,
          registered: true,
          refreshToken: `mock-refresh:${record.uid}`,
          expiresIn: '3600',
        }),
      });
    }

    if (url.includes('accounts:lookup')) {
      const idToken = String(body.idToken || '');
      const claims = decodeMockJwtPayload(idToken);
      const record = claims?.sub ? usersByUid.get(claims.sub) : undefined;
      if (!record) {
        return firebaseError(route, 'INVALID_ID_TOKEN');
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'identitytoolkit#GetAccountInfoResponse',
          users: [
            {
              localId: record.uid,
              email: record.email,
              displayName: record.displayName,
              emailVerified: record.emailVerified,
              passwordHash: 'UkVEQUNURUQ=',
              providerUserInfo: [
                {
                  providerId: record.provider === 'google' ? 'google.com' : 'password',
                  displayName: record.displayName,
                  federatedId: record.email,
                  email: record.email,
                  rawId: record.email,
                },
              ],
              validSince: String(Math.floor(Date.now() / 1000) - 60),
              lastLoginAt: String(Date.now()),
              createdAt: String(Date.now() - 10000),
            },
          ],
        }),
      });
    }

    if (url.includes('accounts:update')) {
      const idToken = String(body.idToken || '');
      const claims = decodeMockJwtPayload(idToken);
      const record = claims?.sub ? usersByUid.get(claims.sub) : undefined;
      if (!record) {
        return firebaseError(route, 'INVALID_ID_TOKEN');
      }

      if (typeof body.displayName === 'string' && body.displayName.trim()) {
        record.displayName = body.displayName.trim();
      }
      if (typeof body.email === 'string' && body.email.trim()) {
        const nextEmail = body.email.trim().toLowerCase();
        if (nextEmail !== record.email && users.has(nextEmail)) {
          return firebaseError(route, 'EMAIL_EXISTS');
        }
        users.delete(record.email);
        record.email = nextEmail;
        users.set(nextEmail, record);
      }
      if (typeof body.password === 'string' && body.password) {
        record.password = body.password;
      }

      const nextIdToken = buildMockIdToken(record);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'identitytoolkit#SetAccountInfoResponse',
          localId: record.uid,
          email: record.email,
          displayName: record.displayName,
          idToken: nextIdToken,
          refreshToken: `mock-refresh:${record.uid}`,
          expiresIn: '3600',
          providerUserInfo: [
            {
              providerId: 'password',
              displayName: record.displayName,
              federatedId: record.email,
              email: record.email,
            },
          ],
        }),
      });
    }

    if (url.includes('accounts:sendOobCode')) {
      const requestType = String(body.requestType || '');
      let email = String(body.email || '').trim().toLowerCase();
      if (!email && body.idToken) {
        const claims = decodeMockJwtPayload(String(body.idToken));
        email = String(claims?.email || '').toLowerCase();
      }
      if (requestType === 'PASSWORD_RESET') {
        sentResetEmails.push(email);
      } else if (requestType === 'VERIFY_EMAIL') {
        sentVerificationEmails.push(email);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'identitytoolkit#GetOobConfirmationCodeResponse',
          email,
        }),
      });
    }

    if (url.includes('accounts:delete')) {
      const idToken = String(body.idToken || '');
      const claims = decodeMockJwtPayload(idToken);
      const record = claims?.sub ? usersByUid.get(claims.sub) : undefined;
      if (!record) {
        return firebaseError(route, 'INVALID_ID_TOKEN');
      }
      users.delete(record.email);
      usersByUid.delete(record.uid);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'identitytoolkit#DeleteAccountResponse',
        }),
      });
    }

    return firebaseError(route, 'UNSUPPORTED_MOCK_OPERATION');
  });

  await page.route('https://securetoken.googleapis.com/**', async (route) => {
    if (forceNetworkError) {
      await route.abort('failed');
      return;
    }
    const postText = route.request().postData() || '';
    const params = new URLSearchParams(postText);
    const refreshToken = params.get('refresh_token') || '';
    const uid = refreshToken.replace(/^mock-refresh:/, '');
    const record = usersByUid.get(uid);
    if (!record) {
      return route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 400, message: 'INVALID_REFRESH_TOKEN' } }),
      });
    }
    const nextToken = buildMockIdToken(record);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: nextToken,
        expires_in: '3600',
        token_type: 'Bearer',
        refresh_token: `mock-refresh:${record.uid}`,
        id_token: nextToken,
        user_id: record.uid,
        project_id: 'marklar-xray-j14dk',
      }),
    });
  });

  // Intercept our app's server-side Firebase Admin verify-session / session endpoints for mock JWTs
  await page.route('**/api/auth/verify-session', async (route) => {
    if (forceNetworkError) {
      await route.abort('failed');
      return;
    }
    const req = route.request();
    const authHeader = req.headers()['authorization'] || '';
    const body = req.postDataJSON?.() || {};
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : String(body.idToken || '').trim();
    const claims = decodeMockJwtPayload(token);

    if (!claims?.sub || !claims?.email || (claims.exp && claims.exp * 1000 < Date.now())) {
      return route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          code: 'INVALID_PROVIDER_TOKEN',
          message: 'Your session could not be verified or has expired. Please log in again.',
        }),
      });
    }

    const record = usersByUid.get(claims.sub);
    const email = record?.email || String(claims.email).toLowerCase();
    const displayName = record?.displayName || claims.name || email.split('@')[0];

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        user: {
          id: claims.sub,
          name: displayName,
          email,
          provider:
            claims.firebase?.sign_in_provider === 'google.com' ? 'google' : 'email',
          joinedDate: new Date().toISOString().slice(0, 10),
          emailVerified: Boolean(claims.email_verified),
        },
      }),
    });
  });

  await page.route('**/api/auth/session', async (route) => {
    const authHeader = route.request().headers()['authorization'] || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const claims = decodeMockJwtPayload(token);
    if (!claims?.sub || !claims?.email || (claims.exp && claims.exp * 1000 < Date.now())) {
      return route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ authenticated: false, code: 'SESSION_EXPIRED' }),
      });
    }
    const record = usersByUid.get(claims.sub);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        authenticated: true,
        user: {
          id: claims.sub,
          name: record?.displayName || claims.name || 'BudgetPal User',
          email: record?.email || String(claims.email).toLowerCase(),
          provider:
            claims.firebase?.sign_in_provider === 'google.com' ? 'google' : 'email',
          joinedDate: new Date().toISOString().slice(0, 10),
          emailVerified: Boolean(claims.email_verified),
        },
      }),
    });
  });

  await page.route('**/api/exchange-rate', async (route) => {
    const todayStr = new Date().toISOString().split('T')[0];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        base: 'USD',
        target: 'INR',
        rate: 85,
        date: todayStr,
        updatedAt: new Date().toISOString(),
        source: 'ExchangeRate-API',
        isLive: true,
        cached: false,
      }),
    });
  });

  return {
    users,
    sentResetEmails,
    sentVerificationEmails,
    setForceNetworkError: (enabled: boolean) => {
      forceNetworkError = enabled;
    },
  };
}
