import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../shared/infrastructure/database/prisma.service';
import { HistoryInsightRepository } from '../../interview-history/infrastructure/history-insight.repo';
import { InterviewHistoryRepository } from '../../interview-history/infrastructure/interview-history.repo';
import { InterviewStatsRepository } from '../../interview-history/infrastructure/interview-stats.repo';
import { QuestionBankRepository } from '../../question-bank/infrastructure/question-bank.repo';
import { QuestionGenerationRepository } from '../../question-generation/infrastructure/question-generation.repo';
import { ScoringRepository } from '../../scoring/infrastructure/scoring.repo';
import { CheatLogRepository } from './cheat-log.repo';
import { InterviewAnswerRepository } from './interview-answer.repo';
import { InterviewRepository } from './interview.repo';

jest.mock('../../../shared/infrastructure/database/prisma.service', () => ({
  PrismaService: class {},
}));
// Jest không nạp được Prisma client (ESM), giống interview-answer.repo.spec.ts.
jest.mock('../../../../generated/prisma/client', () => ({
  Prisma: { DbNull: 'DB_NULL_SENTINEL' },
}));

type QueryArgs = { where: Record<string, unknown> };

// Xóa mềm không có gì ép buộc ở tầng database: quên `deletedAt: null` ở một câu
// query là buổi đã xóa sống lại ở đó. Spec này gom mọi đường đi tới
// interview_sessions theo yêu cầu của người dùng hoặc worker.
describe('soft deleted interview sessions stay hidden', () => {
  const sessionQuery = {
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(null),
    findUnique: jest.fn(),
    update: jest.fn().mockResolvedValue({}),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    count: jest.fn().mockResolvedValue(0),
    aggregate: jest
      .fn()
      .mockResolvedValue({ _count: { _all: 0 }, _max: { completedAt: null } }),
  };
  const scoreAggregate = jest
    .fn()
    .mockResolvedValue({ _count: { _all: 0 }, _avg: {} });
  const answerCount = jest.fn().mockResolvedValue(0);
  const questionFindUnique = jest.fn().mockResolvedValue(null);
  const prisma = {
    interviewSession: sessionQuery,
    question: { findUnique: questionFindUnique },
    score: { aggregate: scoreAggregate },
    answer: { count: answerCount },
    $transaction: (run: (tx: unknown) => unknown) => run(prisma),
  };
  const db = prisma as unknown as PrismaService;

  const user = '00000000-0000-4000-8000-000000000001';
  const session = '00000000-0000-4000-8000-000000000003';
  const question = '00000000-0000-4000-8000-000000000004';
  const page = { pageNumber: 1, pageSize: 20 };

  const interview = new InterviewRepository(db);
  const history = new InterviewHistoryRepository(db);
  const cheatLog = new CheatLogRepository(db);
  const answer = new InterviewAnswerRepository(db);
  const questionBank = new QuestionBankRepository(db);
  const generation = new QuestionGenerationRepository(db);
  const scoring = new ScoringRepository(db);
  const stats = new InterviewStatsRepository(db);
  const insight = new HistoryInsightRepository(db);

  const cases: [string, () => Promise<unknown>][] = [
    ['session list', () => interview.getInterviewSessions(user, page)],
    ['start', () => interview.startInterviewSession(1, 1, new Date())],
    [
      'submit',
      () =>
        interview.submitInterviewSession(session, {
          cvSnapshot: {} as never,
          totalQuestions: 1,
          durationSeconds: 1,
          submittedAt: new Date(),
        }),
    ],
    ['authorize', () => interview.authorizeInterviewSession(session, user)],
    ['history list', () => history.getInterviewHistory(user, page, {})],
    ['history detail', () => history.getInterviewDetail(user, session)],
    ['cheat log', () => cheatLog.getSessionForCheatLog(user, session)],
    ['save answer', () => answer.saveAnswer(answerData())],
    ['question bank', () => questionBank.getSessionQuestions(user, session)],
    ['context', () => generation.getGenerationContext(session, user)],
    ['replace all', () => generation.replaceQuestions(1, [])],
    ['replace one', () => generation.replaceQuestion(1, question, {} as never)],
    ['questions', () => generation.getSessionQuestions(session, user)],
    ['scoring context', () => scoring.findSessionForScoring(session)],
    ['scoring result', () => scoring.findSessionResult(session)],
    ['scoring owner', () => scoring.getSessionOwnerUserId(session)],
    ['stats', () => stats.getInterviewStats(user, {}, 20)],
    ['insight fingerprint', () => insight.getHistoryFingerprint(user)],
    ['insight sessions', () => insight.getInsightSessions(user, 20)],
  ];

  function answerData() {
    return {
      userPublicId: user,
      sessionPublicId: session,
      questionPublicId: question,
      videoUrl: 'https://example.com/a.webm',
      transcript: null,
      durationSeconds: 1,
      emotionSummary: null,
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    // saveAnswer phải đi qua findUnique để tới câu updateMany khóa dòng.
    sessionQuery.findUnique.mockResolvedValue(null);
  });

  it.each(cases)('filters them out of: %s', async (name, run) => {
    if (name === 'save answer') {
      sessionQuery.findUnique.mockResolvedValue({ id: 1, userId: 1 });
    }

    await run();

    const queries = Object.values(sessionQuery).flatMap(
      (mock) => mock.mock.calls as [QueryArgs][],
    );
    expect(queries.length).toBeGreaterThan(0);
    for (const [args] of queries) {
      expect(args.where).toMatchObject({ deletedAt: null });
    }
  });

  it('filters them out of: answer authorization', async () => {
    await answer.getQuestionForUser(user, session, question);

    const [[args]] = questionFindUnique.mock.calls as [QueryArgs][];
    expect(args.where.session).toMatchObject({ deletedAt: null });
  });

  // Điểm trung bình và số câu đã trả lời đi tới session qua quan hệ.
  it('filters them out of: stats relations', async () => {
    await stats.getInterviewStats(user, {}, 20);

    const [[scores]] = scoreAggregate.mock.calls as [QueryArgs][];
    const [[answers]] = answerCount.mock.calls as [QueryArgs][];
    expect(scores.where.session).toMatchObject({ deletedAt: null });
    expect(answers.where.question).toMatchObject({
      session: { deletedAt: null },
    });
  });
});
