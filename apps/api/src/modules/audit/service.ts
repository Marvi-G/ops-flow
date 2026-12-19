import { auditRepository } from './repository.js';
import type { AuditQueryInput } from './schemas.js';

export class AuditService {
  async findAll(organizationId: string, query: AuditQueryInput) {
    return auditRepository.findAll(organizationId, query);
  }
}

export const auditService = new AuditService();
