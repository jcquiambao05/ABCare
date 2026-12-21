/**
 * Tokens and access checks shared by server.ts and authRoutes.ts.
 *
 * An access token opens the API. A stage token only allows one unfinished
 * sign in step, so it must never be accepted as an access token.
 */
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

type Stage = 'mfa' | 'mfa-setup' | 'change-password' | 'files';

const ACCESS_HOURS = 8;
const FILES_COOKIE = 'abccare_files';
const secret = () => process.env.JWT_SECRET!;

export const signAccessToken = (userId: string, email: string, role: string) =>
  jwt.sign({ userId, email, role }, secret(), { expiresIn: `${ACCESS_HOURS}h` });

export const signStageToken = (userId: string, stage: Stage, seconds: number) =>
  jwt.sign({ userId, stage }, secret(), { expiresIn: seconds });

/** Returns the user id, or null if the token is not valid for this stage. */
export function readStageToken(token: unknown, stage: Stage): string | null {
  try {
    const decoded = jwt.verify(String(token), secret()) as any;
    return decoded.stage === stage ? decoded.userId : null;
  } catch {
    return null;
  }
}

export const bearerToken = (req: Request) => req.headers['authorization']?.split(' ')[1];

export function authenticateToken(req: Request, res: Response, next: NextFunction) {
  const token = bearerToken(req);
  if (!token) return res.status(401).json({ error: 'Access token required' });
  try {
    const user = jwt.verify(token, secret()) as any;
    // Only access tokens carry a role
    if (user.stage || !user.role) throw new Error('Not an access token');
    (req as any).user = user;
  } catch {
    return res.status(403).json({ error: 'Invalid or expired token' });
  }
  next();
}

// ── Patient files ─────────────────────────────────────────────────────────
// Image tags cannot send the token header, so /uploads uses its own cookie.
// Scripts cannot read it, and it opens nothing except /uploads.

const cookieOptions = (req: Request) => ({
  httpOnly: true,
  sameSite: 'strict' as const,
  path: '/uploads',
  secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
});

/** `expiresAt` is in seconds, as in a token's `exp`. */
export function setFilesCookie(req: Request, res: Response, userId: string, expiresAt?: number) {
  const seconds = expiresAt ? Math.max(1, expiresAt - Math.floor(Date.now() / 1000)) : ACCESS_HOURS * 3600;
  res.cookie(FILES_COOKIE, signStageToken(userId, 'files', seconds), { ...cookieOptions(req), maxAge: seconds * 1000 });
}

export const clearFilesCookie = (req: Request, res: Response) => res.clearCookie(FILES_COOKIE, cookieOptions(req));

export function requireFilesCookie(req: Request, res: Response, next: NextFunction) {
  const cookie = (req.headers.cookie || '').split('; ').find(c => c.startsWith(`${FILES_COOKIE}=`));
  if (!cookie || !readStageToken(cookie.slice(FILES_COOKIE.length + 1), 'files')) {
    return res.status(401).json({ error: 'Sign in to open this file' });
  }
  next();
}
