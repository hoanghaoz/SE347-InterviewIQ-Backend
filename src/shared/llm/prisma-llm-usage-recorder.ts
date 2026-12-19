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
      await this.prisma.llmUsageLog.create({
        data: {
          provider: entry.provider,
          model: entry.model,
          purpose: entry.purpose,
          inputTokens: entry.inputTokens,
          outputTokens: entry.outputTokens,
          latencyMs: entry.latencyMs,
          success: entry.success,
        },
      });
    } catch (error) {
      this.logger.warn(
        `Failed to write LLM usage log: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }
}
