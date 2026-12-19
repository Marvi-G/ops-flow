import { teamRepository } from './repository.js';
import { recordAudit } from '../audit/record.js';
import { NotFoundError, ConflictError, ValidationError } from '../../infrastructure/errors.js';
import type {
  CreateTeamInput,
  UpdateTeamInput,
  AddTeamMemberInput,
  UpdateTeamMemberInput,
} from './schemas.js';

export class TeamService {
  async findAll(organizationId: string) {
    return teamRepository.findAll(organizationId);
  }

  async findById(organizationId: string, id: string) {
    const team = await teamRepository.findById(organizationId, id);
    if (!team) {
      throw new NotFoundError('Team not found');
    }
    return team;
  }

  private async assertNameFree(organizationId: string, name: string, exceptId?: string) {
    if (await teamRepository.nameTaken(organizationId, name, exceptId)) {
      throw new ConflictError('A team with this name already exists', 'DUPLICATE_NAME');
    }
  }

  async create(organizationId: string, input: CreateTeamInput, actorId: string) {
    await this.assertNameFree(organizationId, input.name);

    const created = await teamRepository.create(organizationId, input);
    const team = await this.findById(organizationId, created.id);

    await recordAudit({
      organizationId,
      userId: actorId,
      action: 'created',
      resourceType: 'team',
      resourceId: team.id,
      resourceLabel: team.name,
    });

    return team;
  }

  async update(organizationId: string, id: string, input: UpdateTeamInput, actorId: string) {
    const before = await this.findById(organizationId, id);
    if (input.name) {
      await this.assertNameFree(organizationId, input.name, id);
    }

    await teamRepository.update(organizationId, id, input);
    const after = await this.findById(organizationId, id);

    const base = {
      organizationId,
      userId: actorId,
      resourceType: 'team' as const,
      resourceId: id,
      resourceLabel: after.name,
    };

    if (input.onCallStatus !== undefined && input.onCallStatus !== before.onCallStatus) {
      await recordAudit({
        ...base,
        action: 'changed on-call status of',
        details: `to ${input.onCallStatus === 'active' ? 'on call' : 'off call'}`,
      });
    }

    const changed: string[] = [];
    if (input.name !== undefined && input.name !== before.name) changed.push('name');
    if (input.description !== undefined && input.description !== (before.description ?? '')) changed.push('description');
    if (changed.length > 0) {
      await recordAudit({ ...base, action: 'updated', details: `changed ${changed.join(', ')}` });
    }

    return after;
  }

  async delete(organizationId: string, id: string, actorId: string) {
    const team = await this.findById(organizationId, id);

    // Deleting would silently strip the team from its projects and from incident history
    const projects = team._count.projects;
    if (projects > 0) {
      throw new ConflictError(
        `This team still owns ${projects} project${projects === 1 ? '' : 's'}. Move them to another team first.`,
        'TEAM_HAS_PROJECTS'
      );
    }

    const incidents = await teamRepository.countIncidents(organizationId, id);
    if (incidents > 0) {
      throw new ConflictError(
        `This team is on ${incidents} incident${incidents === 1 ? '' : 's'}, so it can't be deleted. Remove its members instead.`,
        'TEAM_HAS_INCIDENTS'
      );
    }

    await teamRepository.delete(organizationId, id);

    await recordAudit({
      organizationId,
      userId: actorId,
      action: 'deleted',
      resourceType: 'team',
      resourceId: id,
      resourceLabel: team.name,
    });
  }

  async addMember(organizationId: string, teamId: string, input: AddTeamMemberInput, actorId: string) {
    const team = await this.findById(organizationId, teamId);

    // Only people who belong to this organization can join its teams
    if (!(await teamRepository.isOrganizationMember(organizationId, input.userId))) {
      throw new ValidationError('That person is not a member of this organization', {
        userId: ['Not a member of this organization'],
      });
    }

    if (team.members.some((m) => m.user.id === input.userId)) {
      throw new ConflictError('User is already a member of this team');
    }

    await teamRepository.addMember(teamId, input.userId, input.role);
    const updated = await this.findById(organizationId, teamId);

    await recordAudit({
      organizationId,
      userId: actorId,
      action: 'added a member to',
      resourceType: 'team',
      resourceId: teamId,
      resourceLabel: updated.name,
      details: updated.members.find((m) => m.user.id === input.userId)?.user.name,
    });

    return updated;
  }

  async updateMemberRole(
    organizationId: string,
    teamId: string,
    userId: string,
    input: UpdateTeamMemberInput,
    actorId: string
  ) {
    const team = await this.findById(organizationId, teamId);
    const member = team.members.find((m) => m.user.id === userId);

    if (!member) {
      throw new NotFoundError('User is not a member of this team');
    }

    await teamRepository.updateMemberRole(teamId, userId, input.role);

    if (member.role !== input.role) {
      await recordAudit({
        organizationId,
        userId: actorId,
        action: "changed a member's role in",
        resourceType: 'team',
        resourceId: teamId,
        resourceLabel: team.name,
        details: `${member.user.name} to ${input.role === 'lead' ? 'team lead' : 'member'}`,
      });
    }

    return this.findById(organizationId, teamId);
  }

  async removeMember(organizationId: string, teamId: string, userId: string, actorId: string) {
    const team = await this.findById(organizationId, teamId);
    const member = team.members.find((m) => m.user.id === userId);

    if (!member) {
      throw new NotFoundError('User is not a member of this team');
    }

    await teamRepository.removeMember(teamId, userId);

    await recordAudit({
      organizationId,
      userId: actorId,
      action: 'removed a member from',
      resourceType: 'team',
      resourceId: teamId,
      resourceLabel: team.name,
      details: member.user.name,
    });
  }
}

export const teamService = new TeamService();
