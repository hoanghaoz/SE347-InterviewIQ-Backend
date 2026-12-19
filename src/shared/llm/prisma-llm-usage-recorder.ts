import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../infrastructure/database/prisma.service';
import type { LlmUsageEntry } from './llm-usage-recorder';
import { ILlmUsageRecorder } from './llm-usage-recorder';

@Injectable()
export class PrismaLlmUsageRecorder extends ILlmUsageRecorder {
  private readonly logger = new Logger(PrismaLlmUsageRecorder.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async record(entry: LlmUsageEntry): Promise<void> {
    try {
      const { userPublicId, ...fields } = entry;
      // A missing user must not lose the row, so look the id up instead of using `connect`.
      const user = userPublicId
        ? await this.prisma.user.findUnique({
            where: { publicId: userPublicId },
            select: { id: true },
          })
        : null;
      await this.prisma.llmUsageLog.create({
        data: {
          userId: user?.id ?? null,
          provider: fields.provider,
          model: fields.model,
          purpose: fields.purpose,
          inputTokens: fields.inputTokens,
          outputTokens: fields.outputTokens,
          latencyMs: fields.latencyMs,
          success: fields.success,
        },
      });
    } catch (error) {
      this.logger.warn(
        `Failed to write LLM usage log: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }
}
