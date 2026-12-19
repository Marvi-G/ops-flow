// Runs once before any test file. The tests create, change and delete records, so they
// must never run against a real database: anything that is not on this computer is refused.
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

export default function setup() {
  // Load .env here, so the address checked below is the one the tests will really use
  // (a variable that is already set wins over the file, as it does for Prisma)
  try {
    process.loadEnvFile('.env');
  } catch {
    // No .env file: DATABASE_URL has to come from the environment
  }

  let host: string | undefined;
  try {
    host = new URL(process.env.DATABASE_URL ?? '').hostname;
  } catch {
    host = undefined;
  }

  // Refuses when unsure, too: a missing or unreadable address is not a local one
  if (!host || !LOCAL_HOSTS.includes(host)) {
    throw new Error(
      'Tests not started: DATABASE_URL does not point at a database on this computer. ' +
        'The tests write and delete data, so switch apps/api/.env to your local database.'
    );
  }
}
