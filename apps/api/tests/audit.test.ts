import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import app from '../src/index.js';
import { getDatabase } from '../src/infrastructure/database/index.js';
import { backfillAudit } from '../prisma/audit-history.js';

const stamp = Date.now();

describe('Activity log', () => {
  const db = getDatabase();
  let admin: string;
  let owner: string;
  let viewer: string;
  let adminId: string;

  const login = async (email: string, password: string) => {
    const res = await request(app).post('/api/auth/login').send({ email, password });
    return res.headers['set-cookie'][0] as string;
  };

  /** Entries for one record, newest first. Filtering by id keeps parallel test files out of the way. */
  const entriesFor = async (resourceId: string, search?: string) => {
    const res = await request(app).get('/api/audit').query({ pageSize: 100, ...(search ? { search } : {}) }).set('Cookie', admin);
    return (res.body.data as any[]).filter((e) => e.resourceId === resourceId);
  };

  beforeAll(async () => {
    admin = await login('admin@northstarlabs.io', 'admin');
    owner = await login('john@northstarlabs.io', 'password123');
    viewer = await login('david@northstarlabs.io', 'password123');
    const me = await request(app).get('/api/auth/me').set('Cookie', admin);
    adminId = me.body.data.user.id;
  });

  describe('GET /api/audit', () => {
    it('lists entries newest first, with who did it, and paginates', async () => {
      const res = await request(app).get('/api/audit?pageSize=5').set('Cookie', admin);

      expect(res.status).toBe(200);
      expect(res.body.meta.pageSize).toBe(5);
      expect(res.body.meta.total).toBeGreaterThan(0);
      expect(res.body.data.length).toBeLessThanOrEqual(5);

      const times = res.body.data.map((e: any) => new Date(e.createdAt).getTime());
      expect(times).toEqual([...times].sort((a: number, b: number) => b - a));
      expect(res.body.data[0].user).toMatchObject({ id: expect.any(String), name: expect.any(String) });
    });

    it('filters by type, by person and by search text', async () => {
      const created = await request(app)
        .post('/api/incidents')
        .set('Cookie', admin)
        .send({ title: `Searchable ${stamp}`, severity: 'low' });
      const label = `INC-${created.body.data.number}`;

      const byType = await request(app).get('/api/audit?resourceType=incident&pageSize=100').set('Cookie', admin);
      const byPerson = await request(app).get(`/api/audit?userId=${adminId}&pageSize=100`).set('Cookie', admin);
      const bySearch = await request(app).get(`/api/audit?search=${encodeURIComponent(`Searchable ${stamp}`)}`).set('Cookie', admin);

      expect(byType.body.data.every((e: any) => e.resourceType === 'incident')).toBe(true);
      expect(byPerson.body.data.every((e: any) => e.userId === adminId)).toBe(true);
      expect(bySearch.body.data.some((e: any) => e.resourceLabel === label)).toBe(true);
    });

    it('rejects a bad type, a bad page size and a bad person id', async () => {
      const type = await request(app).get('/api/audit?resourceType=nope').set('Cookie', admin);
      const size = await request(app).get('/api/audit?pageSize=1000').set('Cookie', admin);
      const person = await request(app).get('/api/audit?userId=nope').set('Cookie', admin);

      expect([type.status, size.status, person.status]).toEqual([422, 422, 422]);
    });

    it('needs a sign-in and is readable by every role, including the viewer', async () => {
      const anonymous = await request(app).get('/api/audit');
      const asViewer = await request(app).get('/api/audit').set('Cookie', viewer);

      expect([anonymous.status, asViewer.status]).toEqual([401, 200]);
    });

    it('cannot be written to through the API', async () => {
      const post = await request(app).post('/api/audit').set('Cookie', admin).send({ action: 'x' });
      const del = await request(app).delete('/api/audit').set('Cookie', admin);

      expect([post.status, del.status]).toEqual([404, 404]);
    });
  });

  describe('what gets recorded', () => {
    it('incidents: created, status, severity, assignment, comment', async () => {
      const users = await request(app).get('/api/users').set('Cookie', admin);
      const assignee = users.body.data.find((u: any) => u.email === 'alex@northstarlabs.io');

      const created = await request(app)
        .post('/api/incidents')
        .set('Cookie', admin)
        .send({ title: `Audited ${stamp}`, severity: 'medium' });
      const id = created.body.data.id;
      const label = `INC-${created.body.data.number}`;

      await request(app).patch(`/api/incidents/${id}`).set('Cookie', admin).send({ status: 'identified', severity: 'critical', assigneeId: assignee.id });
      await request(app).patch(`/api/incidents/${id}`).set('Cookie', admin).send({ assigneeId: null });
      await request(app).post(`/api/incidents/${id}/comments`).set('Cookie', admin).send({ body: 'Looking into it' });

      const entries = await entriesFor(id, label);
      const summary = entries.map((e) => `${e.action}|${e.details ?? ''}`);

      expect(entries.every((e) => e.resourceType === 'incident' && e.resourceLabel === label && e.userId === adminId)).toBe(true);
      expect(summary).toEqual(expect.arrayContaining([
        `created|Audited ${stamp}`,
        'changed status of|from investigating to identified',
        'changed severity of|from medium to critical',
        `assigned|to ${assignee.name}`,
        `unassigned|from ${assignee.name}`,
        'commented on|',
      ]));
    });

    it('does not record an edit that changed nothing, or one that failed', async () => {
      const created = await request(app).post('/api/incidents').set('Cookie', admin).send({ title: `Quiet ${stamp}`, severity: 'low' });
      const id = created.body.data.id;
      const before = (await entriesFor(id)).length;

      await request(app).patch(`/api/incidents/${id}`).set('Cookie', admin).send({ severity: 'low', status: 'investigating' });
      await request(app).patch(`/api/incidents/${id}`).set('Cookie', viewer).send({ severity: 'high' });
      await request(app).patch(`/api/incidents/${id}`).set('Cookie', admin).send({ teamId: '11111111-1111-4111-8111-111111111111' });

      expect((await entriesFor(id)).length).toBe(before);
    });

    it('projects and services: created, changed, deleted, and nothing for a refused duplicate', async () => {
      const project = await request(app).post('/api/projects').set('Cookie', admin).send({ name: `Audit project ${stamp}` });
      const projectId = project.body.data.id;
      await request(app).post('/api/projects').set('Cookie', admin).send({ name: `Audit project ${stamp}` });
      await request(app).patch(`/api/projects/${projectId}`).set('Cookie', admin).send({ status: 'maintenance', description: 'New text' });
      await request(app).delete(`/api/projects/${projectId}`).set('Cookie', admin);

      const service = await request(app).post('/api/services').set('Cookie', admin).send({ name: `Audit service ${stamp}` });
      const serviceId = service.body.data.id;
      await request(app).patch(`/api/services/${serviceId}`).set('Cookie', admin).send({ status: 'partial_outage' });
      await request(app).delete(`/api/services/${serviceId}`).set('Cookie', admin);

      const p = (await entriesFor(projectId)).map((e) => `${e.action}|${e.details ?? ''}`);
      const s = (await entriesFor(serviceId)).map((e) => `${e.action}|${e.details ?? ''}`);

      expect(p).toHaveLength(4);
      expect(p).toEqual(expect.arrayContaining([
        'created|',
        'changed status of|from active to maintenance',
        'updated|changed description',
        'deleted|',
      ]));
      expect(s).toEqual(expect.arrayContaining(['created|', 'changed status of|from operational to partial outage', 'deleted|']));
    });

    it('teams: created, members added, promoted and removed, deleted', async () => {
      const team = await request(app).post('/api/teams').set('Cookie', admin).send({ name: `Audit team ${stamp}` });
      const teamId = team.body.data.id;
      const users = await request(app).get('/api/users').set('Cookie', admin);
      const person = users.body.data[0];

      await request(app).post(`/api/teams/${teamId}/members`).set('Cookie', admin).send({ userId: person.id });
      await request(app).patch(`/api/teams/${teamId}/members/${person.id}`).set('Cookie', admin).send({ role: 'lead' });
      await request(app).delete(`/api/teams/${teamId}/members/${person.id}`).set('Cookie', admin);
      await request(app).patch(`/api/teams/${teamId}`).set('Cookie', admin).send({ onCallStatus: 'active' });
      await request(app).delete(`/api/teams/${teamId}`).set('Cookie', admin);

      const entries = (await entriesFor(teamId)).map((e) => `${e.action}|${e.details ?? ''}`);

      expect(entries).toEqual(expect.arrayContaining([
        'created|',
        `added a member to|${person.name}`,
        `changed a member's role in|${person.name} to team lead`,
        `removed a member from|${person.name}`,
        'changed on-call status of|to on call',
        'deleted|',
      ]));
    });

    it('members and profile: role change, removal, password change', async () => {
      const passwordHash = await bcrypt.hash('password123', 4);
      const org = await db.organization.findUniqueOrThrow({ where: { slug: 'northstar-labs' } });
      const person = await db.user.create({
        data: {
          email: `tmp-audit-${stamp}@example.test`,
          name: 'Audit Subject',
          passwordHash,
          memberships: { create: { organizationId: org.id, role: 'member' } },
        },
      });

      try {
        await request(app).patch(`/api/organizations/current/members/${person.id}`).set('Cookie', owner).send({ role: 'viewer' });
        const cookie = await login(person.email, 'password123');
        await request(app).post('/api/users/current/password').set('Cookie', cookie).send({ currentPassword: 'password123', newPassword: 'another-password-1' });
        await request(app).delete(`/api/organizations/current/members/${person.id}`).set('Cookie', owner);

        const entries = (await entriesFor(person.id)).map((e) => `${e.action}|${e.details ?? ''}|${e.user?.name}`);

        expect(entries).toEqual(expect.arrayContaining([
          expect.stringMatching(/^changed the role of\|from member to viewer\|/),
          'changed their password||Audit Subject',
          expect.stringMatching(/^removed\|from the organization\|/),
        ]));
      } finally {
        await db.user.delete({ where: { id: person.id } });
      }
    });

    it('keeps the entry, without a person, when the person is deleted', async () => {
      const passwordHash = await bcrypt.hash('password123', 4);
      const org = await db.organization.findUniqueOrThrow({ where: { slug: 'northstar-labs' } });
      const person = await db.user.create({
        data: { email: `tmp-gone-audit-${stamp}@example.test`, name: 'Soon Gone', passwordHash, memberships: { create: { organizationId: org.id, role: 'member' } } },
      });
      const cookie = await login(person.email, 'password123');
      // A project, not an incident: an incident keeps its creator, so that account couldn't be deleted
      const project = await request(app).post('/api/projects').set('Cookie', cookie).send({ name: `Audit project left ${stamp}` });

      await db.user.delete({ where: { id: person.id } });

      const entries = await entriesFor(project.body.data.id);
      await request(app).delete(`/api/projects/${project.body.data.id}`).set('Cookie', admin);

      expect(entries).toHaveLength(1);
      expect(entries[0].userId).toBeNull();
      expect(entries[0].user).toBeNull();
    });
  });

  describe('backfillAudit', () => {
    it('writes history from incident timelines once, and not again', async () => {
      const org = await db.organization.create({ data: { name: 'Backfill org', slug: `backfill-${stamp}` } });
      const person = await db.user.create({
        data: { email: `tmp-backfill-${stamp}@example.test`, name: 'History Writer', passwordHash: 'x' },
      });

      try {
        const incident = await db.incident.create({
          data: { organizationId: org.id, number: 1, title: 'Old outage', severity: 'high', createdById: person.id },
        });
        await db.incidentEvent.createMany({
          data: [
            { incidentId: incident.id, userId: person.id, type: 'created', title: 'Incident created' },
            { incidentId: incident.id, userId: person.id, type: 'assigned', title: 'Alex assigned as responder' },
            { incidentId: incident.id, userId: person.id, type: 'status_change', title: 'Status changed to Investigating' },
            { incidentId: incident.id, userId: person.id, type: 'severity_change', title: 'Severity changed from medium to high' },
            { incidentId: incident.id, userId: person.id, type: 'comment', title: 'Comment added' },
          ],
        });

        const first = await backfillAudit(db, org.id);
        const second = await backfillAudit(db, org.id);
        const rows = await db.auditLog.findMany({ where: { organizationId: org.id } });
        const summary = rows.map((r) => `${r.action}|${r.details ?? ''}`);

        expect([first, second]).toEqual([5, 0]);
        expect(rows.every((r) => r.resourceLabel === 'INC-1' && r.userId === person.id)).toBe(true);
        expect(summary).toEqual(expect.arrayContaining([
          'created|Old outage',
          'assigned|to Alex',
          'changed status of|to investigating',
          'changed severity of|from medium to high',
          'commented on|',
        ]));
      } finally {
        await db.organization.delete({ where: { id: org.id } });
        await db.user.delete({ where: { id: person.id } });
      }
    });
  });
});
