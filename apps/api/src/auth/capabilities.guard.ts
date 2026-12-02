import { Injectable, CanActivate, ExecutionContext, ForbiddenException, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export const CAPABILITIES_KEY = 'requiredCapabilities';

/** Require ALL listed capabilities (see AuthService.getCapabilitiesForRoles). */
export const RequireCapability = (...caps: string[]) => SetMetadata(CAPABILITIES_KEY, caps);

/**
 * Capability-based authorisation. Unlike RolesGuard there is no blanket "admin passes everything":
 * a capability must be explicitly granted to one of the user's roles.
 */
@Injectable()
export class CapabilitiesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(CAPABILITIES_KEY, [
      context.getHandler(),
      context.getClass()
    ]);
    if (!required || required.length === 0) return true;

    const user = context.switchToHttp().getRequest().user;
    const granted: string[] = user?.capabilities || [];
    if (!required.every((c) => granted.includes(c))) {
      throw new ForbiddenException(`Access denied. Missing capability: ${required.join(', ')}`);
    }
    return true;
  }
}
