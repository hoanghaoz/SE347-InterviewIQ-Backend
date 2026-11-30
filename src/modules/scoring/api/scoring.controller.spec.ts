import { HttpException, HttpStatus, type MessageEvent } from '@nestjs/common';
import {
  GUARDS_METADATA,
  HTTP_CODE_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  SSE_METADATA,
} from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { err, ok } from 'neverthrow';
import { Subject } from 'rxjs';
import { CommonUserRole } from '../../../shared/common/commonEnum';
import { AppError, ErrorCode } from '../../../shared/common/errorCode';
import { JwtAuthGuard } from '../../../shared/common/jwt.guard';
import type { JwtPayload } from '../../../shared/common/jwt.payload.interface';
import { Roles } from '../../../shared/decorators/roles.decorator';
import { RolesGuard } from '../../../shared/decorators/roles.guard';
import { ScoringJobStatus } from '../domain/enums/scoring-enum';
import { ScoringJobEvent } from '../application/interfaces/scoring-event.interface';
import { IScoringService } from '../application/interfaces/scoring.service.interface';
import {
  ScoringJobStatusResponseDto,
  SessionResultResponseDto,
} from '../application/dtos/scoring.response.dto';
import { ScoringController } from './scoring.controller';

describe('ScoringController', () => {
  let controller: ScoringController;

  const enqueueAsyncMock = jest.fn<
    ReturnType<IScoringService['enqueueAsync']>,
    Parameters<IScoringService['enqueueAsync']>
  >();
  const getJobStatusAsyncMock = jest.fn<
    ReturnType<IScoringService['getJobStatusAsync']>,
    Parameters<IScoringService['getJobStatusAsync']>
  >();
  const getSessionResultAsyncMock = jest.fn<
    ReturnType<IScoringService['getSessionResultAsync']>,
    Parameters<IScoringService['getSessionResultAsync']>
  >();
  const streamUserEventsMock = jest.fn<
    ReturnType<IScoringService['streamUserEvents']>,
    Parameters<IScoringService['streamUserEvents']>
  >();

  const scoringService: IScoringService = {
    enqueueAsync: enqueueAsyncMock,
    getJobStatusAsync: getJobStatusAsyncMock,
    getSessionResultAsync: getSessionResultAsyncMock,
    streamUserEvents: streamUserEventsMock,
  };

  const mockUser: JwtPayload = {
    sub: '11111111-1111-4111-8111-111111111111',
    email: 'test@example.com',
    role: CommonUserRole.USER,
  };
  const mockJobId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  const mockSessionId = '22222222-2222-4222-8222-222222222222';

  beforeEach(() => {
    enqueueAsyncMock.mockReset();
    getJobStatusAsyncMock.mockReset();
    getSessionResultAsyncMock.mockReset();
    streamUserEventsMock.mockReset();
    controller = new ScoringController(scoringService);
  });

  describe('getJobStatus', () => {
    const mockStatusResponse: ScoringJobStatusResponseDto = {
      jobId: mockJobId,
      sessionId: mockSessionId,
      status: ScoringJobStatus.COMPLETED,
      createdAt: '2026-09-29T10:00:00.000Z',
      completedAt: '2026-09-29T10:02:30.000Z',
    };

    it('should return ApiSuccessResponse when job status is retrieved successfully', async () => {
      getJobStatusAsyncMock.mockResolvedValue(ok(mockStatusResponse));

      const response = await controller.getJobStatus(mockJobId, mockUser);

      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toEqual(mockStatusResponse);
      expect(response.message).toBe('Job status retrieved successfully');
      expect(getJobStatusAsyncMock).toHaveBeenCalledWith(
        mockJobId,
        mockUser.sub,
        mockUser.role,
      );
    });

    it('should throw HttpException when service returns NotFound error', async () => {
      getJobStatusAsyncMock.mockResolvedValue(
        err(
          new AppError(
            ErrorCode.NotFound,
            `Scoring job with id '${mockJobId}' not found`,
          ),
        ),
      );

      await expect(
        controller.getJobStatus(mockJobId, mockUser),
      ).rejects.toThrow(HttpException);

      try {
        await controller.getJobStatus(mockJobId, mockUser);
      } catch (error) {
        expect(error).toBeInstanceOf(HttpException);
        expect((error as HttpException).getStatus()).toBe(HttpStatus.NOT_FOUND);
      }
    });

    it('should throw HttpException when service returns Forbidden error', async () => {
      getJobStatusAsyncMock.mockResolvedValue(
        err(
          new AppError(
            ErrorCode.Forbidden,
            'You are not authorized to view this scoring job',
          ),
        ),
      );

      await expect(
        controller.getJobStatus(mockJobId, mockUser),
      ).rejects.toThrow(HttpException);

      try {
        await controller.getJobStatus(mockJobId, mockUser);
      } catch (error) {
        expect(error).toBeInstanceOf(HttpException);
        expect((error as HttpException).getStatus()).toBe(HttpStatus.FORBIDDEN);
      }
    });
  });

  describe('getSessionResult', () => {
    const mockResultResponse: SessionResultResponseDto = {
      sessionId: mockSessionId,
      scores: {
        publicId: 'score-uuid-1',
        contentScore: 8.0,
        relevanceScore: 7.5,
        confidenceScore: 6.5,
        overallScore: 7.4,
        scoredAt: '2026-09-23T10:02:30.000Z',
      },
      summary: {
        publicId: 'summary-uuid-2',
        overallFeedback: 'Ứng viên có kiến thức tốt.',
        strengths: [
          {
            category: 'TECHNICAL_KNOWLEDGE',
            title: 'Backend',
            description: 'Good DI',
          },
        ],
        improvements: [
          {
            category: 'COMMUNICATION',
            title: 'Directness',
            description: 'Concise answers',
            suggestion: 'STAR method',
          },
        ],
        scoringModel: 'gemini-2.5-flash',
        promptVersion: 'v1.0',
        generatedAt: '2026-09-23T10:02:30.000Z',
      },
      emotionTimeline: [],
    };

    it('should return ApiSuccessResponse when session result is retrieved successfully', async () => {
      getSessionResultAsyncMock.mockResolvedValue(ok(mockResultResponse));

      const response = await controller.getSessionResult(
        mockSessionId,
        mockUser,
      );

      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toEqual(mockResultResponse);
      expect(response.message).toBe('Scoring result retrieved successfully');
      expect(getSessionResultAsyncMock).toHaveBeenCalledWith(
        mockSessionId,
        mockUser.sub,
        mockUser.role,
      );
    });

    it('should throw HttpException with 404 when session is not found', async () => {
      getSessionResultAsyncMock.mockResolvedValue(
        err(
          new AppError(
            ErrorCode.NotFound,
            `Interview session with id '${mockSessionId}' not found`,
          ),
        ),
      );

      await expect(
        controller.getSessionResult(mockSessionId, mockUser),
      ).rejects.toThrow(HttpException);

      try {
        await controller.getSessionResult(mockSessionId, mockUser);
      } catch (error) {
        expect((error as HttpException).getStatus()).toBe(HttpStatus.NOT_FOUND);
      }
    });

    it('should throw HttpException with 403 when user is not authorized', async () => {
      getSessionResultAsyncMock.mockResolvedValue(
        err(
          new AppError(
            ErrorCode.Forbidden,
            'You are not authorized to view the result of this session',
          ),
        ),
      );

      await expect(
        controller.getSessionResult(mockSessionId, mockUser),
      ).rejects.toThrow(HttpException);

      try {
        await controller.getSessionResult(mockSessionId, mockUser);
      } catch (error) {
        expect((error as HttpException).getStatus()).toBe(HttpStatus.FORBIDDEN);
      }
    });

    it('should throw HttpException with 400 when session scoring is not completed', async () => {
      getSessionResultAsyncMock.mockResolvedValue(
        err(
          new AppError(
            ErrorCode.BadRequest,
            'Session scoring is not completed (current status: SCORING)',
          ),
        ),
      );

      await expect(
        controller.getSessionResult(mockSessionId, mockUser),
      ).rejects.toThrow(HttpException);

      try {
        await controller.getSessionResult(mockSessionId, mockUser);
      } catch (error) {
        expect((error as HttpException).getStatus()).toBe(
          HttpStatus.BAD_REQUEST,
        );
      }
    });
  });

  describe('streamScoringEvents', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('streams job-update events for user and emits 30s heartbeat pings', () => {
      const eventSubject = new Subject<ScoringJobEvent>();
      streamUserEventsMock.mockReturnValue(eventSubject.asObservable());

      const received: MessageEvent[] = [];
      const subscription = controller
        .streamScoringEvents(mockUser)
        .subscribe((msg) => received.push(msg));

      expect(streamUserEventsMock).toHaveBeenCalledWith(mockUser.sub);

      const jobEvent: ScoringJobEvent = {
        userId: mockUser.sub,
        jobId: mockJobId,
        type: 'answer-scored',
        payload: {
          sessionId: mockSessionId,
          overallScore: 8.2,
        },
      };

      eventSubject.next(jobEvent);
      expect(received).toHaveLength(1);
      expect(received[0]).toEqual({
        type: 'job-update',
        data: jobEvent,
      });

      jest.advanceTimersByTime(30_000);
      expect(received).toHaveLength(2);
      expect(received[1]).toEqual({
        type: 'ping',
        data: { timestamp: expect.any(String) as string },
      });

      subscription.unsubscribe();
      eventSubject.complete();
    });

    it('completes the SSE stream and stops heartbeat pings when user event stream completes', () => {
      const eventSubject = new Subject<ScoringJobEvent>();
      streamUserEventsMock.mockReturnValue(eventSubject.asObservable());

      const received: MessageEvent[] = [];
      let completed = false;
      controller.streamScoringEvents(mockUser).subscribe({
        next: (msg) => received.push(msg),
        complete: () => {
          completed = true;
        },
      });

      eventSubject.complete();
      expect(completed).toBe(true);

      jest.advanceTimersByTime(60_000);
      expect(received).toHaveLength(0);
    });

    it('stops heartbeat pings and detaches from event bus on client disconnect without closing the bus for other subscribers', () => {
      const eventSubject = new Subject<ScoringJobEvent>();
      streamUserEventsMock.mockReturnValue(eventSubject.asObservable());

      const received1: MessageEvent[] = [];
      const received2: MessageEvent[] = [];
      const sub1 = controller
        .streamScoringEvents(mockUser)
        .subscribe((msg) => received1.push(msg));
      const sub2 = controller
        .streamScoringEvents(mockUser)
        .subscribe((msg) => received2.push(msg));

      sub1.unsubscribe();

      const jobEvent: ScoringJobEvent = {
        userId: mockUser.sub,
        jobId: mockJobId,
        type: 'answer-scored',
        payload: {
          sessionId: mockSessionId,
          overallScore: 8.6,
        },
      };

      jest.advanceTimersByTime(60_000);
      eventSubject.next(jobEvent);

      expect(received1).toHaveLength(0);
      expect(eventSubject.closed).toBe(false);
      expect(received2).toHaveLength(3);
      expect(received2[0].type).toBe('ping');
      expect(received2[1].type).toBe('ping');
      expect(received2[2]).toEqual({
        type: 'job-update',
        data: jobEvent,
      });

      sub2.unsubscribe();
      expect(eventSubject.observed).toBe(false);
    });
  });

  describe('route metadata and guards', () => {
    const reflector = new Reflector();
    const prototype = ScoringController.prototype as unknown as Record<
      string,
      (...args: never[]) => unknown
    >;
    const routeNames = Object.getOwnPropertyNames(prototype).filter(
      (name) =>
        name !== 'constructor' &&
        typeof prototype[name] === 'function' &&
        Reflect.hasMetadata(METHOD_METADATA, prototype[name]),
    );

    it('exposes all 3 scoring routes', () => {
      expect(routeNames.sort()).toEqual([
        'getJobStatus',
        'getSessionResult',
        'streamScoringEvents',
      ]);
    });

    it('does not attach @Roles at class level', () => {
      expect(reflector.get(Roles, ScoringController)).toBeUndefined();
    });

    it.each(['getJobStatus', 'getSessionResult', 'streamScoringEvents'])(
      '%s has method-level @Roles([ADMIN, USER]) and JwtAuthGuard/RolesGuard',
      (routeName) => {
        const handler = prototype[routeName];

        expect(reflector.get(Roles, handler)).toEqual([
          CommonUserRole.ADMIN,
          CommonUserRole.USER,
        ]);
        expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
          JwtAuthGuard,
          RolesGuard,
        ]);
        expect(Reflect.hasMetadata(PATH_METADATA, handler)).toBe(true);
      },
    );

    it('declares HTTP 200 for REST endpoints and SSE metadata for streamScoringEvents', () => {
      expect(
        Reflect.getMetadata(HTTP_CODE_METADATA, prototype.getJobStatus),
      ).toBe(HttpStatus.OK);
      expect(
        Reflect.getMetadata(HTTP_CODE_METADATA, prototype.getSessionResult),
      ).toBe(HttpStatus.OK);
      expect(
        Reflect.getMetadata(SSE_METADATA, prototype.streamScoringEvents),
      ).toBe(true);
    });
  });
});
