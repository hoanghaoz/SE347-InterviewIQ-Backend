import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../generated/prisma/client';

/** Returns the normalized email from argv (after the script name), or null if missing/invalid. */
export function parseEmailArg(args: readonly string[]): string | null {
  const email = args[0]?.trim().toLowerCase();
  if (!email || !email.includes('@')) return null;
  return email;
}

async function main(): Promise<number> {
  const email = parseEmailArg(process.argv.slice(2));
  if (!email) {
    console.error('Usage: npm run admin:promote -- <email>');
    return 1;
  }

  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('DATABASE_URL environment variable is not set');
    return 1;
  }

  const pool = new Pool({ connectionString });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { role: true },
    });
    if (!user) {
      console.error(`No user found with email ${email}`);
      return 1;
    }
    if (user.role === 'ADMIN') {
      console.log(`${email} is already ADMIN`);
      return 0;
    }
    await prisma.user.update({ where: { email }, data: { role: 'ADMIN' } });
    console.log(`Promoted ${email} to ADMIN`);
    return 0;
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

if (require.main === module) {
  main()
    .then((code) => process.exit(code))
    .catch(() => {
      console.error('Could not promote the user (database error)');
      process.exit(1);
    });
}
