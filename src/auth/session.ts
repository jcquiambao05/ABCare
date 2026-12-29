/**
 * Tokens and access checks shared by server.ts and authRoutes.ts.
 *
 * An access token opens the API and patient files. It is sent only as a cookie
 * that scripts in the page cannot read. A stage token only allows one unfinished
 * sign in step, so it must never be accepted as an access token.
 */
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import type { Pool } from 'pg';

type Stage = 'mfa' | 'mfa-setup' | 'change-password';

const ACCESS_HOURS = 8;
const SESSION_COOKIE = 'abccare_session';
const secret = () => process.env.JWT_SECRET!;

/** Tokens carry the session version of the account. A password change raises it, which ends all older tokens. */
interface TokenUser { id: string; session_version: number }

const signAccessToken = (user: TokenUser & { email: string; role: string }) =>
  jwt.sign({ userId: user.id, email: user.email, role: user.role, version: user.session_version }, secret(), { expiresIn: `${ACCESS_HOURS}h` });

export const signStageToken = (user: TokenUser, stage: Stage, seconds: number) =>
  jwt.sign({ userId: user.id, stage, version: user.session_version }, secret(), { expiresIn: seconds });

/** The account of an unfinished sign in, or null if the token is not valid for this stage. */
export async function readStageUser(pool: Pool, token: unknown, stage: Stage): Promise<any | null> {
  let decoded: any;
  try { decoded = jwt.verify(String(token), secret()); } catch { return null; }
  if (decoded.stage !== stage) return null;
  const { rows } = await pool.query(
    'SELECT * FROM admin_users WHERE id = $1 AND session_version = $2 AND NOT disabled', [decoded.userId, decoded.version ?? 0]);
  return rows[0] ?? null;
}

/** Used only for the forced password change, which has no session yet. */
export const bearerToken = (req: Request) => req.headers['authorization']?.split(' ')[1];

const cookieOptions = (req: Request) => ({
  httpOnly: true,
  sameSite: 'strict' as const,
  path: '/',
  secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
});

export const setSessionCookie = (req: Request, res: Response, user: TokenUser & { email: string; role: string }) =>
  res.cookie(SESSION_COOKIE, signAccessToken(user), { ...cookieOptions(req), maxAge: ACCESS_HOURS * 3600_000 });

export const clearSessionCookie = (req: Request, res: Response) => res.clearCookie(SESSION_COOKIE, cookieOptions(req));

const sessionToken = (req: Request) =>
  (req.headers.cookie || '').split('; ').find(c => c.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);

/** Browsers send cookies by themselves, so a change must come from a page of this app. */
function isFromOtherSite(req: Request) {
  const { origin } = req.headers;
  if (!origin || req.method === 'GET' || req.method === 'HEAD') return false;
  try { return new URL(origin).host !== req.headers.host; } catch { return true; }
}

/**
 * A token stays valid for hours, so each request also reads the account.
 * A deleted or disabled account loses access at once, a password change ends older sessions,
 * and a changed role applies at once.
 */
export const createAccessCheck = (pool: Pool) => async (req: Request, res: Response, next: NextFunction) => {
  const token = sessionToken(req);
  // The browser drops the cookie when the session ends. It signs out on the word "expired".
  if (!token) return res.status(401).json({ error: 'Session expired. Please log in again.' });
  if (isFromOtherSite(req)) return res.status(403).json({ error: 'This request came from another website.' });
  let user: any = null;
  try { user = jwt.verify(token, secret()); } catch { /* refused below */ }
  try {
    // Only access tokens carry a role
    const account = user?.role && !user.stage
      ? (await pool.query('SELECT email, role FROM admin_users WHERE id = $1 AND approved AND NOT disabled AND session_version = $2', [user.userId, user.version ?? 0])).rows[0]
      : null;
    if (!account) return res.status(403).json({ error: 'Invalid or expired token' });
    (req as any).user = { ...user, email: account.email, role: account.role };
  } catch (err) {
    console.error('Account check failed:', (err as Error).message);
    return res.status(500).json({ error: 'Something went wrong on the server. Try again.' });
  }
  next();
};
