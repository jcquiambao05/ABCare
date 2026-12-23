/**
 * Authentication Routes
 * Handles login, MFA, password reset, and Google OAuth
 */

import { Router, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import speakeasy from 'speakeasy';
import QRCode from 'qrcode';
import crypto from 'crypto';
import { Pool } from 'pg';
import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import nodemailer from 'nodemailer';
import {
  bearerToken, clearSessionCookie, createAccessCheck, readStageToken, setSessionCookie, signStageToken,
} from './session.js';
import { passwordError } from '../lib/signInRules.js';

const router = Router();

// ── Email transport (nodemailer via Gmail SMTP) ────────────────────────────
function createEmailTransport() {
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;
  if (!user || !pass) return null;
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.EMAIL_PORT || '587'),
    secure: false, // TLS via STARTTLS
    auth: { user, pass },
  });
}

async function sendOtpEmail(toEmail: string, otp: string, userName: string): Promise<boolean> {
  const transport = createEmailTransport();
  if (!transport) {
    console.log(`[EMAIL] No email config — OTP for ${toEmail}: ${otp}`);
    return false;
  }
  try {
    await transport.sendMail({
      from: process.env.EMAIL_FROM || 'ABCare <noreply@abcclinic.com>',
      to: toEmail,
      subject: `ABCare — Your verification code: ${otp}`,
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:420px;margin:0 auto;padding:24px;">
          <div style="background:#10b981;width:44px;height:44px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;margin-bottom:20px;">
            <span style="color:white;font-weight:bold;font-size:18px;">A</span>
          </div>
          <h2 style="color:#111827;margin:0 0 8px;">Password Reset Code</h2>
          <p style="color:#6b7280;margin:0 0 24px;">Hi ${userName}, use this code to reset your ABCare password:</p>
          <div style="background:#f0fdf4;border:2px solid #10b981;border-radius:12px;padding:20px;text-align:center;margin-bottom:24px;">
            <span style="font-size:36px;font-weight:800;letter-spacing:8px;color:#065f46;">${otp}</span>
          </div>
          <p style="color:#9ca3af;font-size:13px;margin:0;">This code expires in <strong>10 minutes</strong>. If you did not request this, ignore this email.</p>
        </div>
      `,
      text: `Hi ${userName},\n\nYour ABCare password reset code is: ${otp}\n\nThis code expires in 10 minutes.`,
    });
    console.log(`[EMAIL] OTP sent to ${toEmail}`);
    return true;
  } catch (err) {
    console.error(`[EMAIL] Failed to send OTP to ${toEmail}:`, err);
    return false;
  }
}

// Initialize auth routes
export default function initAuthRoutes(pool: Pool) {
  const authenticateToken = createAccessCheck(pool);

  const logEvent = async (user: any, action: string, entityType: string, entityId: string | null, description: string) => {
    try {
      await pool.query(
        'INSERT INTO audit_logs (user_id, user_email, action, entity_type, entity_id, description) VALUES ($1,$2,$3,$4,$5,$6)',
        [user.id, user.email, action, entityType, entityId, description]
      );
    } catch (auditErr) {
      console.error('[AUDIT] Write failed:', (auditErr as Error).message);
    }
  };

  // Last step of every sign in, after the authenticator code is accepted or when the user does not use one
  const finishSignIn = async (req: Request, res: Response, user: any) => {
    if (user.password_must_change) {
      return res.json({ mustChangePassword: true, token: signStageToken(user.id, 'change-password', 15 * 60) });
    }
    const role = user.role || 'staff';
    await pool.query('UPDATE admin_users SET last_login = NOW() WHERE id = $1', [user.id]);
    await logEvent(user, 'LOGIN', 'session', null, `${user.name || user.email} signed in as ${role}`);
    setSessionCookie(req, res, { id: user.id, email: user.email, role });
    res.json({ user: { id: user.id, email: user.email, name: user.name, role } });
  };
  
  // Configure Google OAuth Strategy
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    passport.use(new GoogleStrategy({
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: process.env.GOOGLE_CALLBACK_URL || 'http://localhost:3100/api/auth/google/callback'
    },
    async (accessToken, refreshToken, profile, done) => {
      try {
        const email = profile.emails?.[0]?.value;
        
        if (!email) {
          return done(new Error('No email found in Google profile'), undefined);
        }

        // SECURITY: Check if email is in whitelist
        const allowedEmails = process.env.GOOGLE_ALLOWED_EMAILS?.split(',').map(e => e.trim().toLowerCase()) || [];
        
        if (allowedEmails.length === 0) {
          return done(new Error('Google OAuth whitelist not configured'), undefined);
        }

        if (!allowedEmails.includes(email.toLowerCase())) {
          console.warn(`⚠️  Unauthorized Google OAuth attempt from: ${email}`);
          return done(new Error('This Google account is not authorized to access ABC Patient Directory'), undefined);
        }

        // Check if user exists
        const result = await pool.query(
          'SELECT * FROM admin_users WHERE email = $1',
          [email.toLowerCase()]
        );

        let user = result.rows[0];

        if (!user) {
          // Check total admin user count (limit to prevent abuse)
          const countResult = await pool.query('SELECT COUNT(*) as count FROM admin_users');
          const userCount = parseInt(countResult.rows[0].count);
          
          if (userCount >= 5) {
            console.warn(`⚠️  Maximum admin user limit (5) reached. Rejected: ${email}`);
            return done(new Error('Maximum number of admin accounts reached'), undefined);
          }

          // Create new admin user from Google account
          const userId = crypto.randomBytes(16).toString('hex');
          const insertResult = await pool.query(
            `INSERT INTO admin_users (id, email, name, password_hash, mfa_enabled, created_at)
             VALUES ($1, $2, $3, $4, FALSE, NOW())
             RETURNING *`,
            [
              userId,
              email.toLowerCase(),
              profile.displayName || email.split('@')[0],
              await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12) // Random password (won't be used)
            ]
          );
          user = insertResult.rows[0];
          console.log(`✅ New admin user created via Google OAuth: ${email}`);
        } else if (user.approved === false) {
          return done(new Error('Account is waiting for approval'), undefined);
        }

        return done(null, user);
      } catch (error) {
        return done(error as Error, undefined);
      }
    }));
  }
  
  // POST /api/auth/login
  router.post('/login', async (req: Request, res: Response) => {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }

    try {
      // Support "admin" keyword as a special username shortcut
      const identifier = email.trim().toLowerCase();
      const isAdminKeyword = identifier === 'admin';
      const isSuperAdminKeyword = identifier === 'adminabcare';

      // Find user — by keyword shortcuts or by email
      let result;
      if (isSuperAdminKeyword) {
        // Direct lookup by the superadmin's fixed email
        result = await pool.query(
          `SELECT * FROM admin_users WHERE email = 'adminabcare@abclinic.local' AND role = 'superadmin' LIMIT 1`
        );
      } else if (isAdminKeyword) {
        result = await pool.query(
          `SELECT * FROM admin_users WHERE LOWER(email) LIKE '%admin%' AND role = 'admin' ORDER BY created_at ASC LIMIT 1`
        );
      } else {
        result = await pool.query(
          'SELECT * FROM admin_users WHERE email = $1',
          [identifier]
        );
      }

      const user = result.rows[0];

      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      // Check if account is locked
      if (user.locked_until && new Date(user.locked_until) > new Date()) {
        return res.status(423).json({ 
          error: `This account is locked after 5 wrong passwords. Try again at ${new Date(user.locked_until).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })}, or ask the Super Admin to unlock it.`
        });
      }

      // Verify password — superadmin with no password set uses empty string
      const passwordToCheck = password || '';
      const isValidPassword = await bcrypt.compare(passwordToCheck, user.password_hash);

      if (!isValidPassword) {
        // Increment failed attempts. After a lock has ended, the count starts again.
        const failedAttempts = (user.locked_until ? 0 : user.failed_login_attempts || 0) + 1;
        const lockUntil = failedAttempts >= 5 
          ? new Date(Date.now() + 15 * 60 * 1000) // Lock for 15 minutes
          : null;

        await pool.query(
          'UPDATE admin_users SET failed_login_attempts = $1, locked_until = $2 WHERE id = $3',
          [failedAttempts, lockUntil, user.id]
        );
        if (lockUntil) await logEvent(user, 'ACCOUNT_LOCKED', 'user', user.id, `${user.email} was locked for 15 minutes after 5 wrong passwords`);

        return res.status(401).json({ 
          error: 'Invalid email or password',
          attemptsRemaining: Math.max(0, 5 - failedAttempts)
        });
      }

      // Reset failed attempts on successful password verification
      await pool.query(
        'UPDATE admin_users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1',
        [user.id]
      );

      if (user.approved === false) {
        return res.status(403).json({ error: 'This account is waiting for approval by the Super Admin.' });
      }

      // The authenticator is optional. Each user chooses at the first sign in.
      if (user.mfa_enabled && user.mfa_secret) {
        return res.json({ requiresMFA: true, tempToken: signStageToken(user.id, 'mfa', 5 * 60) });
      }
      if (user.mfa_skipped) return await finishSignIn(req, res, user);
      res.json({ requiresMFASetup: true, setupToken: signStageToken(user.id, 'mfa-setup', 15 * 60) });

    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/auth/verify-mfa
  router.post('/verify-mfa', async (req: Request, res: Response) => {
    const { tempToken, mfaCode } = req.body;

    if (!tempToken || !mfaCode) {
      return res.status(400).json({ error: 'Temp token and MFA code required' });
    }

    try {
      const userId = readStageToken(tempToken, 'mfa');
      if (!userId) {
        return res.status(401).json({ error: 'Sign in expired. Enter your password again.' });
      }

      // Get user
      const result = await pool.query(
        'SELECT * FROM admin_users WHERE id = $1',
        [userId]
      );

      const user = result.rows[0];

      if (!user || !user.mfa_enabled || !user.mfa_secret) {
        return res.status(401).json({ error: 'MFA not enabled for this user' });
      }

      // Verify MFA code
      const isValid = speakeasy.totp.verify({
        secret: user.mfa_secret,
        encoding: 'base32',
        token: mfaCode,
        window: 2 // Allow 2 time steps before/after for clock drift
      });

      if (!isValid) {
        return res.status(401).json({ error: 'Invalid MFA code' });
      }

      await finishSignIn(req, res, user);

    } catch (error) {
      console.error('MFA verification error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/auth/forgot-password — sends a 6-digit OTP to the user's email
  router.post('/forgot-password', async (req: Request, res: Response) => {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });

    // The code itself is never sent to the browser
    const emailConfigured = Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS);
    const codeMessage = emailConfigured
      ? 'If an account exists with that email, a 6-digit code has been sent. It expires in 10 minutes.'
      : 'Email is not set up. If the account exists, the administrator can read the code in the app log. It expires in 10 minutes.';

    try {
      const result = await pool.query(
        'SELECT id, email, name, display_name, reset_token_expiry, reset_token_created_at FROM admin_users WHERE email = $1',
        [email.toLowerCase()]
      );
      const user = result.rows[0];

      // Always return success to prevent email enumeration
      if (!user) {
        return res.json({ message: codeMessage });
      }

      // Google OAuth accounts have no usable password — direct them to use Google Sign-In
      const googleAllowed = process.env.GOOGLE_ALLOWED_EMAILS?.split(',').map(e => e.trim().toLowerCase()) || [];
      if (googleAllowed.includes(user.email.toLowerCase())) {
        return res.json({
          use_google: true,
          message: 'This account uses Google Sign-In. Please use the "Continue with Google" button to log in.'
        });
      }

      // 1-minute cooldown — use dedicated reset_token_created_at column (timestamptz)
      if (user.reset_token_created_at) {
        const createdAt = new Date(user.reset_token_created_at).getTime();
        const secondsSinceCreation = Math.floor((Date.now() - createdAt) / 1000);
        if (secondsSinceCreation >= 0 && secondsSinceCreation < 60) {
          const secondsLeft = 60 - secondsSinceCreation;
          return res.status(429).json({
            error: `Please wait ${secondsLeft} second${secondsLeft !== 1 ? 's' : ''} before requesting another code.`,
            cooldown: secondsLeft
          });
        }
      }

      // Generate 6-digit OTP
      const otp = crypto.randomInt(100000, 1000000).toString();
      const otpHash = crypto.createHash('sha256').update(otp).digest('hex');
      const otpExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

      await pool.query(
        'UPDATE admin_users SET reset_token = $1, reset_token_expiry = $2, reset_token_created_at = NOW() WHERE id = $3',
        [otpHash, otpExpiry, user.id]
      );

      const userName = user.display_name || user.name || email.split('@')[0];
      const emailSent = await sendOtpEmail(user.email, otp, userName);

      if (!emailSent && emailConfigured) {
        return res.status(503).json({ error: 'The code could not be sent. Contact the administrator.' });
      }

      res.json({ message: codeMessage });
    } catch (error) {
      console.error('Forgot password error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/auth/reset-password — accepts email + OTP + new password
  router.post('/reset-password', async (req: Request, res: Response) => {
    const { email, otp, newPassword } = req.body;

    if (!email || !otp || !newPassword) {
      return res.status(400).json({ error: 'Email, verification code, and new password are required' });
    }
    const problem = passwordError(newPassword);
    if (problem) return res.status(400).json({ error: problem });

    try {
      const otpHash = crypto.createHash('sha256').update(otp.trim()).digest('hex');

      const result = await pool.query(
        'SELECT * FROM admin_users WHERE email = $1 AND reset_token = $2 AND reset_token_expiry > NOW()',
        [email.toLowerCase(), otpHash]
      );

      const user = result.rows[0];
      if (!user) {
        return res.status(401).json({ error: 'Invalid or expired verification code. Please request a new one.' });
      }

      const passwordHash = await bcrypt.hash(newPassword, 12);
      await pool.query(
        'UPDATE admin_users SET password_hash = $1, password_must_change = FALSE, reset_token = NULL, reset_token_expiry = NULL, reset_token_created_at = NULL, failed_login_attempts = 0, locked_until = NULL, password_changed_at = NOW() WHERE id = $2',
        [passwordHash, user.id]
      );

      res.json({ message: 'Password updated successfully. You can now log in.' });
    } catch (error) {
      console.error('Reset password error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/auth/setup-mfa
  router.get('/setup-mfa', authenticateToken, async (req: Request, res: Response) => {
    const userId = (req as any).user.userId;

    try {
      // Get user
      const result = await pool.query(
        'SELECT email, name, mfa_enabled FROM admin_users WHERE id = $1',
        [userId]
      );

      const user = result.rows[0];

      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }
      // Replacing one needs the password, so it must be turned off first
      if (user.mfa_enabled) return res.status(400).json({ error: 'The authenticator is already on. Turn it off first.' });

      // Generate MFA secret
      const secret = speakeasy.generateSecret({
        name: `ABCare (${user.email})`,
        issuer: 'ABCare'
      });

      // Generate QR code
      const qrCodeUrl = await QRCode.toDataURL(secret.otpauth_url!);

      // Store secret temporarily (not enabled until verified)
      await pool.query(
        'UPDATE admin_users SET mfa_secret_temp = $1 WHERE id = $2',
        [secret.base32, userId]
      );

      res.json({
        secret: secret.base32,
        qrCode: qrCodeUrl
      });

    } catch (error) {
      console.error('Setup MFA error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/auth/enable-mfa
  router.post('/enable-mfa', authenticateToken, async (req: Request, res: Response) => {
    const userId = (req as any).user.userId;
    const { mfaCode } = req.body;

    if (!mfaCode) {
      return res.status(400).json({ error: 'MFA code required' });
    }

    try {
      // Get user with temp secret
      const result = await pool.query(
        'SELECT mfa_secret_temp, mfa_enabled FROM admin_users WHERE id = $1',
        [userId]
      );

      const user = result.rows[0];

      if (!user || user.mfa_enabled || !user.mfa_secret_temp) {
        return res.status(400).json({ error: 'MFA setup not initiated' });
      }

      // Verify MFA code
      const isValid = speakeasy.totp.verify({
        secret: user.mfa_secret_temp,
        encoding: 'base32',
        token: mfaCode,
        window: 2
      });

      if (!isValid) {
        return res.status(401).json({ error: 'Invalid code. Check your authenticator app and try again.' });
      }

      // Enable MFA and move temp secret to permanent
      await pool.query(
        'UPDATE admin_users SET mfa_enabled = TRUE, mfa_secret = mfa_secret_temp, mfa_secret_temp = NULL WHERE id = $1',
        [userId]
      );

      await logEvent({ id: userId, email: (req as any).user.email }, 'ENABLE_MFA', 'user', userId, `${(req as any).user.email} turned on the authenticator`);
      res.json({ message: 'MFA enabled successfully' });

    } catch (error) {
      console.error('Enable MFA error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/auth/disable-mfa
  router.post('/disable-mfa', authenticateToken, async (req: Request, res: Response) => {
    const userId = (req as any).user.userId;
    const { password } = req.body;

    if (!password) {
      return res.status(400).json({ error: 'Password required to disable MFA' });
    }

    try {
      // Get user
      const result = await pool.query(
        'SELECT password_hash FROM admin_users WHERE id = $1',
        [userId]
      );

      const user = result.rows[0];

      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      // Verify password
      const isValidPassword = await bcrypt.compare(password, user.password_hash);

      if (!isValidPassword) {
        return res.status(401).json({ error: 'Invalid password' });
      }

      // Disable MFA
      await pool.query(
        'UPDATE admin_users SET mfa_enabled = FALSE, mfa_secret = NULL, mfa_secret_temp = NULL, mfa_skipped = TRUE WHERE id = $1',
        [userId]
      );

      await logEvent({ id: userId, email: (req as any).user.email }, 'DISABLE_MFA', 'user', userId, `${(req as any).user.email} turned off the authenticator`);
      res.json({ message: 'MFA disabled successfully' });

    } catch (error) {
      console.error('Disable MFA error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/auth/google (Initiate Google OAuth)
  router.get('/google', (req: Request, res: Response, next) => {
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      return res.status(501).json({ 
        error: 'Google OAuth not configured. Please add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env file.' 
      });
    }

    passport.authenticate('google', {
      scope: ['profile', 'email'],
      session: false
    })(req, res, next);
  });

  // GET /api/auth/google/callback (Google OAuth callback)
  router.get('/google/callback', (req: Request, res: Response, next) => {
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      return res.redirect('/?error=oauth_not_configured');
    }

    passport.authenticate('google', { 
      session: false,
      failureRedirect: '/?error=oauth_failed'
    }, (err: any, user: any) => {
      if (err) {
        console.error('Google OAuth error:', err.message);
        
        // Handle specific error cases
        if (err.message.includes('not authorized')) {
          return res.redirect('/?error=unauthorized_account');
        } else if (err.message.includes('waiting for approval')) {
          return res.redirect('/?error=pending_approval');
        } else if (err.message.includes('Maximum number')) {
          return res.redirect('/?error=max_users_reached');
        } else if (err.message.includes('whitelist not configured')) {
          return res.redirect('/?error=whitelist_not_configured');
        }
        
        return res.redirect('/?error=oauth_failed');
      }

      if (!user) {
        return res.redirect('/?error=oauth_failed');
      }

      // Google replaces the password only. An authenticator that is set up is still needed.
      // The part after # stays in the browser and out of server logs.
      if (user.mfa_enabled && user.mfa_secret) return res.redirect(`/#mfa=${signStageToken(user.id, 'mfa', 5 * 60)}`);
      res.redirect(`/#${user.mfa_skipped ? 'mfa-skip' : 'mfa-setup'}=${signStageToken(user.id, 'mfa-setup', 15 * 60)}`);
    })(req, res, next);
  });

  // GET /api/auth/me (Get current user)
  router.get('/me', authenticateToken, async (req: Request, res: Response) => {
    const userId = (req as any).user.userId;

    try {
      const result = await pool.query(
        'SELECT id, email, name, display_name, role, mfa_enabled, created_at, last_login, preferences FROM admin_users WHERE id = $1',
        [userId]
      );

      const user = result.rows[0];

      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      res.json({ user });

    } catch (error) {
      console.error('Get user error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/auth/logout — only the server can clear the session cookie
  router.post('/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ success: true });
  });

  // PATCH /api/auth/preferences
  router.patch('/preferences', authenticateToken, async (req: Request, res: Response) => {
    const userId = (req as any).user.userId;
    const { preferences } = req.body;
    if (!preferences || typeof preferences !== 'object') {
      return res.status(400).json({ error: 'preferences object required' });
    }
    try {
      await pool.query(
        'UPDATE admin_users SET preferences = $1 WHERE id = $2',
        [JSON.stringify(preferences), userId]
      );
      res.json({ success: true, preferences });
    } catch (error) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/auth/signup-availability — check how many slots remain
  router.get('/signup-availability', async (req: Request, res: Response) => {
    try {
      const result = await pool.query(
        `SELECT
          (2 - COUNT(*) FILTER (WHERE role = 'staff'))::int  AS staff_slots,
          (2 - COUNT(*) FILTER (WHERE role = 'admin'))::int  AS admin_slots
         FROM admin_users`
      );
      const { staff_slots, admin_slots } = result.rows[0];
      res.json({
        staff_slots:  Math.max(0, staff_slots),
        admin_slots:  Math.max(0, admin_slots),
        total_slots:  Math.max(0, staff_slots) + Math.max(0, admin_slots),
        registration_open: (staff_slots > 0 || admin_slots > 0)
      });
    } catch (error) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/auth/signup — create a new account (max 2 staff + 2 admin)
  router.post('/signup', async (req: Request, res: Response) => {
    const { name, email, password, confirmPassword, role } = req.body;

    // ── Basic field validation ──────────────────────────────
    if (!name?.trim() || !email?.trim() || !password || !confirmPassword || !role) {
      return res.status(400).json({ error: 'All fields are required' });
    }
    if (!['staff', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Role must be staff or admin' });
    }

    // ── Name validation — must be a real name (letters only, min 2 chars, min 2 words) ──
    const nameTrimmed = name.trim();
    if (nameTrimmed.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters' });
    }
    if (!/^[a-zA-ZÀ-ÿ\s'\-\.]+$/.test(nameTrimmed)) {
      return res.status(400).json({ error: 'Name must contain letters only (no numbers or special characters)' });
    }
    if (nameTrimmed.split(/\s+/).filter(Boolean).length < 2) {
      return res.status(400).json({ error: 'Please enter your full name (first and last name)' });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match' });
    }

    // ── Password strength validation ────────────────────────
    const problem = passwordError(password);
    if (problem) return res.status(400).json({ error: problem });

    const normalizedEmail = email.toLowerCase().trim();

    // ── Google OAuth conflict check ─────────────────────────
    // If this email is in the Google whitelist, block password signup
    const googleAllowed = process.env.GOOGLE_ALLOWED_EMAILS?.split(',').map(e => e.trim().toLowerCase()) || [];
    if (googleAllowed.includes(normalizedEmail)) {
      return res.status(400).json({
        error: 'This email is linked to Google sign-in. Please use the "Continue with Google" button instead.',
        useGoogle: true
      });
    }

    try {
      // ── Slot count check (server-side, cannot be bypassed) ──
      const slotResult = await pool.query(
        `SELECT
          (2 - COUNT(*) FILTER (WHERE role = 'staff'))::int AS staff_slots,
          (2 - COUNT(*) FILTER (WHERE role = 'admin'))::int AS admin_slots
         FROM admin_users`
      );
      const { staff_slots, admin_slots } = slotResult.rows[0];
      const availableSlot = role === 'staff' ? Math.max(0, staff_slots) : Math.max(0, admin_slots);

      if (availableSlot <= 0) {
        return res.status(403).json({
          error: `No more ${role === 'admin' ? 'Doctor/Admin' : 'Staff'} accounts can be created. Maximum of 2 reached.`
        });
      }

      // ── Duplicate email check ───────────────────────────────
      const existing = await pool.query('SELECT id FROM admin_users WHERE email = $1', [normalizedEmail]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ error: 'An account with this email already exists' });
      }

      // ── Create account ──────────────────────────────────────
      const passwordHash = await bcrypt.hash(password, 12);
      const userId = crypto.randomBytes(16).toString('hex');

      await pool.query(
        `INSERT INTO admin_users (id, email, name, password_hash, role, approved, mfa_enabled, failed_login_attempts, created_at)
         VALUES ($1, $2, $3, $4, $5, FALSE, FALSE, 0, NOW())`,
        [userId, normalizedEmail, name.trim(), passwordHash, role]
      );

      res.status(201).json({
        success: true,
        message: 'Account created. Now set up MFA.',
        setupToken: signStageToken(userId, 'mfa-setup', 15 * 60)
      });

    } catch (error) {
      console.error('Signup error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/auth/signup-setup-mfa
  // Generate TOTP secret + QR code, for a new account or for a first sign in without an authenticator
  // The account is NOT yet mfa_enabled — it becomes enabled only after the user
  // scans the QR code and verifies the first code successfully.
  router.post('/signup-setup-mfa', async (req: Request, res: Response) => {
    const userId = readStageToken(req.body.setupToken, 'mfa-setup');
    if (!userId) return res.status(401).json({ error: 'Setup expired. Sign in to continue.' });

    try {
      const result = await pool.query('SELECT email, name, mfa_enabled FROM admin_users WHERE id = $1', [userId]);
      const user = result.rows[0];
      if (!user) return res.status(404).json({ error: 'User not found' });
      if (user.mfa_enabled) return res.status(400).json({ error: 'MFA already set up for this account' });

      // Generate TOTP secret — stored locally, no internet needed
      const secret = speakeasy.generateSecret({
        name: `ABCare (${user.email})`,
        issuer: 'ABCare'
      });

      // Store temp secret (not active until verified)
      await pool.query('UPDATE admin_users SET mfa_secret_temp = $1 WHERE id = $2', [secret.base32, userId]);

      // Generate QR code as data URL — user scans this with Google Authenticator / Authy
      const qrCode = await QRCode.toDataURL(secret.otpauth_url!);

      res.json({ qrCode, secret: secret.base32 });
    } catch (error) {
      console.error('Signup MFA setup error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/auth/signup-verify-mfa
  // Step 3 of signup: user enters the first 6-digit code to confirm their app is working
  // This activates MFA on the account — after this, every login requires the code
  router.post('/signup-verify-mfa', async (req: Request, res: Response) => {
    const { setupToken, mfaCode } = req.body;
    const userId = readStageToken(setupToken, 'mfa-setup');
    if (!userId) return res.status(401).json({ error: 'Setup expired. Sign in to continue.' });
    if (!mfaCode) return res.status(400).json({ error: 'mfaCode required' });

    try {
      const result = await pool.query('SELECT * FROM admin_users WHERE id = $1', [userId]);
      const user = result.rows[0];
      if (!user) return res.status(404).json({ error: 'User not found' });
      if (user.mfa_enabled) return res.status(400).json({ error: 'MFA already activated' });
      if (!user.mfa_secret_temp) return res.status(400).json({ error: 'MFA setup not started. Call signup-setup-mfa first.' });

      // Verify the code the user typed matches what the app would generate
      const isValid = speakeasy.totp.verify({
        secret: user.mfa_secret_temp,
        encoding: 'base32',
        token: mfaCode,
        window: 2
      });

      if (!isValid) return res.status(401).json({ error: 'Invalid code. Check your authenticator app and try again.' });

      // Code is correct — activate MFA permanently
      await pool.query(
        'UPDATE admin_users SET mfa_enabled = TRUE, mfa_secret = mfa_secret_temp, mfa_secret_temp = NULL WHERE id = $1',
        [userId]
      );

      if (!user.approved) {
        return res.json({ pendingApproval: true, message: 'Account created. The Super Admin must approve it before you can sign in.' });
      }
      await finishSignIn(req, res, user);
    } catch (error) {
      console.error('Signup MFA verify error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/auth/skip-mfa — the user chose to sign in without an authenticator
  router.post('/skip-mfa', async (req: Request, res: Response) => {
    const userId = readStageToken(req.body.setupToken, 'mfa-setup');
    if (!userId) return res.status(401).json({ error: 'Setup expired. Sign in to continue.' });

    try {
      const { rows: [before] } = await pool.query('SELECT mfa_skipped FROM admin_users WHERE id = $1', [userId]);
      // Never for an account that has an authenticator: it must give the code
      const { rows: [user] } = await pool.query(
        'UPDATE admin_users SET mfa_skipped = TRUE, mfa_secret_temp = NULL WHERE id = $1 AND mfa_enabled IS NOT TRUE RETURNING *',
        [userId]
      );
      if (!user) return res.status(400).json({ error: 'This account uses an authenticator. Sign in again and enter the code.' });
      if (!before.mfa_skipped) await logEvent(user, 'SKIP_MFA', 'user', user.id, `${user.email} chose to sign in without an authenticator`);

      if (!user.approved) {
        return res.json({ pendingApproval: true, message: 'Account created. The Super Admin must approve it before you can sign in.' });
      }
      await finishSignIn(req, res, user);
    } catch (error) {
      console.error('Skip MFA error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // PATCH /api/auth/display-name — any authenticated user can update their display name
  router.patch('/display-name', authenticateToken, async (req: Request, res: Response) => {
    const userId = (req as any).user.userId;
    const { display_name } = req.body;
    if (!display_name?.trim()) return res.status(400).json({ error: 'display_name is required' });
    try {
      await pool.query('UPDATE admin_users SET display_name = $1, name = $1 WHERE id = $2', [display_name.trim(), userId]);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── Superadmin-only user management endpoints ──────────────────────────

  const requireSuperAdmin = (req: Request, res: Response, next: Function) => {
    if ((req as any).user?.role !== 'superadmin') {
      return res.status(403).json({ error: 'Superadmin access required' });
    }
    next();
  };

  // GET /api/auth/users — list all accounts (superadmin only)
  router.get('/users', authenticateToken, requireSuperAdmin, async (req: Request, res: Response) => {
    try {
      const result = await pool.query(
        'SELECT id, email, name, display_name, role, approved, mfa_enabled, created_at, last_login, locked_until FROM admin_users ORDER BY created_at ASC'
      );
      // Only a lock that is still running
      res.json(result.rows.map(u => ({ ...u, locked_until: u.locked_until && new Date(u.locked_until) > new Date() ? u.locked_until : null })));
    } catch (error) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // DELETE /api/auth/users/:id — delete a user account (superadmin only, cannot delete self)
  router.delete('/users/:id', authenticateToken, requireSuperAdmin, async (req: Request, res: Response) => {
    const requesterId = (req as any).user.userId;
    if (req.params.id === requesterId) {
      return res.status(400).json({ error: 'Cannot delete your own account' });
    }
    if (req.params.id === 'superadmin-001') {
      return res.status(400).json({ error: 'Cannot delete the primary superadmin account' });
    }
    try {
      const r = await pool.query('SELECT name, role FROM admin_users WHERE id = $1', [req.params.id]);
      if (!r.rows[0]) return res.status(404).json({ error: 'User not found' });
      await pool.query('DELETE FROM admin_users WHERE id = $1', [req.params.id]);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // PATCH /api/auth/users/:id/approve — allow a signup account to sign in
  // PATCH /api/auth/users/:id/reset-mfa — for a lost phone; the next sign in asks again whether to use one
  // PATCH /api/auth/users/:id/unlock — ends the 15 minute lock after 5 wrong passwords
  const accountActions = {
    approve: { set: 'approved = TRUE', action: 'APPROVE_ACCOUNT', text: 'Approved account' },
    'reset-mfa': { set: 'mfa_enabled = FALSE, mfa_secret = NULL, mfa_secret_temp = NULL, mfa_skipped = FALSE', action: 'RESET_MFA', text: 'Reset authenticator for' },
    unlock: { set: 'failed_login_attempts = 0, locked_until = NULL', action: 'UNLOCK_ACCOUNT', text: 'Unlocked account' },
  };
  for (const [name, { set, action, text }] of Object.entries(accountActions)) {
    router.patch(`/users/:id/${name}`, authenticateToken, requireSuperAdmin, async (req: Request, res: Response) => {
      try {
        const r = await pool.query(`UPDATE admin_users SET ${set} WHERE id = $1 RETURNING email`, [req.params.id]);
        if (!r.rows[0]) return res.status(404).json({ error: 'User not found' });
        const { userId, email } = (req as any).user;
        await logEvent({ id: userId, email }, action, 'user', req.params.id, `${text} ${r.rows[0].email}`);
        res.json({ success: true });
      } catch (error) {
        res.status(500).json({ error: 'Internal server error' });
      }
    });
  }

  // PATCH /api/auth/users/:id/reset-password — superadmin resets any user's password
  router.patch('/users/:id/reset-password', authenticateToken, requireSuperAdmin, async (req: Request, res: Response) => {
    const { newPassword } = req.body;
    const problem = passwordError(newPassword);
    if (problem) return res.status(400).json({ error: problem });
    try {
      const hash = await bcrypt.hash(newPassword, 12);
      await pool.query('UPDATE admin_users SET password_hash = $1, password_changed_at = NOW(), failed_login_attempts = 0, locked_until = NULL WHERE id = $2', [hash, req.params.id]);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/auth/google-whitelist — get current whitelist (superadmin only)
  router.get('/google-whitelist', authenticateToken, requireSuperAdmin, async (req: Request, res: Response) => {
    const emails = process.env.GOOGLE_ALLOWED_EMAILS?.split(',').map(e => e.trim()).filter(Boolean) || [];
    res.json({ emails });
  });

  // PUT /api/auth/google-whitelist — update whitelist (superadmin only)
  // Updates the in-memory env var AND writes to .env file
  router.put('/google-whitelist', authenticateToken, requireSuperAdmin, async (req: Request, res: Response) => {
    const { emails } = req.body;
    if (!Array.isArray(emails)) return res.status(400).json({ error: 'emails must be an array' });

    const cleaned = emails.map((e: string) => e.trim().toLowerCase()).filter(Boolean);

    // Update in-memory immediately (takes effect for new logins right away)
    process.env.GOOGLE_ALLOWED_EMAILS = cleaned.join(',');

    // Persist to .env file so it survives restarts
    try {
      const fs = await import('fs');
      const path = await import('path');
      const envPath = path.resolve('.env');
      let envContent = fs.readFileSync(envPath, 'utf8');

      if (envContent.includes('GOOGLE_ALLOWED_EMAILS=')) {
        envContent = envContent.replace(
          /^GOOGLE_ALLOWED_EMAILS=.*$/m,
          `GOOGLE_ALLOWED_EMAILS=${cleaned.join(',')}`
        );
      } else {
        envContent += `\nGOOGLE_ALLOWED_EMAILS=${cleaned.join(',')}`;
      }

      fs.writeFileSync(envPath, envContent, 'utf8');
    } catch (err) {
      console.error('Could not write .env file:', err);
      // Still return success since in-memory update worked
    }

    res.json({ success: true, emails: cleaned });
  });

  // POST /api/auth/change-password — from Settings, or as the forced step of a sign in
  router.post('/change-password', async (req: Request, res: Response, next) => {
    const userId = readStageToken(bearerToken(req), 'change-password');
    if (!userId) return authenticateToken(req, res, next);
    (req as any).user = { userId, finishing: true };
    next();
  }, async (req: Request, res: Response) => {
    const { userId, finishing } = (req as any).user;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required' });
    }
    const problem = passwordError(newPassword);
    if (problem) return res.status(400).json({ error: problem });
    if (currentPassword === newPassword) {
      return res.status(400).json({ error: 'New password must be different from current password' });
    }

    try {
      const result = await pool.query('SELECT * FROM admin_users WHERE id = $1', [userId]);
      const user = result.rows[0];
      if (!user) return res.status(404).json({ error: 'User not found' });

      const isValid = await bcrypt.compare(currentPassword, user.password_hash);
      if (!isValid) return res.status(401).json({ error: 'Current password is incorrect' });

      const newHash = await bcrypt.hash(newPassword, 12);
      await pool.query(
        'UPDATE admin_users SET password_hash = $1, password_must_change = FALSE, password_changed_at = NOW() WHERE id = $2',
        [newHash, userId]
      );

      if (finishing) return await finishSignIn(req, res, { ...user, password_must_change: false });
      res.json({ success: true, message: 'Password changed successfully.' });
    } catch (error) {
      console.error('Change password error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
