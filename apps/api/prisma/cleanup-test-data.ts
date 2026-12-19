// Removes records the API tests leave behind if they are ever run against a real database.
// By default it only LISTS what it found. Nothing is deleted without --delete:
//   npx tsx prisma/cleanup-test-data.ts
//   npx tsx prisma/cleanup-test-data.ts --delete
// It uses DATABASE_URL, so read the list before deleting anything.
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const reallyDelete = process.argv.includes('--delete');

// The exact titles and name patterns used in tests/*.test.ts
const incidentTitle = [
  /^Test incident from API$/,
  /^Write path test$/,
  /^Concurrent$/,
  /^Assigned to a leaver \d{13}$/,
  /^(Searchable|Audited|Quiet|Left behind) \d{13}$/,
];
const projectName = [/^Write test \d{13}( x)?$/i, /^Role probe( 2)? \d{13}$/, /^Audit project \d{13}$/];
const serviceName = [/^Write test service \d{13}( x)?$/i, /^Audit service \d{13}$/];
const teamName = [/^Write test team \d{13}$/i, /^Audit team \d{13}$/];
const testEmail = /^tmp-[a-z-]+-\d{13}@example\.test$/;
const testSlug = /^(temp-org|backfill)-\d{13}$/;

const matches = (value: string, patterns: RegExp[]) => patterns.some((p) => p.test(value));

async function main() {
  const organization = await prisma.organization.findUniqueOrThrow({ where: { slug: 'northstar-labs' } });
  const organizationId = organization.id;
  const scope = { where: { organizationId } };

  const incidents = (await prisma.incident.findMany(scope)).filter((i) => matches(i.title, incidentTitle));
  const projects = (await prisma.project.findMany(scope)).filter((p) => matches(p.name, projectName));
  const services = (await prisma.service.findMany(scope)).filter((s) => matches(s.name, serviceName));
  const teams = (await prisma.team.findMany(scope)).filter((t) => matches(t.name, teamName));
  const users = (await prisma.user.findMany()).filter((u) => testEmail.test(u.email));
  const organizations = (await prisma.organization.findMany()).filter((o) => testSlug.test(o.slug));

  // Activity entries: about the records above, or naming something the tests already deleted
  const ids = new Set([...incidents, ...projects, ...services, ...teams, ...users].map((r) => r.id));
  // The tests' temporary people are already gone, so their entries are found by wording
  const tempPerson = [/^Temp (member|admin|gone|Profile)\b/, /^from Temp Profile to /];
  const activity = (await prisma.auditLog.findMany(scope)).filter(
    (entry) =>
      ids.has(entry.resourceId) ||
      matches(entry.resourceLabel ?? '', [...projectName, ...serviceName, ...teamName, ...tempPerson]) ||
      matches(entry.details ?? '', tempPerson) ||
      // Left by a deleted account. The app itself has no way to delete one.
      (entry.resourceType === 'user' && entry.userId === null)
  );

  console.log(`\nFound in "${organization.name}":`);
  for (const i of incidents) console.log(`  incident      INC-${i.number}  ${i.title}  (${i.createdAt.toISOString()})`);
  for (const p of projects) console.log(`  project       ${p.name}`);
  for (const s of services) console.log(`  service       ${s.name}`);
  for (const t of teams) console.log(`  team          ${t.name}`);
  for (const u of users) console.log(`  user          ${u.email}`);
  for (const o of organizations) console.log(`  organization  ${o.slug}`);
  console.log(`  activity      ${activity.length} entries`);

  if (!reallyDelete) {
    console.log('\nNothing was deleted. Check the list, then run again with --delete.');
    return;
  }

  const idsOf = (rows: { id: string }[]) => ({ where: { id: { in: rows.map((r) => r.id) } } });

  // Incidents go before users: an incident cannot outlive its creator
  await prisma.$transaction([
    prisma.auditLog.deleteMany(idsOf(activity)),
    prisma.incident.deleteMany(idsOf(incidents)),
    prisma.service.deleteMany(idsOf(services)),
    prisma.project.deleteMany(idsOf(projects)),
    prisma.team.deleteMany(idsOf(teams)),
    prisma.user.deleteMany(idsOf(users)),
    prisma.organization.deleteMany(idsOf(organizations)),
  ]);

  console.log('\nDeleted.');
}

main()
  .catch((e) => {
    console.error('❌ Failed:', e.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
