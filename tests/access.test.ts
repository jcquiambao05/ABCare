/** Which role can use each route. A new route fails the first test until it is added here. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import jwt from 'jsonwebtoken';
import { startTestDb } from './testDb.js';
import { JWT_SECRET, startTestServer } from './testServer.js';

const PUBLIC = [
  'GET /api/health', 'GET /confirm', 'POST /api/appointments/confirm', 'GET *',
  'POST /api/auth/login', 'POST /api/auth/verify-mfa', 'POST /api/auth/forgot-password', 'POST /api/auth/reset-password',
  'GET /api/auth/google', 'GET /api/auth/google/callback', 'POST /api/auth/logout',
  'GET /api/auth/signup-availability', 'POST /api/auth/signup', 'POST /api/auth/signup-setup-mfa', 'POST /api/auth/signup-verify-mfa', 'POST /api/auth/skip-mfa',
];

// The superadmin can view everything, so every GET route includes it
const ROLES: Record<string, string[]> = {
  'staff admin superadmin': [
    'GET /api/patients', 'GET /api/patients/:id', 'GET /api/patients/:id/medical-history', 'GET /api/patients/:id/chart-images',
    'GET /api/consultation-records/:patient_id', 'GET /api/procedures/:patient_id', 'GET /api/prescriptions/:patient_id', 'GET /api/clinic-details', 'GET /api/queue',
    'GET /api/doctor-schedules', 'GET /api/doctors', 'GET /api/schedule-blocks', 'GET /api/available-slots', 'GET /api/dashboard/stats',
    'GET /api/appointments', 'POST /api/appointments', 'PUT /api/appointments/:id', 'DELETE /api/appointments/:id', 'POST /api/appointments/:id/reschedule',
    'PATCH /api/appointments/:id/attend', 'POST /api/appointments/:id/resend-token',
    'POST /api/chat', 'POST /api/ai/summarize-patient', 'GET /api/ai/status', 'GET /api/ai/daily-briefing', 'GET /api/ocr/health', 'GET /api/ocr/templates',
    'GET /api/auth/setup-mfa', 'POST /api/auth/enable-mfa', 'POST /api/auth/disable-mfa', 'GET /api/auth/me', 'PATCH /api/auth/preferences',
    'PATCH /api/auth/display-name', 'POST /api/auth/change-password',
  ],
  'staff admin': [
    'PUT /api/consultation-records/:id/mark', 'POST /api/procedures', 'POST /api/patients/:id/chart-image', 'POST /api/queue', 'DELETE /api/queue/:id',
    'PATCH /api/queue/:id/status', 'PATCH /api/queue/:id/remarks', 'POST /api/queue/archive', 'POST /api/appointments/:id/arrive',
  ],
  'staff superadmin': ['DELETE /api/patients/:id'],
  'admin superadmin': [
    'POST /api/doctor-schedules', 'DELETE /api/doctor-schedules/:id', 'POST /api/schedule-blocks', 'DELETE /api/schedule-blocks/:id',
    'POST /api/appointments/send-reminders', 'GET /api/audit-logs',
  ],
  staff: [
    'POST /api/patients', 'PUT /api/patients/:id', 'POST /api/patients/:id/consent', 'POST /api/patients/:id/profile-photo', 'POST /api/patients/:id/medical-history',
    'POST /api/patients/:id/medical-history/image', 'DELETE /api/chart-images/:id', 'POST /api/consultation-records', 'PUT /api/consultation-records/:id/save',
    'DELETE /api/consultation-records/:id', 'PATCH /api/queue/reorder', 'POST /api/patients/ai-extract', 'POST /api/patients/ai-create',
  ],
  admin: [
    'PATCH /api/patients/:id/verify', 'PATCH /api/consultation-records/:id/doctor-notes', 'POST /api/prescriptions', 'PUT /api/prescriptions/:id',
    'DELETE /api/prescriptions/:id', 'PATCH /api/queue/:id/done', 'POST /api/queue/reset',
  ],
  superadmin: [
    'GET /api/patients/archived/list', 'POST /api/patients/:id/restore', 'DELETE /api/patients/:id/permanent', 'GET /api/admin/appointment-audit/status-log',
    'GET /api/auth/users', 'DELETE /api/auth/users/:id', 'PATCH /api/auth/users/:id/disable', 'PATCH /api/auth/users/:id/enable', 'PATCH /api/auth/users/:id/approve',
    'PATCH /api/auth/users/:id/reset-mfa', 'PATCH /api/auth/users/:id/unlock', 'PATCH /api/auth/users/:id/reset-password',
    'GET /api/auth/google-whitelist', 'POST /api/auth/google-whitelist', 'DELETE /api/auth/google-whitelist/:email',
  ],
};
const PEOPLE = { staff: 'staff-001', admin: 'doctor-001', superadmin: 'superadmin-001' };

const folder = mkdtempSync(path.join(tmpdir(), 'abccare-access-'));
let db: Awaited<ReturnType<typeof startTestDb>>;
let app: Awaited<ReturnType<typeof startTestServer>>;

before(async () => { db = await startTestDb(); app = await startTestServer(folder, db.url); });
after(async () => { await app?.stop(); await db?.stop(); rmSync(folder, { recursive: true, force: true }); });

async function call(route: string, role?: keyof typeof PEOPLE) {
  const [method, url] = route.split(' ');
  const cookie = role && `abccare_session=${jwt.sign({ userId: PEOPLE[role], email: `${role}@test.local`, role }, JWT_SECRET)}`;
  const res = await fetch(app.base + url.replace(/:\w+/g, 'none'), {
    method, headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) }, body: method === 'GET' ? undefined : '{}',
  });
  return { status: res.status, text: await res.text() };
}

test('every route is in the list', () => {
  const routes = (file: string, start: RegExp, prefix = '') =>
    [...readFileSync(file, 'utf8').matchAll(start)].map(([, method, url]) => `${method.toUpperCase()} ${prefix}${url}`);
  const found = [
    ...routes('server.ts', /\bapp\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]+)/g),
    ...routes('src/auth/authRoutes.ts', /\brouter\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]+)/g, '/api/auth'),
  ].flatMap(route => (!route.includes('${') ? [route]
    : (route.includes('disabled ?') ? ['disable', 'enable'] : ['approve', 'reset-mfa', 'unlock']).map(name => `PATCH /api/auth/users/:id/${name}`)));
  assert.deepEqual([...new Set(found)].sort(), [...PUBLIC, ...Object.values(ROLES).flat()].sort());
});

test('without signing in, only the public routes answer', async () => {
  for (const route of Object.values(ROLES).flat()) assert.equal((await call(route)).status, 401, route);
  assert.equal((await fetch(`${app.base}/uploads/patients/any.png`)).status, 401);
});

for (const role of ['staff', 'admin', 'superadmin'] as const) {
  test(`${role} can use only the routes of this role`, async () => {
    for (const [roles, routes] of Object.entries(ROLES)) {
      const allowed = roles.split(' ').includes(role);
      for (const route of routes) {
        const { status, text } = await call(route, role);
        const refused = status === 403 && /Insufficient permissions|Superadmin access required/.test(text);
        assert.equal(refused, !allowed, `${route}: ${status} ${text.slice(0, 100)}`);
        assert.notEqual(status, 401, route);
        assert.ok(status < 500 || status === 503, `${route}: ${status} ${text.slice(0, 100)}`); // 503: AI and email are off
      }
    }
  });
}
