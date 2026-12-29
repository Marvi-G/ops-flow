import { incidentRepository } from './repository.js';
import { recordAudit, humanize } from '../audit/record.js';
import { notify } from '../notifications/notify.js';
import { NotFoundError, ValidationError } from '../../infrastructure/errors.js';
import type { CreateIncidentInput, UpdateIncidentInput, IncidentQueryInput } from './schemas.js';

export class IncidentService {
  async findAll(organizationId: string, query: IncidentQueryInput) {
    return incidentRepository.findAll(organizationId, query);
  }

  async findById(organizationId: string, id: string) {
    const incident = await incidentRepository.findById(organizationId, id);

    if (!incident) {
      throw new NotFoundError('Incident not found');
    }

    return incident;
  }

  /** Ids sent by the client must point at records of the caller's own organization. */
  private async assertReferences(
    organizationId: string,
    refs: { teamId?: string | null; assigneeId?: string | null; serviceIds?: string[] }
  ) {
    const invalid = await incidentRepository.findInvalidReferences(organizationId, refs);

    if (invalid.length > 0) {
      throw new ValidationError(
        'Some referenced records do not exist',
        Object.fromEntries(invalid.map((field) => [field, ['Not found in this organization']]))
      );
    }
  }

  async create(organizationId: string, userId: string, input: CreateIncidentInput) {
    await this.assertReferences(organizationId, input);
    const incident = await incidentRepository.create(organizationId, userId, input);

    await recordAudit({
      organizationId,
      userId,
      action: 'created',
      resourceType: 'incident',
      resourceId: incident.id,
      resourceLabel: `INC-${incident.number}`,
      details: incident.title,
    });

    await notify({
      organizationId,
      actorId: userId,
      recipientIds: [incident.assigneeId],
      type: 'assignment',
      title: `You were assigned INC-${incident.number}`,
      description: incident.title,
      link: `/incidents/${incident.id}`,
    });

    return incident;
  }

  async update(organizationId: string, id: string, userId: string, input: UpdateIncidentInput) {
    await this.assertReferences(organizationId, input);

    // What it looked like before, to describe what changed
    const before = await incidentRepository.findById(organizationId, id);
    if (!before) {
      throw new NotFoundError('Incident not found');
    }

    const incident = await incidentRepository.update(organizationId, id, userId, input);

    if (!incident) {
      throw new NotFoundError('Incident not found');
    }

    const base = {
      organizationId,
      userId,
      resourceType: 'incident' as const,
      resourceId: id,
      resourceLabel: `INC-${incident.number}`,
    };

    if (input.status !== undefined && input.status !== before.status) {
      await recordAudit({ ...base, action: 'changed status of', details: `from ${before.status} to ${input.status}` });
    }

    if (input.severity !== undefined && input.severity !== before.severity) {
      await recordAudit({ ...base, action: 'changed severity of', details: `from ${before.severity} to ${input.severity}` });
    }

    if (input.assigneeId !== undefined && input.assigneeId !== before.assigneeId) {
      if (incident.assignee) {
        await recordAudit({ ...base, action: 'assigned', details: `to ${incident.assignee.name}` });
      } else {
        await recordAudit({ ...base, action: 'unassigned', details: before.assignee ? `from ${before.assignee.name}` : undefined });
      }
    }

    if (input.teamId !== undefined && input.teamId !== before.teamId) {
      await recordAudit({ ...base, action: 'changed the team of', details: `to ${incident.team?.name ?? 'no team'}` });
    }

    const changed: string[] = [];
    if (input.title !== undefined && input.title !== before.title) changed.push('title');
    if (input.description !== undefined && input.description !== (before.description ?? '')) changed.push('description');
    if (input.serviceIds !== undefined) {
      const was = before.services.map((s) => s.id).sort().join();
      const now = incident.services.map((s) => s.id).sort().join();
      if (was !== now) changed.push('services');
    }
    if (changed.length > 0) {
      await recordAudit({ ...base, action: 'edited', details: `changed ${humanize(changed.join(', '))}` });
    }

    const link = `/incidents/${id}`;
    const newAssignee =
      input.assigneeId !== undefined && input.assigneeId !== before.assigneeId ? incident.assigneeId : null;

    if (newAssignee) {
      await notify({
        organizationId,
        actorId: userId,
        recipientIds: [newAssignee],
        type: 'assignment',
        title: `You were assigned INC-${incident.number}`,
        description: incident.title,
        link,
      });
    }

    const news: string[] = [];
    if (input.status !== undefined && input.status !== before.status) news.push(`is now ${input.status}`);
    if (input.severity !== undefined && input.severity !== before.severity) news.push(`is now ${input.severity} severity`);

    if (news.length > 0) {
      await notify({
        organizationId,
        actorId: userId,
        // Someone who was only just assigned has been told above already
        recipientIds: [incident.assigneeId, incident.createdById].filter((r) => r !== newAssignee),
        type: 'incident',
        title: `INC-${incident.number} ${news.join(' and ')}`,
        description: incident.title,
        link,
      });
    }

    return incident;
  }

  async addComment(organizationId: string, incidentId: string, userId: string, body: string) {
    const comment = await incidentRepository.addComment(organizationId, incidentId, userId, body);

    if (!comment) {
      throw new NotFoundError('Incident not found');
    }

    const incident = await incidentRepository.findSummary(organizationId, incidentId);

    await recordAudit({
      organizationId,
      userId,
      action: 'commented on',
      resourceType: 'incident',
      resourceId: incidentId,
      resourceLabel: incident ? `INC-${incident.number}` : undefined,
    });

    if (incident) {
      await notify({
        organizationId,
        actorId: userId,
        recipientIds: [incident.assigneeId, incident.createdById, ...incident.comments.map((c) => c.userId)],
        type: 'incident',
        title: `${comment.user.name} commented on INC-${incident.number}`,
        description: body.length > 140 ? `${body.slice(0, 137)}...` : body,
        link: `/incidents/${incidentId}`,
      });
    }

    return comment;
  }

  async getRelatedIncidents(organizationId: string, incidentId: string) {
    // Verify incident exists
    await this.findById(organizationId, incidentId);

    return incidentRepository.getRelatedIncidents(organizationId, incidentId);
  }
}

export const incidentService = new IncidentService();
