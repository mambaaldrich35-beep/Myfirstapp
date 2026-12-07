import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import db, { initDatabase, hashPassword, verifyPassword } from './src/server/db.ts';
import { generateEcoBotReply, generateEcoBotReplyStream } from './src/server/ai.ts';

initDatabase();

const app = express();
app.use(express.json({ limit: '10mb' }));

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface AuthPayload {
  userId: number;
  roleSlug: string;
  exp: number;
}

interface AuthedRequest extends Request {
  auth?: AuthPayload;
}

function signToken(userId: number, roleSlug: string): string {
  const payload: AuthPayload = {
    userId,
    roleSlug,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): AuthPayload | null {
  try {
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AuthPayload;
    if (!payload.userId || !payload.roleSlug || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    const payload = verifyToken(token);
    if (payload) {
      req.auth = payload;
    }
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const payload = verifyToken(header.slice(7).trim());
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  req.auth = payload;
  next();
}

function requireRoles(...allowed: string[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth || !allowed.includes(req.auth.roleSlug)) {
      res.status(403).json({ error: 'Insufficient permissions for this action.' });
      return;
    }
    next();
  };
}

// Simple in-memory rate limiter for AI chat endpoint
const aiRateLimit = new Map<number, { count: number; resetAt: number }>();
function checkAiRateLimit(userId: number): boolean {
  const now = Date.now();
  const entry = aiRateLimit.get(userId);
  if (!entry || now > entry.resetAt) {
    aiRateLimit.set(userId, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 20) {
    return false;
  }
  entry.count += 1;
  return true;
}

function getUserFullProfile(userId: number) {
  const user = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.phone_number, u.role_id, r.name as role_name, r.slug as role_slug,
           u.municipality_id, m.name as municipality_name, u.barangay_id, b.name as barangay_name,
           u.address, u.avatar_url, u.status, u.created_at
    FROM users u
    JOIN roles r ON u.role_id = r.id
    LEFT JOIN municipalities m ON u.municipality_id = m.id
    LEFT JOIN barangays b ON u.barangay_id = b.id
    WHERE u.id = ?
  `).get(userId) as Record<string, unknown> | undefined;

  if (!user) return null;

  const totalReports = (db.prepare('SELECT COUNT(*) as c FROM garbage_reports WHERE user_id = ?').get(userId) as { c: number }).c;
  const joinedEvents = (db.prepare("SELECT COUNT(*) as c FROM event_participants WHERE user_id = ? AND status = 'Joined'").get(userId) as { c: number }).c;
  const earnedBadges = (db.prepare('SELECT COUNT(*) as c FROM user_badges WHERE user_id = ?').get(userId) as { c: number }).c;
  const unreadNotifications = (db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(userId) as { c: number }).c;

  return {
    ...user,
    stats: {
      totalReports,
      joinedEvents,
      earnedBadges,
      unreadNotifications,
    },
  };
}

// ==================== AUTH ROUTES ====================

app.get('/api/auth/admin-status', (_req, res) => {
  const admin = db.prepare(`
    SELECT u.id, u.password_hash FROM users u
    JOIN roles r ON u.role_id = r.id
    WHERE r.slug = 'admin'
    LIMIT 1
  `).get() as { id: number; password_hash: string } | undefined;

  const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  const claimed = Boolean(admin && admin.password_hash && admin.password_hash.length > 0);
  res.json({ claimed, hasEnvPasscode });
});

app.post('/api/auth/claim-admin', (req, res) => {
  const { password, fullName } = req.body as { password?: string; fullName?: string };
  if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
    res.status(403).json({ error: 'Admin passcode is managed via environment configuration.' });
    return;
  }
  if (!password || password.length < 6) {
    res.status(400).json({ error: 'Please choose an admin password of at least 6 characters.' });
    return;
  }

  const admin = db.prepare(`
    SELECT u.id, u.password_hash, r.slug as role_slug FROM users u
    JOIN roles r ON u.role_id = r.id
    WHERE r.slug = 'admin'
    LIMIT 1
  `).get() as { id: number; password_hash: string; role_slug: string } | undefined;

  if (!admin) {
    res.status(404).json({ error: 'Administrator record not found.' });
    return;
  }
  if (admin.password_hash && admin.password_hash.length > 0) {
    res.status(409).json({ error: 'Administrator password has already been claimed. Please sign in.' });
    return;
  }

  const hashed = hashPassword(password);
  const nameToSet = fullName && fullName.trim() ? fullName.trim() : 'Provincial Admin';
  db.prepare('UPDATE users SET password_hash = ?, full_name = ? WHERE id = ?').run(hashed, nameToSet, admin.id);
  db.prepare('INSERT INTO audit_logs (user_id, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?)').run(
    admin.id,
    'ADMIN_CLAIMED',
    'user',
    admin.id,
    'Initial administrator credentials configured.'
  );

  const token = signToken(admin.id, 'admin');
  res.json({ token, user: getUserFullProfile(admin.id) });
});

app.post('/api/auth/demo-citizen', (_req, res) => {
  const maria = db.prepare(`
    SELECT u.id, r.slug as role_slug FROM users u
    JOIN roles r ON u.role_id = r.id
    WHERE u.email = 'maria@ecohubmindoro.ph' AND r.slug = 'community_member'
    LIMIT 1
  `).get() as { id: number; role_slug: string } | undefined;

  if (!maria) {
    res.status(404).json({ error: 'Demo citizen account not found.' });
    return;
  }
  const token = signToken(maria.id, maria.role_slug);
  res.json({ token, user: getUserFullProfile(maria.id) });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const user = db.prepare(`
    SELECT u.id, u.password_hash, u.status, r.slug as role_slug
    FROM users u
    JOIN roles r ON u.role_id = r.id
    WHERE lower(u.email) = lower(?)
    LIMIT 1
  `).get(email.trim()) as { id: number; password_hash: string; status: string; role_slug: string } | undefined;

  if (!user) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (user.status !== 'Active') {
    res.status(403).json({ error: 'This account is currently suspended.' });
    return;
  }

  let valid = false;
  if (user.role_slug === 'admin' && process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
    valid = password === process.env.ADMIN_PASSCODE;
  }
  if (!valid && user.password_hash) {
    valid = verifyPassword(password, user.password_hash);
  }

  if (!valid) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = signToken(user.id, user.role_slug);
  res.json({ token, user: getUserFullProfile(user.id) });
});

app.post('/api/auth/register', (req, res) => {
  const {
    fullName,
    email,
    phoneNumber,
    password,
    municipalityId,
    barangayId,
    address,
    avatarUrl,
    roleSlug,
  } = req.body as {
    fullName?: string;
    email?: string;
    phoneNumber?: string;
    password?: string;
    municipalityId?: number;
    barangayId?: number;
    address?: string;
    avatarUrl?: string;
    roleSlug?: string;
  };

  if (!fullName?.trim() || !email?.trim() || !phoneNumber?.trim() || !password || password.length < 6) {
    res.status(400).json({ error: 'Please complete all required fields (password minimum 6 characters).' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(email.trim());
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  // Only allow non-admin roles on public self-registration
  const allowedPublicRoles = ['community_member', 'barangay_staff', 'garbage_collector'];
  const targetSlug = roleSlug && allowedPublicRoles.includes(roleSlug) ? roleSlug : 'community_member';
  const roleRow = db.prepare('SELECT id, slug FROM roles WHERE slug = ?').get(targetSlug) as { id: number; slug: string };

  const mId = municipalityId ? Number(municipalityId) : 1;
  const bId = barangayId ? Number(barangayId) : null;

  const safeAvatar = avatarUrl && (avatarUrl.startsWith('data:image/') || avatarUrl.startsWith('/src/assets/')) ? avatarUrl : '';

  const result = db.prepare(`
    INSERT INTO users (full_name, email, phone_number, password_hash, role_id, municipality_id, barangay_id, address, avatar_url, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
  `).run(fullName.trim(), email.trim().toLowerCase(), phoneNumber.trim(), hashPassword(password), roleRow.id, mId, bId, (address || '').trim(), safeAvatar);

  const newUserId = Number(result.lastInsertRowid);

  // Welcome notification & initial EcoBot conversation
  db.prepare(`
    INSERT INTO notifications (user_id, type, title, message)
    VALUES (?, 'Environmental Announcement', 'Welcome to EcoHub Mindoro', 'Thank you for joining Together for a Cleaner and Greener Mindoro!')
  `).run(newUserId);

  const convId = Number(db.prepare('INSERT INTO ai_conversations (user_id, title) VALUES (?, ?)').run(newUserId, 'EcoBot Assistant').lastInsertRowid);
  db.prepare('INSERT INTO ai_messages (conversation_id, role, content) VALUES (?, ?, ?)').run(
    convId,
    'assistant',
    "Hello! I'm EcoBot, your EcoHub AI Assistant. 🌿\n\nI'm here to help you keep Mindoro clean and green. Ask me anything about waste management, recycling, garbage collection, or environmental protection!"
  );

  const token = signToken(newUserId, roleRow.slug);
  res.status(201).json({ token, user: getUserFullProfile(newUserId) });
});

// ==================== GOOGLE & FACEBOOK OAUTH ====================

type OAuthProvider = 'google' | 'facebook';

interface OAuthStatePayload {
  provider: OAuthProvider;
  nonce: string;
  exp: number;
}

const oauthExchangeCodes = new Map<string, { userId: number; roleSlug: string; exp: number }>();

function getAppBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`.replace(/\/$/, '');
}

function signOAuthState(provider: OAuthProvider): string {
  const payload: OAuthStatePayload = {
    provider,
    nonce: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + 1000 * 60 * 10,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`oauth:${encoded}`).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyOAuthState(state: string, expectedProvider: OAuthProvider): boolean {
  try {
    const [encoded, sig] = state.split('.');
    if (!encoded || !sig) return false;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(`oauth:${encoded}`).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return false;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as OAuthStatePayload;
    return payload.provider === expectedProvider && Date.now() <= payload.exp;
  } catch {
    return false;
  }
}

function renderOAuthPopupHtml(payload: { type: 'ECOHUB_OAUTH_SUCCESS' | 'ECOHUB_OAUTH_ERROR'; provider: string; code?: string; error?: string }): string {
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
  const isSuccess = payload.type === 'ECOHUB_OAUTH_SUCCESS';
  const titleText = isSuccess ? 'Authentication Successful' : 'Authentication Failed';
  const bodyText = isSuccess
    ? 'Signed in to EcoHub Mindoro. This window will close automatically.'
    : payload.error || 'Unable to complete sign-in. You may close this window.';
  const escapedBody = bodyText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${titleText} — EcoHub Mindoro</title>
    <style>
      body { font-family: system-ui, sans-serif; background: #F0FDF4; color: #1F2937; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; }
      .card { background: #FFFFFF; border: 1px solid rgba(6,78,59,0.12); border-radius: 20px; padding: 28px; max-width: 380px; text-align: center; box-shadow: 0 12px 32px rgba(6,78,59,0.12); }
      h1 { font-size: 18px; margin: 0 0 8px; color: #064E3B; }
      p { font-size: 14px; color: #64748B; margin: 0; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${titleText}</h1>
      <p>${escapedBody}</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, '*');
          setTimeout(function () { window.close(); }, 350);
        } else {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`;
}

function upsertOAuthUser(opts: {
  provider: OAuthProvider;
  providerId: string;
  fullName: string;
  email: string;
  avatarUrl: string;
}): { userId: number; roleSlug: string } | { error: string } {
  const byProvider = db.prepare(`
    SELECT u.id, u.status, r.slug as role_slug
    FROM users u
    JOIN roles r ON u.role_id = r.id
    WHERE u.auth_provider = ? AND u.provider_id = ?
    LIMIT 1
  `).get(opts.provider, opts.providerId) as { id: number; status: string; role_slug: string } | undefined;

  if (byProvider) {
    if (byProvider.status !== 'Active') {
      return { error: 'This account is currently suspended.' };
    }
    if (byProvider.role_slug === 'admin') {
      return { error: 'Administrator accounts must sign in through the Admin Portal.' };
    }
    if (opts.avatarUrl) {
      db.prepare("UPDATE users SET avatar_url = COALESCE(NULLIF(avatar_url, ''), ?) WHERE id = ?").run(opts.avatarUrl, byProvider.id);
    }
    return { userId: byProvider.id, roleSlug: byProvider.role_slug };
  }

  const byEmail = db.prepare(`
    SELECT u.id, u.status, r.slug as role_slug
    FROM users u
    JOIN roles r ON u.role_id = r.id
    WHERE lower(u.email) = lower(?)
    LIMIT 1
  `).get(opts.email) as { id: number; status: string; role_slug: string } | undefined;

  if (byEmail) {
    if (byEmail.status !== 'Active') {
      return { error: 'This account is currently suspended.' };
    }
    if (byEmail.role_slug === 'admin') {
      return { error: 'Administrator accounts must sign in through the Admin Portal.' };
    }
    db.prepare(`
      UPDATE users
      SET auth_provider = ?, provider_id = ?, avatar_url = COALESCE(NULLIF(avatar_url, ''), ?)
      WHERE id = ?
    `).run(opts.provider, opts.providerId, opts.avatarUrl, byEmail.id);
    return { userId: byEmail.id, roleSlug: byEmail.role_slug };
  }

  const roleRow = db.prepare("SELECT id, slug FROM roles WHERE slug = 'community_member' LIMIT 1").get() as { id: number; slug: string };
  const defaultMuni = db.prepare('SELECT id FROM municipalities ORDER BY id ASC LIMIT 1').get() as { id: number } | undefined;
  const defaultMuniId = defaultMuni?.id || 1;
  const defaultBrgy = db.prepare('SELECT id FROM barangays WHERE municipality_id = ? ORDER BY id ASC LIMIT 1').get(defaultMuniId) as
    | { id: number }
    | undefined;

  const result = db.prepare(`
    INSERT INTO users (full_name, email, phone_number, password_hash, role_id, municipality_id, barangay_id, address, avatar_url, status, auth_provider, provider_id)
    VALUES (?, ?, '', '', ?, ?, ?, '', ?, 'Active', ?, ?)
  `).run(
    opts.fullName.trim() || 'Mindoro Member',
    opts.email.trim().toLowerCase(),
    roleRow.id,
    defaultMuniId,
    defaultBrgy?.id || null,
    opts.avatarUrl,
    opts.provider,
    opts.providerId
  );

  const newUserId = Number(result.lastInsertRowid);

  db.prepare(`
    INSERT INTO notifications (user_id, type, title, message)
    VALUES (?, 'Environmental Announcement', 'Welcome to EcoHub Mindoro', 'Thank you for joining Together for a Cleaner and Greener Mindoro!')
  `).run(newUserId);

  const convId = Number(db.prepare('INSERT INTO ai_conversations (user_id, title) VALUES (?, ?)').run(newUserId, 'EcoBot Assistant').lastInsertRowid);
  db.prepare('INSERT INTO ai_messages (conversation_id, role, content) VALUES (?, ?, ?)').run(
    convId,
    'assistant',
    "Hello! I'm EcoBot, your EcoHub AI Assistant. 🌿\n\nI'm here to help you keep Mindoro clean and green. Ask me anything about waste management, recycling, garbage collection, or environmental protection!"
  );

  return { userId: newUserId, roleSlug: roleRow.slug };
}

app.get('/api/auth/oauth/status', (req, res) => {
  const baseUrl = getAppBaseUrl(req);
  res.json({
    googleConfigured: Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()),
    facebookConfigured: Boolean(process.env.FACEBOOK_APP_ID?.trim() && process.env.FACEBOOK_APP_SECRET?.trim()),
    callbacks: {
      google: `${baseUrl}/api/auth/oauth/google/callback`,
      facebook: `${baseUrl}/api/auth/oauth/facebook/callback`,
    },
  });
});

app.get('/api/auth/oauth/:provider/url', (req, res) => {
  const provider = req.params.provider;
  if (provider !== 'google' && provider !== 'facebook') {
    res.status(400).json({ error: 'Unsupported OAuth provider.' });
    return;
  }

  const baseUrl = getAppBaseUrl(req);
  const redirectUri = `${baseUrl}/api/auth/oauth/${provider}/callback`;

  if (provider === 'google') {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      res.status(503).json({
        setupRequired: true,
        provider: 'google',
        callbackUrl: redirectUri,
        error: 'Google OAuth credentials are not configured yet.',
      });
      return;
    }

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: signOAuthState('google'),
      prompt: 'select_account',
    });
    res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
    return;
  }

  const appId = process.env.FACEBOOK_APP_ID?.trim();
  const appSecret = process.env.FACEBOOK_APP_SECRET?.trim();
  if (!appId || !appSecret) {
    res.status(503).json({
      setupRequired: true,
      provider: 'facebook',
      callbackUrl: redirectUri,
      error: 'Facebook OAuth credentials are not configured yet.',
    });
    return;
  }

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'email,public_profile',
    state: signOAuthState('facebook'),
  });
  res.json({ url: `https://www.facebook.com/v19.0/dialog/oauth?${params.toString()}` });
});

async function handleOAuthCallback(req: Request, res: Response) {
  const provider = req.params.provider;
  if (provider !== 'google' && provider !== 'facebook') {
    res.status(400).send(renderOAuthPopupHtml({ type: 'ECOHUB_OAUTH_ERROR', provider: 'unknown', error: 'Unsupported OAuth provider.' }));
    return;
  }

  const { code, state, error: oauthErr, error_description: oauthErrDesc } = req.query as Record<string, string | undefined>;
  if (oauthErr) {
    res.send(
      renderOAuthPopupHtml({
        type: 'ECOHUB_OAUTH_ERROR',
        provider,
        error: oauthErrDesc || 'Sign-in was cancelled or denied.',
      })
    );
    return;
  }

  if (!code || !state || !verifyOAuthState(state, provider)) {
    res.status(400).send(
      renderOAuthPopupHtml({
        type: 'ECOHUB_OAUTH_ERROR',
        provider,
        error: 'Invalid or expired OAuth verification state. Please try again.',
      })
    );
    return;
  }

  const baseUrl = getAppBaseUrl(req);
  const redirectUri = `${baseUrl}/api/auth/oauth/${provider}/callback`;

  try {
    let providerId = '';
    let fullName = '';
    let email = '';
    let avatarUrl = '';

    if (provider === 'google') {
      const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || '';

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });
      const tokenData = (await tokenRes.json()) as { access_token?: string; error_description?: string };
      if (!tokenRes.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || 'Google token exchange failed.');
      }

      const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const profile = (await profileRes.json()) as {
        sub?: string;
        name?: string;
        email?: string;
        picture?: string;
      };
      if (!profileRes.ok || !profile.sub || !profile.email) {
        throw new Error('Unable to retrieve verified Google account email.');
      }

      providerId = profile.sub;
      fullName = profile.name || profile.email.split('@')[0];
      email = profile.email;
      avatarUrl = profile.picture && profile.picture.startsWith('https://') ? profile.picture : '';
    } else {
      const appId = process.env.FACEBOOK_APP_ID?.trim() || '';
      const appSecret = process.env.FACEBOOK_APP_SECRET?.trim() || '';

      const tokenParams = new URLSearchParams({
        client_id: appId,
        client_secret: appSecret,
        redirect_uri: redirectUri,
        code,
      });
      const tokenRes = await fetch(`https://graph.facebook.com/v19.0/oauth/access_token?${tokenParams.toString()}`);
      const tokenData = (await tokenRes.json()) as { access_token?: string; error?: { message?: string } };
      if (!tokenRes.ok || !tokenData.access_token) {
        throw new Error(tokenData.error?.message || 'Facebook token exchange failed.');
      }

      const profileRes = await fetch('https://graph.facebook.com/v19.0/me?fields=id,name,email,picture.type(large)', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const profile = (await profileRes.json()) as {
        id?: string;
        name?: string;
        email?: string;
        picture?: { data?: { url?: string } };
      };
      if (!profileRes.ok || !profile.id) {
        throw new Error('Unable to retrieve Facebook profile.');
      }

      providerId = profile.id;
      fullName = profile.name || 'Facebook Member';
      email = profile.email || `fb-${profile.id}@facebook-user.ecohubmindoro.ph`;
      const picUrl = profile.picture?.data?.url || '';
      avatarUrl = picUrl.startsWith('https://') ? picUrl : '';
    }

    const userResult = upsertOAuthUser({ provider, providerId, fullName, email, avatarUrl });
    if ('error' in userResult) {
      res.status(403).send(renderOAuthPopupHtml({ type: 'ECOHUB_OAUTH_ERROR', provider, error: userResult.error }));
      return;
    }

    const exchangeCode = crypto.randomBytes(24).toString('hex');
    oauthExchangeCodes.set(exchangeCode, {
      userId: userResult.userId,
      roleSlug: userResult.roleSlug,
      exp: Date.now() + 60_000,
    });

    res.send(renderOAuthPopupHtml({ type: 'ECOHUB_OAUTH_SUCCESS', provider, code: exchangeCode }));
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unable to complete social sign-in.';
    res.status(500).send(renderOAuthPopupHtml({ type: 'ECOHUB_OAUTH_ERROR', provider, error: msg }));
  }
}

app.get(['/api/auth/oauth/:provider/callback', '/api/auth/oauth/:provider/callback/'], handleOAuthCallback);

app.post('/api/auth/oauth/exchange', (req, res) => {
  const { code } = req.body as { code?: string };
  if (!code || typeof code !== 'string') {
    res.status(400).json({ error: 'Missing OAuth exchange code.' });
    return;
  }

  const entry = oauthExchangeCodes.get(code);
  oauthExchangeCodes.delete(code);

  if (!entry || Date.now() > entry.exp) {
    res.status(401).json({ error: 'OAuth sign-in session expired. Please try again.' });
    return;
  }

  const profile = getUserFullProfile(entry.userId);
  if (!profile) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  const token = signToken(entry.userId, entry.roleSlug);
  res.json({ token, user: profile });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const profile = getUserFullProfile(req.auth!.userId);
  if (!profile) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: profile });
});

app.put('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const { fullName, phoneNumber, municipalityId, barangayId, address, avatarUrl } = req.body as {
    fullName?: string;
    phoneNumber?: string;
    municipalityId?: number;
    barangayId?: number;
    address?: string;
    avatarUrl?: string;
  };

  const current = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as Record<string, unknown> | undefined;
  if (!current) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const safeAvatar =
    avatarUrl && (avatarUrl.startsWith('data:image/') || avatarUrl.startsWith('/src/assets/'))
      ? avatarUrl
      : (current.avatar_url as string);

  db.prepare(`
    UPDATE users
    SET full_name = ?, phone_number = ?, municipality_id = ?, barangay_id = ?, address = ?, avatar_url = ?
    WHERE id = ?
  `).run(
    fullName?.trim() || current.full_name,
    phoneNumber?.trim() || current.phone_number,
    municipalityId || current.municipality_id,
    barangayId || current.barangay_id,
    address !== undefined ? address.trim() : current.address,
    safeAvatar,
    req.auth!.userId
  );

  res.json({ user: getUserFullProfile(req.auth!.userId) });
});

// ==================== REFERENCE DATA & DASHBOARD ====================

app.get('/api/municipalities', (_req, res) => {
  const munis = db.prepare('SELECT * FROM municipalities ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  const brgys = db.prepare('SELECT * FROM barangays ORDER BY name ASC').all() as Array<Record<string, unknown>>;

  const grouped = munis.map((m) => ({
    ...m,
    barangays: brgys.filter((b) => b.municipality_id === m.id),
  }));
  res.json({ municipalities: grouped });
});

app.get('/api/dashboard/summary', optionalAuth, (req: AuthedRequest, res) => {
  const totalReports = (db.prepare('SELECT COUNT(*) as c FROM garbage_reports').get() as { c: number }).c;
  const cleanedAreas = (db.prepare("SELECT COUNT(*) as c FROM garbage_reports WHERE status = 'Resolved'").get() as { c: number }).c;
  const communityMembers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;

  const recentReports = db.prepare(`
    SELECT gr.*, m.name as municipality_name, b.name as barangay_name, u.full_name as reporter_name,
           (SELECT image_url FROM report_images ri WHERE ri.report_id = gr.id LIMIT 1) as image_url
    FROM garbage_reports gr
    JOIN municipalities m ON gr.municipality_id = m.id
    JOIN barangays b ON gr.barangay_id = b.id
    JOIN users u ON gr.user_id = u.id
    ORDER BY gr.created_at DESC
    LIMIT 6
  `).all();

  const upcomingCollections = db.prepare(`
    SELECT cs.*, m.name as municipality_name, b.name as barangay_name
    FROM collection_schedules cs
    JOIN municipalities m ON cs.municipality_id = m.id
    JOIN barangays b ON cs.barangay_id = b.id
    ORDER BY cs.collection_date ASC
    LIMIT 4
  `).all();

  const announcements = db.prepare(`
    SELECT ea.*, m.name as municipality_name
    FROM environmental_activities ea
    LEFT JOIN municipalities m ON ea.municipality_id = m.id
    ORDER BY ea.published_at DESC
    LIMIT 5
  `).all();

  res.json({
    impact: {
      totalReports,
      cleanedAreas,
      communityMembers,
    },
    recentReports,
    upcomingCollections,
    announcements,
  });
});

// ==================== GARBAGE REPORTS ====================

app.get('/api/reports', optionalAuth, (req: AuthedRequest, res) => {
  const { municipality_id, category, status, mine, search } = req.query as Record<string, string | undefined>;
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (municipality_id && municipality_id !== 'all') {
    clauses.push('gr.municipality_id = ?');
    params.push(Number(municipality_id));
  }
  if (category && category !== 'all') {
    clauses.push('gr.category = ?');
    params.push(category);
  }
  if (status && status !== 'all') {
    clauses.push('gr.status = ?');
    params.push(status);
  }
  if (mine === '1' && req.auth) {
    clauses.push('gr.user_id = ?');
    params.push(req.auth.userId);
  }
  if (search && search.trim()) {
    clauses.push('(gr.tracking_code LIKE ? OR gr.description LIKE ? OR gr.location_label LIKE ? OR m.name LIKE ? OR b.name LIKE ?)');
    const q = `%${search.trim()}%`;
    params.push(q, q, q, q, q);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const reports = db.prepare(`
    SELECT gr.*, m.name as municipality_name, b.name as barangay_name, u.full_name as reporter_name,
           c.full_name as collector_name,
           (SELECT image_url FROM report_images ri WHERE ri.report_id = gr.id LIMIT 1) as image_url
    FROM garbage_reports gr
    JOIN municipalities m ON gr.municipality_id = m.id
    JOIN barangays b ON gr.barangay_id = b.id
    JOIN users u ON gr.user_id = u.id
    LEFT JOIN users c ON gr.assigned_collector_id = c.id
    ${where}
    ORDER BY gr.created_at DESC
  `).all(...params);

  res.json({ reports });
});

app.post('/api/reports', requireAuth, (req: AuthedRequest, res) => {
  const { municipalityId, barangayId, category, description, lat, lng, locationLabel, imageUrl } = req.body as {
    municipalityId?: number;
    barangayId?: number;
    category?: string;
    description?: string;
    lat?: number;
    lng?: number;
    locationLabel?: string;
    imageUrl?: string;
  };

  if (!municipalityId || !barangayId || !category || !description?.trim()) {
    res.status(400).json({ error: 'Municipality, barangay, category, and description are required.' });
    return;
  }

  const muni = db.prepare('SELECT id, lat, lng, name FROM municipalities WHERE id = ?').get(Number(municipalityId)) as
    | { id: number; lat: number; lng: number; name: string }
    | undefined;
  if (!muni) {
    res.status(400).json({ error: 'Invalid municipality.' });
    return;
  }

  const finalLat = typeof lat === 'number' && !Number.isNaN(lat) ? lat : muni.lat + (Math.random() - 0.5) * 0.02;
  const finalLng = typeof lng === 'number' && !Number.isNaN(lng) ? lng : muni.lng + (Math.random() - 0.5) * 0.02;
  const trackingCode = `ECO-2026-${String(Math.floor(1000 + Math.random() * 9000))}`;

  const result = db.prepare(`
    INSERT INTO garbage_reports (tracking_code, user_id, municipality_id, barangay_id, category, description, lat, lng, location_label, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
  `).run(
    trackingCode,
    req.auth!.userId,
    Number(municipalityId),
    Number(barangayId),
    category.trim(),
    description.trim(),
    finalLat,
    finalLng,
    (locationLabel || `${muni.name} GPS Pin`).trim()
  );

  const reportId = Number(result.lastInsertRowid);

  if (imageUrl && (imageUrl.startsWith('data:image/') || imageUrl.startsWith('/src/assets/'))) {
    db.prepare('INSERT INTO report_images (report_id, image_url) VALUES (?, ?)').run(reportId, imageUrl);
  }

  db.prepare(`
    INSERT INTO notifications (user_id, type, title, message)
    VALUES (?, 'Garbage Report Update', ?, ?)
  `).run(
    req.auth!.userId,
    `Report ${trackingCode} Submitted`,
    `Your ${category} report in ${muni.name} is now Pending review by local environmental staff.`
  );

  db.prepare('INSERT INTO audit_logs (user_id, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?)').run(
    req.auth!.userId,
    'REPORT_CREATED',
    'garbage_report',
    reportId,
    `Submitted report ${trackingCode} (${category}) in ${muni.name}.`
  );

  const created = db.prepare(`
    SELECT gr.*, m.name as municipality_name, b.name as barangay_name, u.full_name as reporter_name,
           (SELECT image_url FROM report_images ri WHERE ri.report_id = gr.id LIMIT 1) as image_url
    FROM garbage_reports gr
    JOIN municipalities m ON gr.municipality_id = m.id
    JOIN barangays b ON gr.barangay_id = b.id
    JOIN users u ON gr.user_id = u.id
    WHERE gr.id = ?
  `).get(reportId);

  res.status(201).json({ report: created });
});

app.patch('/api/reports/:id/status', requireAuth, requireRoles('admin', 'barangay_staff', 'garbage_collector'), (req: AuthedRequest, res) => {
  const reportId = Number(req.params.id);
  const { status, assignedCollectorId } = req.body as { status?: string; assignedCollectorId?: number | null };
  const validStatuses = ['Pending', 'Under Review', 'Approved', 'In Progress', 'Resolved', 'Rejected'];

  if (!status || !validStatuses.includes(status)) {
    res.status(400).json({ error: 'Invalid report status.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM garbage_reports WHERE id = ?').get(reportId) as
    | { id: number; user_id: number; tracking_code: string; assigned_collector_id: number | null }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }

  const nextCollector = assignedCollectorId !== undefined ? assignedCollectorId : existing.assigned_collector_id;

  db.prepare(`
    UPDATE garbage_reports
    SET status = ?, assigned_collector_id = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(status, nextCollector, reportId);

  db.prepare(`
    INSERT INTO notifications (user_id, type, title, message)
    VALUES (?, 'Garbage Report Update', ?, ?)
  `).run(
    existing.user_id,
    `Report ${existing.tracking_code} is now ${status}`,
    `Your submitted report (${existing.tracking_code}) status was updated to ${status}.`
  );

  db.prepare('INSERT INTO audit_logs (user_id, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?)').run(
    req.auth!.userId,
    'STATUS_UPDATE',
    'garbage_report',
    reportId,
    `Updated ${existing.tracking_code} status to ${status}.`
  );

  const updated = db.prepare(`
    SELECT gr.*, m.name as municipality_name, b.name as barangay_name, u.full_name as reporter_name,
           c.full_name as collector_name,
           (SELECT image_url FROM report_images ri WHERE ri.report_id = gr.id LIMIT 1) as image_url
    FROM garbage_reports gr
    JOIN municipalities m ON gr.municipality_id = m.id
    JOIN barangays b ON gr.barangay_id = b.id
    JOIN users u ON gr.user_id = u.id
    LEFT JOIN users c ON gr.assigned_collector_id = c.id
    WHERE gr.id = ?
  `).get(reportId);

  res.json({ report: updated });
});

app.delete('/api/reports/:id', requireAuth, (req: AuthedRequest, res) => {
  const reportId = Number(req.params.id);
  const existing = db.prepare('SELECT id, user_id, tracking_code FROM garbage_reports WHERE id = ?').get(reportId) as
    | { id: number; user_id: number; tracking_code: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  if (req.auth!.roleSlug !== 'admin' && existing.user_id !== req.auth!.userId) {
    res.status(403).json({ error: 'Not authorized to delete this report.' });
    return;
  }
  db.prepare('DELETE FROM garbage_reports WHERE id = ?').run(reportId);
  res.json({ success: true });
});

// ==================== PICKUP REQUESTS ====================

app.get('/api/pickups', requireAuth, (req: AuthedRequest, res) => {
  const isStaff = ['admin', 'barangay_staff', 'garbage_collector'].includes(req.auth!.roleSlug);
  const rows = isStaff
    ? db.prepare(`
        SELECT pr.*, m.name as municipality_name, b.name as barangay_name, u.full_name as requester_name
        FROM pickup_requests pr
        JOIN municipalities m ON pr.municipality_id = m.id
        JOIN barangays b ON pr.barangay_id = b.id
        JOIN users u ON pr.user_id = u.id
        ORDER BY pr.created_at DESC
      `).all()
    : db.prepare(`
        SELECT pr.*, m.name as municipality_name, b.name as barangay_name, u.full_name as requester_name
        FROM pickup_requests pr
        JOIN municipalities m ON pr.municipality_id = m.id
        JOIN barangays b ON pr.barangay_id = b.id
        JOIN users u ON pr.user_id = u.id
        WHERE pr.user_id = ?
        ORDER BY pr.created_at DESC
      `).all(req.auth!.userId);

  res.json({ pickups: rows });
});

app.post('/api/pickups', requireAuth, (req: AuthedRequest, res) => {
  const { municipalityId, barangayId, address, wasteType, preferredDate, notes } = req.body as {
    municipalityId?: number;
    barangayId?: number;
    address?: string;
    wasteType?: string;
    preferredDate?: string;
    notes?: string;
  };

  if (!municipalityId || !barangayId || !address?.trim() || !wasteType?.trim() || !preferredDate?.trim()) {
    res.status(400).json({ error: 'All pickup request fields are required.' });
    return;
  }

  const result = db.prepare(`
    INSERT INTO pickup_requests (user_id, municipality_id, barangay_id, address, waste_type, preferred_date, notes, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending')
  `).run(req.auth!.userId, Number(municipalityId), Number(barangayId), address.trim(), wasteType.trim(), preferredDate.trim(), (notes || '').trim());

  db.prepare(`
    INSERT INTO notifications (user_id, type, title, message)
    VALUES (?, 'Collection Reminder', 'Pickup Request Received', ?)
  `).run(req.auth!.userId, `Your special pickup request for ${wasteType} on ${preferredDate} is pending dispatch.`);

  const created = db.prepare(`
    SELECT pr.*, m.name as municipality_name, b.name as barangay_name
    FROM pickup_requests pr
    JOIN municipalities m ON pr.municipality_id = m.id
    JOIN barangays b ON pr.barangay_id = b.id
    WHERE pr.id = ?
  `).get(Number(result.lastInsertRowid));

  res.status(201).json({ pickup: created });
});

// ==================== COLLECTION SCHEDULES ====================

app.get('/api/schedules', (req, res) => {
  const { municipality_id, barangay_id, period, search } = req.query as Record<string, string | undefined>;
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (municipality_id && municipality_id !== 'all') {
    clauses.push('cs.municipality_id = ?');
    params.push(Number(municipality_id));
  }
  if (barangay_id && barangay_id !== 'all') {
    clauses.push('cs.barangay_id = ?');
    params.push(Number(barangay_id));
  }
  if (period && period !== 'all') {
    clauses.push('cs.schedule_period = ?');
    params.push(period);
  }
  if (search && search.trim()) {
    clauses.push('(m.name LIKE ? OR b.name LIKE ? OR cs.waste_type LIKE ? OR cs.collection_day LIKE ?)');
    const q = `%${search.trim()}%`;
    params.push(q, q, q, q);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const schedules = db.prepare(`
    SELECT cs.*, m.name as municipality_name, b.name as barangay_name
    FROM collection_schedules cs
    JOIN municipalities m ON cs.municipality_id = m.id
    JOIN barangays b ON cs.barangay_id = b.id
    ${where}
    ORDER BY cs.collection_date ASC, cs.collection_time ASC
  `).all(...params);

  res.json({ schedules });
});

app.post('/api/schedules', requireAuth, requireRoles('admin', 'barangay_staff'), (req: AuthedRequest, res) => {
  const { municipalityId, barangayId, wasteType, schedulePeriod, collectionDay, collectionDate, collectionTime, truckUnit, status, notes } = req.body as {
    municipalityId?: number;
    barangayId?: number;
    wasteType?: string;
    schedulePeriod?: string;
    collectionDay?: string;
    collectionDate?: string;
    collectionTime?: string;
    truckUnit?: string;
    status?: string;
    notes?: string;
  };

  if (!municipalityId || !barangayId || !wasteType || !collectionDate || !collectionTime) {
    res.status(400).json({ error: 'Municipality, barangay, waste type, date, and time are required.' });
    return;
  }

  const result = db.prepare(`
    INSERT INTO collection_schedules (municipality_id, barangay_id, waste_type, schedule_period, collection_day, collection_date, collection_time, truck_unit, status, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    Number(municipalityId),
    Number(barangayId),
    wasteType.trim(),
    schedulePeriod || 'This Week',
    collectionDay || 'Scheduled Day',
    collectionDate,
    collectionTime,
    truckUnit || 'ECO-TRUCK-01',
    status || 'Scheduled',
    notes || ''
  );

  db.prepare('INSERT INTO audit_logs (user_id, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?)').run(
    req.auth!.userId,
    'SCHEDULE_CREATED',
    'collection_schedule',
    Number(result.lastInsertRowid),
    `Added ${wasteType} schedule on ${collectionDate}.`
  );

  const created = db.prepare(`
    SELECT cs.*, m.name as municipality_name, b.name as barangay_name
    FROM collection_schedules cs
    JOIN municipalities m ON cs.municipality_id = m.id
    JOIN barangays b ON cs.barangay_id = b.id
    WHERE cs.id = ?
  `).get(Number(result.lastInsertRowid));

  res.status(201).json({ schedule: created });
});

app.patch('/api/schedules/:id', requireAuth, requireRoles('admin', 'barangay_staff', 'garbage_collector'), (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body as { status?: string };
  if (!status) {
    res.status(400).json({ error: 'Status is required.' });
    return;
  }
  db.prepare('UPDATE collection_schedules SET status = ? WHERE id = ?').run(status, id);
  res.json({ success: true });
});

app.delete('/api/schedules/:id', requireAuth, requireRoles('admin', 'barangay_staff'), (req, res) => {
  db.prepare('DELETE FROM collection_schedules WHERE id = ?').run(Number(req.params.id));
  res.json({ success: true });
});

// ==================== CLEAN-UP EVENTS ====================

app.get('/api/events', optionalAuth, (req: AuthedRequest, res) => {
  const userId = req.auth?.userId || 0;
  const events = db.prepare(`
    SELECT ce.*, m.name as municipality_name,
           (SELECT COUNT(*) FROM event_participants ep WHERE ep.event_id = ce.id AND ep.status = 'Joined') as participants_count,
           EXISTS(SELECT 1 FROM event_participants ep WHERE ep.event_id = ce.id AND ep.user_id = ? AND ep.status = 'Joined') as joined_by_me
    FROM cleanup_events ce
    JOIN municipalities m ON ce.municipality_id = m.id
    ORDER BY ce.event_date ASC
  `).all(userId);

  res.json({ events });
});

app.post('/api/events', requireAuth, requireRoles('admin', 'barangay_staff'), (req: AuthedRequest, res) => {
  const { title, category, description, eventDate, eventTime, location, municipalityId, organizer, bannerUrl, maxParticipants } = req.body as {
    title?: string;
    category?: string;
    description?: string;
    eventDate?: string;
    eventTime?: string;
    location?: string;
    municipalityId?: number;
    organizer?: string;
    bannerUrl?: string;
    maxParticipants?: number;
  };

  if (!title?.trim() || !category || !description?.trim() || !eventDate || !eventTime || !location?.trim() || !municipalityId) {
    res.status(400).json({ error: 'Please provide all event details.' });
    return;
  }

  const defaultBanner =
    category === 'Tree Planting'
      ? '/src/assets/images/event_tree_planting_1796635566957.jpg'
      : '/src/assets/images/event_coastal_cleanup_1796635567326.jpg';

  const result = db.prepare(`
    INSERT INTO cleanup_events (title, category, description, event_date, event_time, location, municipality_id, organizer, banner_url, max_participants, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Upcoming')
  `).run(
    title.trim(),
    category,
    description.trim(),
    eventDate,
    eventTime,
    location.trim(),
    Number(municipalityId),
    organizer?.trim() || 'PG-ENRO Oriental Mindoro',
    bannerUrl || defaultBanner,
    Number(maxParticipants) || 100
  );

  db.prepare('INSERT INTO audit_logs (user_id, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?)').run(
    req.auth!.userId,
    'EVENT_CREATED',
    'cleanup_event',
    Number(result.lastInsertRowid),
    `Created clean-up event: ${title}`
  );

  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

app.delete('/api/events/:id', requireAuth, requireRoles('admin'), (req, res) => {
  db.prepare('DELETE FROM cleanup_events WHERE id = ?').run(Number(req.params.id));
  res.json({ success: true });
});

app.post('/api/events/:id/join', requireAuth, (req: AuthedRequest, res) => {
  const eventId = Number(req.params.id);
  const ev = db.prepare('SELECT id, title, max_participants FROM cleanup_events WHERE id = ?').get(eventId) as
    | { id: number; title: string; max_participants: number }
    | undefined;
  if (!ev) {
    res.status(404).json({ error: 'Event not found.' });
    return;
  }

  const count = (db.prepare("SELECT COUNT(*) as c FROM event_participants WHERE event_id = ? AND status = 'Joined'").get(eventId) as { c: number }).c;
  if (count >= ev.max_participants) {
    res.status(409).json({ error: 'This event has reached full capacity.' });
    return;
  }

  db.prepare(`
    INSERT INTO event_participants (event_id, user_id, status)
    VALUES (?, ?, 'Joined')
    ON CONFLICT(event_id, user_id) DO UPDATE SET status = 'Joined', joined_at = datetime('now')
  `).run(eventId, req.auth!.userId);

  db.prepare(`
    INSERT INTO notifications (user_id, type, title, message)
    VALUES (?, 'Upcoming Event', ?, ?)
  `).run(req.auth!.userId, `Registered: ${ev.title}`, `You joined "${ev.title}". Thank you for keeping Mindoro green!`);

  res.json({ joined: true });
});

app.post('/api/events/:id/cancel', requireAuth, (req: AuthedRequest, res) => {
  const eventId = Number(req.params.id);
  db.prepare("UPDATE event_participants SET status = 'Cancelled' WHERE event_id = ? AND user_id = ?").run(eventId, req.auth!.userId);
  res.json({ joined: false });
});

// ==================== ECOBOT AI CHAT ====================

app.get('/api/ai/chat-history', requireAuth, (req: AuthedRequest, res) => {
  let conv = db.prepare('SELECT id FROM ai_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1').get(req.auth!.userId) as
    | { id: number }
    | undefined;

  if (!conv) {
    const convId = Number(db.prepare('INSERT INTO ai_conversations (user_id, title) VALUES (?, ?)').run(req.auth!.userId, 'EcoBot Assistant').lastInsertRowid);
    db.prepare('INSERT INTO ai_messages (conversation_id, role, content) VALUES (?, ?, ?)').run(
      convId,
      'assistant',
      "Hello! I'm EcoBot, your EcoHub AI Assistant. 🌿\n\nI'm here to help you keep Mindoro clean and green. Ask me anything about waste management, recycling, garbage collection, or environmental protection!"
    );
    conv = { id: convId };
  }

  const messages = db.prepare('SELECT id, role, content, has_attachment, created_at FROM ai_messages WHERE conversation_id = ? ORDER BY id ASC').all(conv.id);
  res.json({ conversationId: conv.id, messages });
});

app.post('/api/ai/chat', requireAuth, async (req: AuthedRequest, res) => {
  if (!checkAiRateLimit(req.auth!.userId)) {
    res.status(429).json({ error: 'Too many messages sent in a short time. Please wait a moment.' });
    return;
  }

  const { message, imageBase64, imageMimeType } = req.body as {
    message?: string;
    imageBase64?: string;
    imageMimeType?: string;
  };

  if (!message || !message.trim() || message.trim().length > 2000) {
    res.status(400).json({ error: 'Please enter a message between 1 and 2000 characters.' });
    return;
  }

  try {
    const result = await generateEcoBotReply({
      userId: req.auth!.userId,
      message: message.trim(),
      imageBase64: imageBase64 || undefined,
      imageMimeType: imageMimeType || undefined,
    });
    res.json(result);
  } catch (err: unknown) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 500).json({ error: e.message || 'Failed to get response from EcoBot.' });
  }
});

app.post('/api/ai/chat/stream', requireAuth, async (req: AuthedRequest, res) => {
  if (!checkAiRateLimit(req.auth!.userId)) {
    res.status(429).json({ error: 'Too many messages sent in a short time. Please wait a moment.' });
    return;
  }

  const { message, imageBase64, imageMimeType } = req.body as {
    message?: string;
    imageBase64?: string;
    imageMimeType?: string;
  };

  if (!message || !message.trim() || message.trim().length > 2000) {
    res.status(400).json({ error: 'Please enter a message between 1 and 2000 characters.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  try {
    const result = await generateEcoBotReplyStream(
      {
        userId: req.auth!.userId,
        message: message.trim(),
        imageBase64: imageBase64 || undefined,
        imageMimeType: imageMimeType || undefined,
      },
      (chunkText) => {
        sendEvent({ type: 'chunk', text: chunkText });
      },
      controller.signal
    );

    sendEvent({ type: 'done', conversationId: result.conversationId, reply: result.reply });
    res.end();
  } catch (err: unknown) {
    if (!controller.signal.aborted && !res.writableEnded) {
      const msg = err instanceof Error ? err.message : 'Failed to get response from EcoBot.';
      sendEvent({ type: 'error', error: msg });
      res.end();
    }
  }
});

app.delete('/api/ai/clear-history', requireAuth, (req: AuthedRequest, res) => {
  const conv = db.prepare('SELECT id FROM ai_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1').get(req.auth!.userId) as
    | { id: number }
    | undefined;

  if (conv) {
    db.prepare('DELETE FROM ai_messages WHERE conversation_id = ?').run(conv.id);
    db.prepare('INSERT INTO ai_messages (conversation_id, role, content) VALUES (?, ?, ?)').run(
      conv.id,
      'assistant',
      "Hello! I'm EcoBot, your EcoHub AI Assistant. 🌿\n\nI'm here to help you keep Mindoro clean and green. Ask me anything about waste management, recycling, garbage collection, or environmental protection!"
    );
  }
  res.json({ cleared: true });
});

// ==================== NOTIFICATIONS & BADGES ====================

app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? OR user_id IS NULL ORDER BY created_at DESC LIMIT 50').all(req.auth!.userId);
  res.json({ notifications: rows });
});

app.patch('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.auth!.userId);
  res.json({ success: true });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.auth!.userId);
  res.json({ success: true });
});

app.post('/api/notifications/broadcast', requireAuth, requireRoles('admin', 'barangay_staff'), (req: AuthedRequest, res) => {
  const { title, message, type } = req.body as { title?: string; message?: string; type?: string };
  if (!title?.trim() || !message?.trim()) {
    res.status(400).json({ error: 'Title and message are required.' });
    return;
  }

  const users = db.prepare("SELECT id FROM users WHERE status = 'Active'").all() as Array<{ id: number }>;
  const insert = db.prepare('INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)');
  const tx = db.transaction(() => {
    for (const u of users) {
      insert.run(u.id, type || 'Environmental Announcement', title.trim(), message.trim());
    }
  });
  tx();

  db.prepare('INSERT INTO audit_logs (user_id, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?)').run(
    req.auth!.userId,
    'NOTIFICATION_BROADCAST',
    'notification',
    null,
    `Broadcasted "${title.trim()}" to ${users.length} users.`
  );

  res.status(201).json({ sentCount: users.length });
});

app.get('/api/badges', requireAuth, (req: AuthedRequest, res) => {
  const badges = db.prepare('SELECT * FROM user_badges WHERE user_id = ? ORDER BY earned_at DESC').all(req.auth!.userId);
  res.json({ badges });
});

// ==================== ADMIN ANALYTICS & MANAGEMENT ====================

app.get('/api/admin/overview', requireAuth, requireRoles('admin'), (_req, res) => {
  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const totalReports = (db.prepare('SELECT COUNT(*) as c FROM garbage_reports').get() as { c: number }).c;
  const resolvedReports = (db.prepare("SELECT COUNT(*) as c FROM garbage_reports WHERE status = 'Resolved'").get() as { c: number }).c;
  const pendingReports = (db.prepare("SELECT COUNT(*) as c FROM garbage_reports WHERE status IN ('Pending', 'Under Review')").get() as { c: number }).c;
  const totalEvents = (db.prepare('SELECT COUNT(*) as c FROM cleanup_events').get() as { c: number }).c;
  const aiTotalMessages = (db.prepare("SELECT COUNT(*) as c FROM ai_messages WHERE role = 'user'").get() as { c: number }).c;
  const aiConversations = (db.prepare('SELECT COUNT(*) as c FROM ai_conversations').get() as { c: number }).c;

  const reportsByMunicipality = db.prepare(`
    SELECT m.name, COUNT(gr.id) as count
    FROM municipalities m
    LEFT JOIN garbage_reports gr ON m.id = gr.municipality_id
    GROUP BY m.id
    ORDER BY count DESC, m.name ASC
    LIMIT 10
  `).all();

  const reportsByCategory = db.prepare(`
    SELECT category, COUNT(*) as count
    FROM garbage_reports
    GROUP BY category
    ORDER BY count DESC
  `).all();

  const reportsByStatus = db.prepare(`
    SELECT status, COUNT(*) as count
    FROM garbage_reports
    GROUP BY status
  `).all();

  const recentAiQueries = db.prepare(`
    SELECT am.id, am.content, am.created_at, u.full_name as user_name, m.name as municipality_name
    FROM ai_messages am
    JOIN ai_conversations ac ON am.conversation_id = ac.id
    JOIN users u ON ac.user_id = u.id
    LEFT JOIN municipalities m ON u.municipality_id = m.id
    WHERE am.role = 'user'
    ORDER BY am.created_at DESC
    LIMIT 15
  `).all();

  const auditLogs = db.prepare(`
    SELECT al.*, u.full_name as actor_name
    FROM audit_logs al
    LEFT JOIN users u ON al.user_id = u.id
    ORDER BY al.created_at DESC
    LIMIT 25
  `).all();

  res.json({
    kpis: {
      totalUsers,
      totalReports,
      resolvedReports,
      pendingReports,
      cleanedAreas: resolvedReports,
      totalEvents,
      aiTotalMessages,
      aiConversations,
    },
    reportsByMunicipality,
    reportsByCategory,
    reportsByStatus,
    recentAiQueries,
    auditLogs,
  });
});

app.get('/api/admin/users', requireAuth, requireRoles('admin'), (_req, res) => {
  const users = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.phone_number, u.status, u.created_at,
           r.id as role_id, r.name as role_name, r.slug as role_slug,
           m.name as municipality_name, b.name as barangay_name
    FROM users u
    JOIN roles r ON u.role_id = r.id
    LEFT JOIN municipalities m ON u.municipality_id = m.id
    LEFT JOIN barangays b ON u.barangay_id = b.id
    ORDER BY u.created_at DESC
  `).all();
  const roles = db.prepare('SELECT * FROM roles ORDER BY id ASC').all();
  res.json({ users, roles });
});

app.patch('/api/admin/users/:id', requireAuth, requireRoles('admin'), (req: AuthedRequest, res) => {
  const targetId = Number(req.params.id);
  const { roleId, status } = req.body as { roleId?: number; status?: string };
  if (roleId) {
    db.prepare('UPDATE users SET role_id = ? WHERE id = ?').run(Number(roleId), targetId);
  }
  if (status && ['Active', 'Suspended'].includes(status)) {
    db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, targetId);
  }
  db.prepare('INSERT INTO audit_logs (user_id, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?)').run(
    req.auth!.userId,
    'USER_UPDATED',
    'user',
    targetId,
    `Updated user #${targetId} role/status.`
  );
  res.json({ success: true });
});

app.post('/api/admin/announcements', requireAuth, requireRoles('admin', 'barangay_staff'), (req: AuthedRequest, res) => {
  const { title, type, summary, municipalityId } = req.body as {
    title?: string;
    type?: string;
    summary?: string;
    municipalityId?: number | null;
  };
  if (!title?.trim() || !summary?.trim()) {
    res.status(400).json({ error: 'Title and summary are required.' });
    return;
  }
  const result = db.prepare(`
    INSERT INTO environmental_activities (title, type, summary, municipality_id)
    VALUES (?, ?, ?, ?)
  `).run(title.trim(), type || 'Announcement', summary.trim(), municipalityId || null);

  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

// ==================== VITE / STATIC SERVING ====================

async function startServer() {
  const port = 3000;
  const distPath = path.resolve(process.cwd(), 'dist');

  if (process.env.NODE_ENV === 'production' && fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`EcoHub Mindoro server running on http://0.0.0.0:${port}`);
  });
}

startServer();
