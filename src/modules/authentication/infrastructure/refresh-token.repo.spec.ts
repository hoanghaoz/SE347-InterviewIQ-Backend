import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../shared/infrastructure/database/prisma.service';
import { RefreshTokenAlreadyRevokedError } from '../domain/repositories/refresh-token.repo.interface';
import { RefreshTokenRepository } from './refresh-token.repo';

jest.mock('../../../shared/infrastructure/database/prisma.service', () => ({
  PrismaService: class {},
}));

describe('RefreshTokenRepository', () => {
  const create = jest.fn();
  const findUnique = jest.fn();
  const updateMany = jest.fn();
  const txCreate = jest.fn();
  const txUpdateMany = jest.fn();
  const tx = {
    refreshToken: { create: txCreate, updateMany: txUpdateMany },
  };
  const $transaction = jest.fn();
  const prisma = {
    refreshToken: { create, findUnique, updateMany },
    $transaction,
  } as unknown as PrismaService;
  const repository = new RefreshTokenRepository(prisma);
  const data = {
    userId: 1,
    tokenHash: 'hashed-token',
    expiresAt: new Date('2026-10-20T00:00:00.000Z'),
  };

  let loggerError: jest.SpyInstance;

  beforeEach(() => {
    jest.resetAllMocks();
    loggerError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });

  describe('createRefreshToken', () => {
    it('stores the token hash for the user and returns ok', async () => {
      create.mockResolvedValue({ id: 10 });

      const result = await repository.createRefreshToken(data);

      expect(result.isOk()).toBe(true);
      expect(create).toHaveBeenCalledWith({
        data: {
          userId: 1,
          tokenHash: 'hashed-token',
          expiresAt: data.expiresAt,
        },
      });
    });

    it('only forwards the known fields to Prisma', async () => {
      create.mockResolvedValue({ id: 10 });

      await repository.createRefreshToken({ ...data, extra: 'x' } as never);

      expect(create).toHaveBeenCalledWith({
        data: {
          userId: 1,
          tokenHash: 'hashed-token',
          expiresAt: data.expiresAt,
        },
      });
    });

    it('returns a safe error and logs when Prisma fails', async () => {
      create.mockRejectedValue(new Error('db internal detail'));

      const result = await repository.createRefreshToken(data);

      if (result.isOk()) throw new Error('Expected an error result');
      expect(result.error.message).toBe('Failed to create refresh token');
      expect(result.error.message).not.toContain('db internal detail');
      expect(loggerError).toHaveBeenCalled();
    });
  });

  describe('revokeRefreshTokenByHash', () => {
    it('revokes only the matching token that is not revoked yet', async () => {
      updateMany.mockResolvedValue({ count: 1 });

      const result = await repository.revokeRefreshTokenByHash('hashed-token');

      expect(result.isOk()).toBe(true);
      expect(updateMany).toHaveBeenCalledWith({
        where: { tokenHash: 'hashed-token', revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
    });

    it('returns ok when no token matches', async () => {
      updateMany.mockResolvedValue({ count: 0 });

      const result = await repository.revokeRefreshTokenByHash('unknown');

      expect(result.isOk()).toBe(true);
      expect(loggerError).not.toHaveBeenCalled();
    });

    it('returns a safe error and logs when Prisma fails', async () => {
      updateMany.mockRejectedValue(new Error('db internal detail'));

      const result = await repository.revokeRefreshTokenByHash('hashed-token');

      if (result.isOk()) throw new Error('Expected an error result');
      expect(result.error.message).toBe('Failed to revoke refresh token');
      expect(result.error.message).not.toContain('db internal detail');
      expect(loggerError).toHaveBeenCalled();
    });
  });

  describe('getRefreshTokenByHash', () => {
    it('returns the matching refresh token record with selected fields', async () => {
      const record = {
        id: 10,
        userId: 1,
        expiresAt: data.expiresAt,
        revokedAt: null,
      };
      findUnique.mockResolvedValue(record);

      const result = await repository.getRefreshTokenByHash('hashed-token');

      if (result.isErr()) throw result.error;
      expect(result.value).toEqual(record);
      expect(findUnique).toHaveBeenCalledWith({
        where: { tokenHash: 'hashed-token' },
        select: { id: true, userId: true, expiresAt: true, revokedAt: true },
      });
      expect(loggerError).not.toHaveBeenCalled();
    });

    it('returns ok(null) when no token matches', async () => {
      findUnique.mockResolvedValue(null);

      const result = await repository.getRefreshTokenByHash('missing-hash');

      if (result.isErr()) throw result.error;
      expect(result.value).toBeNull();
      expect(loggerError).not.toHaveBeenCalled();
    });

    it('returns a safe error and logs when Prisma fails', async () => {
      findUnique.mockRejectedValue(new Error('db internal detail'));

      const result = await repository.getRefreshTokenByHash('hashed-token');

      if (result.isOk()) throw new Error('Expected an error result');
      expect(result.error.message).toBe('Failed to find refresh token');
      expect(result.error.message).not.toContain('db internal detail');
      expect(loggerError).toHaveBeenCalled();
    });
  });

  describe('rotateRefreshToken', () => {
    beforeEach(() => {
      $transaction.mockImplementation(
        (callback: (client: typeof tx) => Promise<unknown>) => callback(tx),
      );
    });

    it('atomically revokes the old token and creates the new token in a transaction', async () => {
      txUpdateMany.mockResolvedValue({ count: 1 });
      txCreate.mockResolvedValue({ id: 20 });

      const result = await repository.rotateRefreshToken(10, {
        ...data,
        extra: 'ignored',
      } as never);

      expect(result.isOk()).toBe(true);
      expect($transaction).toHaveBeenCalledTimes(1);
      expect(txUpdateMany).toHaveBeenCalledWith({
        where: { id: 10, revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
      expect(txCreate).toHaveBeenCalledWith({
        data: {
          userId: 1,
          tokenHash: 'hashed-token',
          expiresAt: data.expiresAt,
        },
      });
      expect(loggerError).not.toHaveBeenCalled();
    });

    it('returns RefreshTokenAlreadyRevokedError without logging when the token was already revoked concurrently', async () => {
      txUpdateMany.mockResolvedValue({ count: 0 });

      const result = await repository.rotateRefreshToken(10, data);

      if (result.isOk()) throw new Error('Expected an error result');
      expect(result.error).toBeInstanceOf(RefreshTokenAlreadyRevokedError);
      expect(txCreate).not.toHaveBeenCalled();
      expect(loggerError).not.toHaveBeenCalled();
    });

    it('returns a safe error and logs when revoking the old token fails unexpectedly', async () => {
      txUpdateMany.mockRejectedValue(new Error('db internal detail'));

      const result = await repository.rotateRefreshToken(10, data);

      if (result.isOk()) throw new Error('Expected an error result');
      expect(result.error.message).toBe('Failed to rotate refresh token');
      expect(result.error.message).not.toContain('db internal detail');
      expect(txCreate).not.toHaveBeenCalled();
      expect(loggerError).toHaveBeenCalled();
    });

    it('returns a safe error and logs when creating the new token fails inside the transaction', async () => {
      txUpdateMany.mockResolvedValue({ count: 1 });
      txCreate.mockRejectedValue(new Error('db internal detail'));

      const result = await repository.rotateRefreshToken(10, data);

      if (result.isOk()) throw new Error('Expected an error result');
      expect(result.error.message).toBe('Failed to rotate refresh token');
      expect(result.error.message).not.toContain('db internal detail');
      expect(loggerError).toHaveBeenCalled();
    });
  });

  describe('revokeAllRefreshTokensForUser', () => {
    it('revokes all active tokens belonging to the user', async () => {
      updateMany.mockResolvedValue({ count: 3 });

      const result = await repository.revokeAllRefreshTokensForUser(7);

      expect(result.isOk()).toBe(true);
      expect(updateMany).toHaveBeenCalledWith({
        where: { userId: 7, revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
      expect(loggerError).not.toHaveBeenCalled();
    });

    it('returns ok when the user has no active tokens', async () => {
      updateMany.mockResolvedValue({ count: 0 });

      const result = await repository.revokeAllRefreshTokensForUser(7);

      expect(result.isOk()).toBe(true);
      expect(loggerError).not.toHaveBeenCalled();
    });

    it('returns a safe error and logs when Prisma fails', async () => {
      updateMany.mockRejectedValue(new Error('db internal detail'));

      const result = await repository.revokeAllRefreshTokensForUser(7);

      if (result.isOk()) throw new Error('Expected an error result');
      expect(result.error.message).toBe('Failed to revoke refresh tokens');
      expect(result.error.message).not.toContain('db internal detail');
      expect(loggerError).toHaveBeenCalled();
    });
  });
});
