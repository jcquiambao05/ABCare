# Security Audit

Reviewed against the source code on 21 December 2026. This is a code review, not a penetration test.

**Result: do not use with real patient data until the open issues marked High are fixed.**

## Open issues

| No. | Severity | Issue | Location | Fix |
|-----|----------|-------|----------|-----|
| 1 | High | Files in `/uploads` open without sign in. This includes patient photos, charts and signatures | `server.ts` | Serve files through a route that checks the user |
| 2 | High | Anyone who can open the app can create a staff or doctor account while fewer than 2 accounts of that role exist. No approval is needed | `src/auth/authRoutes.ts`, signup | Require superadmin approval |
| 3 | High | Default passwords are public. Only the superadmin account is forced to change its password | `database/full_schema.sql` | Set `password_must_change` for the staff and doctor accounts |
| 4 | High | No encryption when the app is opened directly on port 3100 | `docker-compose.yml` | Use the Ubuntu server deployment with a domain, which adds HTTPS |
| 5 | High | The installed Nodemailer version has a known vulnerability. The fix is in version 10, a major update | `package.json` | Update and test email |
| 6 | Medium | The sign in token is kept in browser local storage, where a script injection could read it | `src/components/App.tsx` | Use an httpOnly cookie |
| 7 | High | The authenticator code is not enforced. An account that skips the setup step can sign in with only a password. Combined with issue 2, anyone who can open the app can get doctor access | `src/auth/authRoutes.ts` | Block sign in until setup is complete |
| 8 | Medium | Password reset, password change and admin reset accept 8 characters. Signup requires 12 with mixed types | `src/auth/authRoutes.ts` | Use one rule |
| 9 | Medium | Behind Nginx, all users share one request limit, because Express does not trust the proxy address | `server.ts` | Set `trust proxy` |
| 10 | Medium | The first 10 characters of `JWT_SECRET` are written to the log at startup | `server.ts`, `src/auth/authRoutes.ts` | Remove both log lines |
| 11 | Medium | Docker publishes the app port on all interfaces, so the firewall rule in the server deployment may not block it | `docker-compose.yml` | Bind to `127.0.0.1` when Nginx is used |
| 12 | Low | No Content Security Policy | `server.ts` | Add a policy |
| 13 | Low | Audit records can be changed by anyone with database access | `database/full_schema.sql` | Restrict database permissions |
| 14 | Low | No automatic sign out after inactivity. Tokens expire after 8 hours | `src/components/App.tsx` | Add a timer |

Related fault: the Nginx configuration in `scripts/deploy-ubuntu-server.sh` blocks `/uploads/`. This protects the files, but patient photos and charts do not display on that deployment. Fixing issue 1 resolves both.

## Resolved since the May 2026 audit

| Issue | Current state |
|-------|---------------|
| No request limits | Sign in, signup and password reset are limited by address |
| No security headers | Helmet is enabled, except Content Security Policy |
| No backups | `manage.sh backup` saves the database and patient files. `backup-setup` schedules it daily |
| Weak or missing `JWT_SECRET` | The app does not start with fewer than 32 characters. Setup creates a random value |
| Database open to the network | The database port is bound to `127.0.0.1` |

## Controls in place

* Passwords are hashed with bcrypt, 12 rounds.
* An account is locked for 15 minutes after 5 failed sign in attempts.
* Password reset codes expire after 10 minutes, with 60 seconds between requests.
* API routes check the user role on the server. The public routes are health, FAQ, password reset and appointment confirmation.
* Uploads are limited by file type and size.
* Google sign in is limited to listed email addresses.
* React escapes text by default, and the source does not insert raw HTML into pages.
* API requests use a token header, not cookies, so other websites cannot send requests as the user.

## Philippine Data Privacy Act (RA 10173)

This table is a technical summary, not legal advice.

| Requirement | State |
|-------------|-------|
| Consent | Privacy consent signature is stored |
| Access control | By role, with an audit log |
| Erasure | Patients can be archived. Permanent deletion exists |
| Breach notification | Not implemented |
| Retention policy | Not implemented |
| Encryption of stored data | Not implemented. Backups are not encrypted |
| Registration with the National Privacy Commission | Not stated |
