// Fills an empty activity log from the incident timelines that already exist, WITHOUT
// wiping anything (unlike seed.ts). Does nothing if the log already has entries.
//   npm run db:backfill-audit
import { PrismaClient } from '@prisma/client';
import { backfillAudit } from './audit-history.js';

const prisma = new PrismaClient();

async function main() {
  const organization = await prisma.organization.findUnique({ where: { slug: 'northstar-labs' } });

  if (!organization) {
    throw new Error('Organization "northstar-labs" not found. Run the seed first.');
  }

  const written = await backfillAudit(prisma, organization.id);

  console.log(
    written > 0
      ? `✅ Wrote ${written} activity entries from the incident history`
      : 'Nothing to do: the activity log already has entries (or there is no incident history).'
  );
}

main()
  .catch((e) => {
    console.error('❌ Failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
