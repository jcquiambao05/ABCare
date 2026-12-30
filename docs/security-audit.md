# Security Audit

Reviewed against the source code on 21 December 2026, and updated on 30 December 2026 for the input checks. This is a code review, not a penetration test.

**Result: do not use with real patient data until the open issues marked High are fixed.**

## Open issues

| No. | Severity | Issue | Location | Fix |
|-----|----------|-------|----------|-----|
| 1 | High | No encryption when the app is opened directly on port 3100 | `docker-compose.yml` | Use the Ubuntu server deployment. It adds HTTPS and closes the port, also without a public domain. It is not installed at the clinic yet |
| 2 | Medium | The authenticator is optional. An account without one is protected by its password only | `src/auth/authRoutes.ts` | Turn it on in Settings, at least for the Super Admin and doctor accounts |
| 6 | Low | No Content Security Policy | `server.ts` | Add a policy |
| 7 | Low | Audit records can be changed by anyone with database access | `database/full_schema.sql` | Restrict database permissions |

## Resolved since the May 2026 audit

| Issue | Current state |
|-------|---------------|
| The sign in token was kept in browser local storage | The token is an httpOnly cookie, which scripts in the page cannot read |
| Google sign in did not ask for the authenticator code | Google replaces the password only. An account with an authenticator still needs the code |
| Docker opened the app port to the network on the server deployment | The Ubuntu server script sets `APP_BIND` to `127.0.0.1`, so users reach the app only through Nginx |
| A deleted account kept access for up to 8 hours | Each request checks the account in the database. Deleted accounts lose access at once, and role changes apply at once |
| A password change did not end open sessions | Each password change ends all older sessions and unfinished sign ins of the account |
| The superadmin could change clinical records | The server lets the superadmin view them only. Archive, restore and permanent delete stay |
| A removed Google address returned after a restart in Docker | The list is kept in the database |
| One request with a wrong value type, sent without signing in, stopped the app | The type and length of each text are checked first, and one failed request does not stop the app |
| An uploaded file was accepted by its name and stated type | The content of the file must be a JPEG, PNG, WebP or PDF. Refused files are deleted |
| A lost database connection stopped the app | The app logs it and opens a new connection |
| Clinic hours with a wrong slot length were accepted, and could freeze the app | Days, times, slot length and patients per slot are checked |
| A doctor could remove the clinic hours and blocked dates of another doctor | A doctor can remove only their own |
| Staff could add a custom procedure through the API | The server allows it for the doctor only. New procedures are in the audit log |
| Changes to a record that does not exist were reported as saved | The app answers that the record was not found, and writes no audit entry |
| Database error messages were shown to users | Users see a plain message. The technical message goes to the app log |
| The name was not escaped in the password reset email | It is shown as text |
| Nodemailer version with known vulnerabilities | Updated to version 10.6.11 |
| Behind Nginx, all users shared one request limit | `TRUST_PROXY` sets the proxy address. The Ubuntu server script sets it. It is empty by default |
| No automatic sign out after inactivity | The browser signs out after 15 minutes without activity, with a warning 1 minute before. The token itself still expires after 8 hours |
| Files in `/uploads` opened without sign in | A signed in session is required. The Nginx rule that blocked photos on the server deployment is removed |
| Open signup gave staff or doctor access | The superadmin must approve each new account |
| The passwords of the first accounts were public | Each installation gets random temporary passwords, shown once. Older installations that still use a public password get one at the next start |
| A page without a request limit told whether a password reset code was right | The page is removed. It was not used |
| Phone numbers and SMS texts of patients were written to the app log | Only the appointment number is logged |
| Authenticator could be bypassed | An account with an authenticator cannot sign in without the code. Turning it off in Settings needs the password |
| The token from the password step opened parts of the API | Tokens for unfinished steps are refused by the API |
| Anyone could set the authenticator of an account by its id | Setup needs a token given after signup or a correct password |
| Without email settings, password reset codes were shown in the browser | No code is created without email settings. The superadmin sets a temporary password |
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
* Automatic tests check which role can use each API route. A new route fails the tests until its roles are listed.
* An account is locked for 15 minutes after 5 failed sign in attempts.
* Password reset codes expire after 10 minutes, with 60 seconds between requests.
* API routes check the user role on the server. The public routes are health, password reset and appointment confirmation.
* Uploads are limited by file content and size.
* Patient details, vitals and text lengths are checked on the server. Medical limits for vitals are not set yet. They need the approval of a doctor.
* Google sign in is limited to listed email addresses.
* React escapes text by default, and the source does not insert raw HTML into pages.
* The session cookie is `SameSite=Strict`, and changes sent from another website are refused, so other websites cannot send requests as the user.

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
