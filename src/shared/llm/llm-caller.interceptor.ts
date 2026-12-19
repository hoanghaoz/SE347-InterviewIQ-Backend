import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { runWithLlmCaller } from './llm-caller-context';

/**
 * Puts the signed-in user (set by JwtAuthGuard, which runs first) into the LLM
 * caller context, so the usage recorder knows who each LLM call was made for.
 */
@Injectable()
export class LlmCallerInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const request = context
      .switchToHttp()
      .getRequest<{ user?: { sub?: string } }>();
    const sub = request.user?.sub ?? null;

    return new Observable((subscriber) =>
      runWithLlmCaller(sub, () => next.handle().subscribe(subscriber)),
    );
  }
}
