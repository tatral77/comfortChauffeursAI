import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import { UserRole, UserProfile } from '@comfort-chauffeurs/contracts';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): UserProfile => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  }
);
