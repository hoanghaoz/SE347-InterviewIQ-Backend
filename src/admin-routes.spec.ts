import { RequestMethod, type Type } from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { AdminUserController } from './modules/admin-users/api/admin-user.controller';
import { LlmUsageController } from './modules/llm-usage/api/llm-usage.controller';
import { AdminSystemQuestionBankController } from './modules/question-bank/api/admin-system-question-bank.controller';
import { SystemQuestionBankController } from './modules/question-bank/api/system-question-bank.controller';
import { CommonUserRole } from './shared/common/commonEnum';
import { JwtAuthGuard } from './shared/common/jwt.guard';
import { Roles } from './shared/decorators/roles.decorator';
import { RolesGuard } from './shared/decorators/roles.guard';

/**
 * Security contract of the admin console, checked on the route metadata so it
 * cannot silently regress: unit tests that mock the service never run guards.
 */
type Route = { handler: string; method: RequestMethod; path: string };

function routesOf(controller: Type): Route[] {
  const prototype = controller.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(prototype)
    .filter((name) => name !== 'constructor')
    .map((name) => ({ name, fn: prototype[name] }))
    .filter(
      ({ fn }) =>
        typeof fn === 'function' &&
        Reflect.getMetadata(METHOD_METADATA, fn) !== undefined,
    )
    .map(({ name, fn }) => ({
      handler: name,
      method: Reflect.getMetadata(
        METHOD_METADATA,
        fn as object,
      ) as RequestMethod,
      path: Reflect.getMetadata(PATH_METADATA, fn as object) as string,
    }));
}

function rolesOf(
  controller: Type,
  handler: string,
): CommonUserRole[] | undefined {
  const fn = (controller.prototype as Record<string, object>)[handler];
  return Reflect.getMetadata(Roles.KEY, fn) as CommonUserRole[] | undefined;
}

function guardsOf(controller: Type, handler: string): unknown[] {
  const fn = (controller.prototype as Record<string, object>)[handler];
  return [
    ...((Reflect.getMetadata(GUARDS_METADATA, controller) as unknown[]) ?? []),
    ...((Reflect.getMetadata(GUARDS_METADATA, fn) as unknown[]) ?? []),
  ];
}

const sorted = (routes: Route[]) =>
  routes.map(({ method, path }) => `${RequestMethod[method]} ${path}`).sort();

describe('admin console routes', () => {
  const adminControllers: [string, Type, string, string[]][] = [
    ['AdminUserController', AdminUserController, 'api/admin/users', ['GET /']],
    [
      'LlmUsageController',
      LlmUsageController,
      'api/admin/llm-usage',
      ['GET logs', 'GET summary'],
    ],
    [
      'AdminSystemQuestionBankController',
      AdminSystemQuestionBankController,
      'api/admin/system-questions',
      ['DELETE :itemPublicId', 'GET /', 'PATCH :itemPublicId', 'POST /'],
    ],
  ];

  describe.each(adminControllers)('%s', (_name, controller, base, expected) => {
    it(`is mounted at ${base}`, () => {
      expect(Reflect.getMetadata(PATH_METADATA, controller)).toBe(base);
    });

    it('exposes exactly the planned routes', () => {
      expect(sorted(routesOf(controller))).toEqual(expected);
    });

    it('lets only ADMIN call every route, behind the JWT and roles guards', () => {
      for (const { handler } of routesOf(controller)) {
        expect([handler, rolesOf(controller, handler)]).toEqual([
          handler,
          [CommonUserRole.ADMIN],
        ]);
        const guards = guardsOf(controller, handler);
        expect(guards).toContain(JwtAuthGuard);
        expect(guards).toContain(RolesGuard);
      }
    });
  });

  describe('SystemQuestionBankController (shared bank, read side)', () => {
    it('is mounted at api/question-bank/system with a single GET', () => {
      expect(
        Reflect.getMetadata(PATH_METADATA, SystemQuestionBankController),
      ).toBe('api/question-bank/system');
      expect(sorted(routesOf(SystemQuestionBankController))).toEqual(['GET /']);
    });

    it('is open to every signed-in user, never anonymous', () => {
      for (const { handler } of routesOf(SystemQuestionBankController)) {
        expect(rolesOf(SystemQuestionBankController, handler)?.sort()).toEqual(
          [CommonUserRole.ADMIN, CommonUserRole.USER].sort(),
        );
        expect(guardsOf(SystemQuestionBankController, handler)).toContain(
          JwtAuthGuard,
        );
      }
    });
  });
});
