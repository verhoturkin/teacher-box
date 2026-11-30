import { request } from '@playwright/test';

/**
 * The existing scenarios start on the teacher's home page, so the first setup (ADR-0014) is marked
 * as done before them, the portal address (for the links it gives out) and the lesson price are set; the wizard itself is covered by
 * operations/reset-and-restore.spec.ts after a full reset.
 */
export default async function globalSetup(): Promise<void> {
  const baseURL = process.env['E2E_BASE_URL'] ?? 'http://localhost:8091';
  const api = await request.newContext({ baseURL });
  const password = process.env['E2E_TEACHER_PASSWORD'] ?? 'e2e-teacher-pass';
  const signedIn = await api.post('/api/auth/login', { data: { login: 'teacher', password } });
  if (!signedIn.ok()) {
    throw new Error(`The teacher cannot sign in: ${String(signedIn.status())}`);
  }
  const { accessToken } = (await signedIn.json()) as { accessToken: string };
  const setup = await api.post('/api/teacher/portal/setup', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!setup.ok()) {
    throw new Error(`The first setup cannot be completed: ${String(setup.status())}`);
  }
  // The price of new students, as the teacher sets it in «Оплаты» (1 500 ₽).
  const price = await api.put('/api/teacher/billing/default-price', {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: { lessonPrice: 150_000 },
  });
  if (!price.ok()) {
    throw new Error(`The lesson price cannot be set: ${String(price.status())}`);
  }
  const admin = await api.post('/api/auth/login', {
    data: { login: 'admin', password: process.env['E2E_ADMIN_PASSWORD'] ?? 'e2e-admin-pass' },
  });
  if (!admin.ok()) {
    throw new Error(`The administrator cannot sign in: ${String(admin.status())}`);
  }
  const adminToken = ((await admin.json()) as { accessToken: string }).accessToken;
  const address = await api.put('/api/admin/portal', {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { address: baseURL },
  });
  if (!address.ok()) {
    throw new Error(`The portal address cannot be set: ${String(address.status())}`);
  }
  await api.dispose();
}
