import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../generated/prisma/client';
import { MAX_QUESTION_CONTENT_LENGTH } from '../src/modules/question-generation/domain/constants/question-generation.constants';
import { hashQuestionContent } from '../src/modules/question-bank/domain/question-content';
import { STARTER_SYSTEM_QUESTIONS } from './data/system-questions';

// Same rule as promote-admin.ts, kept local so the two scripts stay independent.
function parseEmailArg(args: readonly string[]): string | null {
  const email = args[0]?.trim().toLowerCase();
  return email && email.includes('@') ? email : null;
}

/**
 * Adds the starter questions to the shared bank. Insert-only and idempotent:
 * a question whose normalized content already exists is skipped, nothing is
 * updated or deleted. The given admin is recorded as the creator.
 *
 * Usage: npm run seed:system-questions -- <admin-email>
 */
async function main(): Promise<number> {
  const email = parseEmailArg(process.argv.slice(2));
  if (!email) {
    console.error('Usage: npm run seed:system-questions -- <admin-email>');
    return 1;
  }

  const tooLong = STARTER_SYSTEM_QUESTIONS.filter(
    (q) => q.content.trim().length > MAX_QUESTION_CONTENT_LENGTH,
  );
  if (tooLong.length > 0) {
    console.error(
      `${tooLong.length} question(s) exceed ${MAX_QUESTION_CONTENT_LENGTH} characters`,
    );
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
    const admin = await prisma.user.findUnique({
      where: { email },
      select: { id: true, role: true },
    });
    if (!admin) {
      console.error(`No user found with email ${email}`);
      return 1;
    }
    if (admin.role !== 'ADMIN') {
      console.error(
        `${email} is not ADMIN. Run: npm run admin:promote -- ${email}`,
      );
      return 1;
    }

    const { count } = await prisma.systemQuestionBankItem.createMany({
      data: STARTER_SYSTEM_QUESTIONS.map((q) => ({
        content: q.content.trim(),
        contentHash: hashQuestionContent(q.content),
        domain: q.domain,
        difficulty: q.difficulty,
        createdById: admin.id,
      })),
      skipDuplicates: true,
    });
    const skipped = STARTER_SYSTEM_QUESTIONS.length - count;
    console.log(
      `Added ${count} question(s) to the shared bank, skipped ${skipped} already present`,
    );
    return 0;
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(
      'Failed to seed the shared bank:',
      error instanceof Error ? error.message : 'unknown error',
    );
    process.exit(1);
  });
