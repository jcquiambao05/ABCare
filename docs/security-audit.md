# Security Audit

Reviewed against the source code on 21 December 2026. This is a code review, not a penetration test.

**Result: do not use with real patient data until the open issues marked High are fixed.**

## Open issues

| No. | Severity | Issue | Location | Fix |
|-----|----------|-------|----------|-----|
| 1 | High | No encryption when the app is opened directly on port 3100 | `docker-compose.yml` | Use the Ubuntu server deployment with a domain, which adds HTTPS |
| 2 | High | The installed Nodemailer version has a known vulnerability. The fix is in version 10, a major update | `package.json` | Update and test email |
| 3 | Medium | The sign in token is kept in browser local storage, where a script injection could read it | `src/components/App.tsx` | Use an httpOnly cookie |
| 4 | Medium | Behind Nginx, all users share one request limit, because Express does not trust the proxy address | `server.ts` | Set `trust proxy` |
| 5 | Medium | Docker publishes the app port on all interfaces, so the firewall rule in the server deployment may not block it | `docker-compose.yml` | Bind to `127.0.0.1` when Nginx is used |
| 6 | Low | No Content Security Policy | `server.ts` | Add a policy |
| 7 | Low | Audit records can be changed by anyone with database access | `database/full_schema.sql` | Restrict database permissions |
| 9 | Medium | Google sign in does not ask for the app's authenticator code. It relies on the security of the Google account | `src/auth/authRoutes.ts` | Require the code after Google sign in |
| 10 | Medium | A deleted account keeps API and file access until its token expires, up to 8 hours | `src/auth/session.ts` | Check the account in the database on each request |

The first person to sign in to a default account sets its authenticator. Sign in to all three accounts right after installation, before other people can reach the app.

## Resolved since the May 2026 audit

| Issue | Current state |
|-------|---------------|
| No automatic sign out after inactivity | The browser signs out after 15 minutes without activity, with a warning 1 minute before. The token itself still expires after 8 hours |
| Files in `/uploads` opened without sign in | A signed in session is required. The Nginx rule that blocked photos on the server deployment is removed |
| Open signup gave staff or doctor access | The superadmin must approve each new account |
| Default passwords could stay in use | All three default accounts must set a new password. The app also applies this at startup to existing databases |
| Authenticator could be skipped | Every password sign in needs a code. Accounts without an authenticator must set one up first |
| The token from the password step opened parts of the API | Tokens for unfinished steps are refused by the API |
| Anyone could set the authenticator of an account by its id | Setup needs a token given after signup or a correct password |
| Without email settings, password reset codes were shown in the browser | Codes are written only to the app log |
| Unlimited attempts at authenticator codes | Limited to 20 in 15 minutes by address |
| Different password rules | One rule: 12 characters with upper case, lower case, number and special character |
| Part of `JWT_SECRET` in the log | Removed |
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
* API requests use a token header, not cookies, so other websites cannot send requests as the user. A cookie is used only to open files in `/uploads`.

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
