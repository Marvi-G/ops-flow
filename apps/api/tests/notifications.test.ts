import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import app from '../src/index.js';

const stamp = Date.now();

describe('Notifications and dashboard stats', () => {
  let admin: string;
  let alex: string;
  let viewer: string;
  let adminId: string;
  let alexId: string;

  const login = async (email: string, password: string) => {
    const res = await request(app).post('/api/auth/login').send({ email, password });
    return res.headers['set-cookie'][0] as string;
  };

  /** A person's notifications about one incident, so parallel test files don't interfere. */
  const about = async (cookie: string, incidentId: string) => {
    const res = await request(app).get('/api/notifications?limit=50').set('Cookie', cookie);
    return (res.body.data.items as any[]).filter((n) => n.link === `/incidents/${incidentId}`);
  };

  const createIncident = async (extra: Record<string, unknown> = {}) => {
    const res = await request(app)
      .post('/api/incidents')
      .set('Cookie', admin)
      .send({ title: `Notify ${stamp}`, severity: 'low', ...extra });
    return res.body.data;
  };

  beforeAll(async () => {
    admin = await login('admin@northstarlabs.io', 'admin');
    alex = await login('alex@northstarlabs.io', 'password123');
    viewer = await login('david@northstarlabs.io', 'password123');
    adminId = (await request(app).get('/api/auth/me').set('Cookie', admin)).body.data.user.id;
    alexId = (await request(app).get('/api/auth/me').set('Cookie', alex)).body.data.user.id;
  });

  it('tells the person who is assigned, and nobody about their own action', async () => {
    const incident = await createIncident({ assigneeId: alexId });

    const mine = await about(alex, incident.id);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ type: 'assignment', read: false, title: `You were assigned INC-${incident.number}` });
    expect(await about(admin, incident.id)).toHaveLength(0);

    const self = await createIncident({ assigneeId: adminId });
    expect(await about(admin, self.id)).toHaveLength(0);
  });

  it('tells the assignee about status, severity and comments', async () => {
    const incident = await createIncident({ assigneeId: alexId });

    await request(app).patch(`/api/incidents/${incident.id}`).set('Cookie', admin).send({ status: 'identified', severity: 'high' });
    await request(app).post(`/api/incidents/${incident.id}/comments`).set('Cookie', admin).send({ body: 'Looking now' });

    const titles = (await about(alex, incident.id)).map((n) => n.title);
    expect(titles).toContain(`INC-${incident.number} is now identified and is now high severity`);
    expect(titles.some((t) => t.endsWith(`commented on INC-${incident.number}`))).toBe(true);
  });

  it('tells the creator when someone else comments', async () => {
    const incident = await createIncident();

    await request(app).post(`/api/incidents/${incident.id}/comments`).set('Cookie', alex).send({ body: 'x'.repeat(200) });

    const mine = await about(admin, incident.id);
    expect(mine).toHaveLength(1);
    expect(mine[0].description).toHaveLength(140);
  });

  it('marks one as read, but only your own', async () => {
    const incident = await createIncident({ assigneeId: alexId });
    const [notification] = await about(alex, incident.id);

    const notYours = await request(app).patch(`/api/notifications/${notification.id}/read`).set('Cookie', admin);
    expect(notYours.status).toBe(404);

    const ok = await request(app).patch(`/api/notifications/${notification.id}/read`).set('Cookie', alex);
    expect(ok.status).toBe(204);
    expect((await about(alex, incident.id))[0].read).toBe(true);
  });

  it('marks everything as read', async () => {
    await createIncident({ assigneeId: alexId });

    const res = await request(app).post('/api/notifications/read-all').set('Cookie', alex);
    const after = await request(app).get('/api/notifications').set('Cookie', alex);

    expect(res.status).toBe(204);
    expect(after.body.data.items.every((n: any) => n.read)).toBe(true);
  });

  it('needs a sign-in, works for a viewer and validates input', async () => {
    const anonymous = await request(app).get('/api/notifications');
    const asViewer = await request(app).get('/api/notifications').set('Cookie', viewer);
    const badLimit = await request(app).get('/api/notifications?limit=500').set('Cookie', alex);
    const badId = await request(app).patch('/api/notifications/nope/read').set('Cookie', alex);

    expect([anonymous.status, asViewer.status, badLimit.status, badId.status]).toEqual([401, 200, 422, 422]);
  });

  it('serves the dashboard numbers', async () => {
    await createIncident({ severity: 'critical' });

    const res = await request(app).get('/api/dashboard/stats').set('Cookie', viewer);

    expect(res.status).toBe(200);
    expect(res.body.data.activeIncidents).toBeGreaterThan(0);
    expect(res.body.data.criticalIncidents).toBeGreaterThan(0);
    expect(res.body.data.criticalIncidents).toBeLessThanOrEqual(res.body.data.activeIncidents);
    expect(res.body.data.servicesAffected).toBeGreaterThanOrEqual(0);
    expect(res.body.data.uptime).toBeGreaterThan(0);
    expect(res.body.data.uptime).toBeLessThanOrEqual(100);
  });
});
