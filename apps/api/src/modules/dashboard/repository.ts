import { getDatabase } from '../../infrastructure/database/index.js';

const CLOSED_STATUSES = ['resolved', 'postmortem'];

export class DashboardRepository {
  /** Counted in the database, so the numbers stay right however many incidents there are. */
  async getStats(organizationId: string) {
    const db = getDatabase();
    const active = { organizationId, status: { notIn: CLOSED_STATUSES } };

    const [activeIncidents, criticalIncidents, servicesAffected, uptime] = await Promise.all([
      db.incident.count({ where: active }),
      db.incident.count({ where: { ...active, severity: 'critical' } }),
      db.service.count({ where: { organizationId, incidents: { some: { incident: active } } } }),
      // Services that were never measured report 0 and shouldn't drag the average down
      db.service.aggregate({ where: { organizationId, uptime: { gt: 0 } }, _avg: { uptime: true } }),
    ]);

    return {
      activeIncidents,
      criticalIncidents,
      servicesAffected,
      uptime: Math.round(Number(uptime._avg.uptime ?? 0) * 100) / 100,
    };
  }
}

export const dashboardRepository = new DashboardRepository();
