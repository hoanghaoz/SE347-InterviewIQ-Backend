import { SCORING_LIMITS } from './constants/scoring.constants';
import { FeedbackCategory } from './enums/scoring-enum';
import { ScoringDomainError } from './errors/scoring-domain.error';
import { validateScoringRubric } from './scoring-rubric.validator';

describe('validateScoringRubric', () => {
  const validPayload = {
    contentScore: 8.5,
    relevanceScore: 8.0,
    confidenceScore: 7.5,
    overallScore: 9.9,
    overallFeedback:
      'Ứng viên nắm vững kiến thức chuyên môn và trả lời đúng trọng tâm.',
    strengths: [
      {
        category: 'TECHNICAL_KNOWLEDGE',
        title: 'Hiểu sâu kiến trúc NestJS',
        description: 'Giải thích rõ cơ chế Dependency Injection và Module.',
      },
    ],
    improvements: [
      {
        category: 'COMMUNICATION',
        title: 'Cần trình bày ngắn gọn hơn',
        description: 'Phần mở đầu câu trả lời số 2 còn hơi dài.',
        suggestion: 'Áp dụng cấu trúc STAR trong 60-90 giây.',
      },
    ],
  };

  it('should validate a valid rubric payload and compute deterministic overallScore (0.4/0.4/0.2)', () => {
    const result = validateScoringRubric(validPayload);

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value.contentScore).toBe(8.5);
      expect(result.value.relevanceScore).toBe(8.0);
      expect(result.value.confidenceScore).toBe(7.5);
      expect(result.value.overallScore).toBe(8.1);
      expect(result.value.overallFeedback).toBe(
        'Ứng viên nắm vững kiến thức chuyên môn và trả lời đúng trọng tâm.',
      );
      expect(result.value.strengths).toEqual([
        {
          category: FeedbackCategory.TECHNICAL_KNOWLEDGE,
          title: 'Hiểu sâu kiến trúc NestJS',
          description: 'Giải thích rõ cơ chế Dependency Injection và Module.',
        },
      ]);
      expect(result.value.improvements).toEqual([
        {
          category: FeedbackCategory.COMMUNICATION,
          title: 'Cần trình bày ngắn gọn hơn',
          description: 'Phần mở đầu câu trả lời số 2 còn hơi dài.',
          suggestion: 'Áp dụng cấu trúc STAR trong 60-90 giây.',
        },
      ]);
    }
  });

  it('should clamp slightly out-of-range scores to [0, 10] and round to 1 decimal place', () => {
    const result = validateScoringRubric({
      ...validPayload,
      contentScore: 10.4,
      relevanceScore: -0.5,
      confidenceScore: 8.56,
    });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value.contentScore).toBe(10);
      expect(result.value.relevanceScore).toBe(0);
      expect(result.value.confidenceScore).toBe(8.6);
      expect(result.value.overallScore).toBe(5.7);
    }
  });

  it('should reject NaN, string scores, null, or non-object payloads', () => {
    expect(validateScoringRubric(null).isErr()).toBe(true);
    expect(validateScoringRubric('invalid').isErr()).toBe(true);

    const nanScore = validateScoringRubric({
      ...validPayload,
      contentScore: Number.NaN,
    });
    expect(nanScore.isErr()).toBe(true);
    if (nanScore.isErr()) {
      expect(nanScore.error.errorCode).toBe(ScoringDomainError.ScoreOutOfRange);
    }

    const stringScore = validateScoringRubric({
      ...validPayload,
      relevanceScore: '8.5',
    });
    expect(stringScore.isErr()).toBe(true);
    if (stringScore.isErr()) {
      expect(stringScore.error.errorCode).toBe(
        ScoringDomainError.ScoreOutOfRange,
      );
    }

    const nullScore = validateScoringRubric({
      ...validPayload,
      confidenceScore: null,
    });
    expect(nullScore.isErr()).toBe(true);
    if (nullScore.isErr()) {
      expect(nullScore.error.errorCode).toBe(
        ScoringDomainError.ScoreOutOfRange,
      );
    }
  });

  it('should reject missing overallFeedback or overallFeedback containing only HTML tags/whitespace', () => {
    const missingFeedback = validateScoringRubric({
      ...validPayload,
      overallFeedback: undefined,
    });
    expect(missingFeedback.isErr()).toBe(true);
    if (missingFeedback.isErr()) {
      expect(missingFeedback.error.errorCode).toBe(
        ScoringDomainError.OverallFeedbackEmpty,
      );
    }

    const htmlOnlyFeedback = validateScoringRubric({
      ...validPayload,
      overallFeedback: '<b>   </b>',
    });
    expect(htmlOnlyFeedback.isErr()).toBe(true);
    if (htmlOnlyFeedback.isErr()) {
      expect(htmlOnlyFeedback.error.errorCode).toBe(
        ScoringDomainError.OverallFeedbackEmpty,
      );
    }
  });

  it('should strip null bytes, HTML tags (<script>, <b>), and Markdown syntax (** and #) from feedback fields', () => {
    const dirtyPayload = {
      ...validPayload,
      overallFeedback:
        '## **Nhận xét\u0000 tổng quan:** <script>alert(1)</script><b>Ứng viên</b> thể hiện tốt.',
      strengths: [
        {
          category: 'PROBLEM_SOLVING',
          title: '**Tư duy\u0000 giải quyết vấn đề**',
          description: '- <b>Phân tích</b> bottleneck rõ ràng.',
        },
      ],
      improvements: [
        {
          category: 'CONFIDENCE',
          title: '### <b>Sự tự tin</b>',
          description: '**Cần giữ nhịp độ** ổn định hơn.',
          suggestion:
            '<script></script>**Luyện tập** với đồng hồ bấm giờ\u0000.',
        },
      ],
    };

    const result = validateScoringRubric(dirtyPayload);

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value.overallFeedback).toBe(
        'Nhận xét tổng quan: alert(1)Ứng viên thể hiện tốt.',
      );
      expect(result.value.strengths[0].title).toBe('Tư duy giải quyết vấn đề');
      expect(result.value.strengths[0].description).toBe(
        'Phân tích bottleneck rõ ràng.',
      );
      expect(result.value.improvements[0].title).toBe('Sự tự tin');
      expect(result.value.improvements[0].description).toBe(
        'Cần giữ nhịp độ ổn định hơn.',
      );
      expect(result.value.improvements[0].suggestion).toBe(
        'Luyện tập với đồng hồ bấm giờ.',
      );
    }
  });

  it('should map unknown category to FeedbackCategory.COMMUNICATION and preserve all 6 standard categories', () => {
    const result = validateScoringRubric({
      ...validPayload,
      strengths: [
        {
          category: 'SOFT_SKILLS',
          title: 'Giao tiếp tốt',
          description: 'Trình bày rõ ràng.',
        },
        {
          category: 'RELEVANCE',
          title: 'Bám sát JD',
          description: 'Trả lời đúng trọng tâm.',
        },
        {
          category: 'EXPERIENCE',
          title: 'Kinh nghiệm thực tế',
          description: 'Có dẫn chứng dự án thật.',
        },
      ],
      improvements: [
        {
          category: 'UNKNOWN_CATEGORY',
          title: 'Quản lý thời gian',
          description: 'Trả lời hơi dài.',
        },
      ],
    });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value.strengths[0].category).toBe(
        FeedbackCategory.COMMUNICATION,
      );
      expect(result.value.strengths[1].category).toBe(
        FeedbackCategory.RELEVANCE,
      );
      expect(result.value.strengths[2].category).toBe(
        FeedbackCategory.EXPERIENCE,
      );
      expect(result.value.improvements[0].category).toBe(
        FeedbackCategory.COMMUNICATION,
      );
    }
  });

  it('should filter out feedback items missing title or description and limit to max 5 items', () => {
    const manyStrengths = Array.from({ length: 7 }, (_, i) => ({
      category: 'TECHNICAL_KNOWLEDGE',
      title: `Điểm mạnh ${i + 1}`,
      description: `Mô tả chi tiết ${i + 1}`,
    }));

    const result = validateScoringRubric({
      ...validPayload,
      strengths: [
        {
          category: 'TECHNICAL_KNOWLEDGE',
          title: '   ',
          description: 'Hợp lệ',
        },
        {
          category: 'TECHNICAL_KNOWLEDGE',
          title: 'Hợp lệ',
          description: '<b> </b>',
        },
        ...manyStrengths,
      ],
    });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value.strengths).toHaveLength(5);
      expect(result.value.strengths[0].title).toBe('Điểm mạnh 1');
      expect(result.value.strengths[4].title).toBe('Điểm mạnh 5');
    }
  });

  it('should reject non-array strengths and improvements with dedicated domain error codes', () => {
    for (const invalidStrengths of ['not-an-array', null, {}]) {
      const result = validateScoringRubric({
        ...validPayload,
        strengths: invalidStrengths,
      });

      expect(result.isErr()).toBe(true);
      if (result.isErr()) {
        expect(result.error.errorCode).toBe(
          ScoringDomainError.InvalidStrengths,
        );
      }
    }

    for (const invalidImprovements of ['not-an-array', null, 123]) {
      const result = validateScoringRubric({
        ...validPayload,
        improvements: invalidImprovements,
      });

      expect(result.isErr()).toBe(true);
      if (result.isErr()) {
        expect(result.error.errorCode).toBe(
          ScoringDomainError.InvalidImprovements,
        );
      }
    }
  });

  it('should reject Infinity and -Infinity scores', () => {
    const posInf = validateScoringRubric({
      ...validPayload,
      contentScore: Number.POSITIVE_INFINITY,
    });
    expect(posInf.isErr()).toBe(true);
    if (posInf.isErr()) {
      expect(posInf.error.errorCode).toBe(ScoringDomainError.ScoreOutOfRange);
    }

    const negInf = validateScoringRubric({
      ...validPayload,
      confidenceScore: Number.NEGATIVE_INFINITY,
    });
    expect(negInf.isErr()).toBe(true);
    if (negInf.isErr()) {
      expect(negInf.error.errorCode).toBe(ScoringDomainError.ScoreOutOfRange);
    }
  });

  it('should skip non-object items, fallback non-string categories, and cap improvements at maxFeedbackItems', () => {
    const manyImprovements = Array.from({ length: 7 }, (_, i) => ({
      category: i === 0 ? 123 : 'COMMUNICATION',
      title: `Cần cải thiện ${i + 1}`,
      description: `Chi tiết cải thiện ${i + 1}`,
      suggestion: i === 0 ? '   ' : `Gợi ý ${i + 1}`,
    }));

    const result = validateScoringRubric({
      ...validPayload,
      strengths: [
        null,
        'raw string',
        42,
        {
          category: 123,
          title: 'Điểm mạnh hợp lệ',
          description: 'Mô tả hợp lệ',
        },
      ],
      improvements: [
        null,
        'raw',
        { category: 'COMMUNICATION', title: '   ', description: 'Valid' },
        { category: 'COMMUNICATION', title: 'Valid', description: '<b> </b>' },
        ...manyImprovements,
      ],
    });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value.strengths).toEqual([
        {
          category: FeedbackCategory.COMMUNICATION,
          title: 'Điểm mạnh hợp lệ',
          description: 'Mô tả hợp lệ',
        },
      ]);
      expect(result.value.improvements).toHaveLength(
        SCORING_LIMITS.maxFeedbackItems,
      );
      expect(result.value.improvements[0]).toEqual({
        category: FeedbackCategory.COMMUNICATION,
        title: 'Cần cải thiện 1',
        description: 'Chi tiết cải thiện 1',
      });
      expect(result.value.improvements[0]).not.toHaveProperty('suggestion');
      expect(result.value.improvements[1].suggestion).toBe('Gợi ý 2');
      expect(result.value.improvements[4].title).toBe('Cần cải thiện 5');
    }
  });

  it('should truncate rubric text fields to their configured maximum lengths', () => {
    const result = validateScoringRubric({
      ...validPayload,
      overallFeedback: 'a'.repeat(SCORING_LIMITS.maxOverallFeedbackChars + 50),
      strengths: [
        {
          category: 'TECHNICAL_KNOWLEDGE',
          title: 't'.repeat(SCORING_LIMITS.maxItemTitleChars + 20),
          description: 'd'.repeat(SCORING_LIMITS.maxItemDescriptionChars + 20),
        },
      ],
      improvements: [
        {
          category: 'COMMUNICATION',
          title: 'i'.repeat(SCORING_LIMITS.maxItemTitleChars + 20),
          description: 'm'.repeat(SCORING_LIMITS.maxItemDescriptionChars + 20),
          suggestion: 's'.repeat(SCORING_LIMITS.maxItemSuggestionChars + 20),
        },
      ],
    });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value.overallFeedback).toHaveLength(
        SCORING_LIMITS.maxOverallFeedbackChars,
      );
      expect(result.value.strengths[0].title).toHaveLength(
        SCORING_LIMITS.maxItemTitleChars,
      );
      expect(result.value.strengths[0].description).toHaveLength(
        SCORING_LIMITS.maxItemDescriptionChars,
      );
      expect(result.value.improvements[0].title).toHaveLength(
        SCORING_LIMITS.maxItemTitleChars,
      );
      expect(result.value.improvements[0].description).toHaveLength(
        SCORING_LIMITS.maxItemDescriptionChars,
      );
      expect(result.value.improvements[0].suggestion).toHaveLength(
        SCORING_LIMITS.maxItemSuggestionChars,
      );
    }
  });
});
