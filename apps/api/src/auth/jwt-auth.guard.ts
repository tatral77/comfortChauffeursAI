import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { verifyJwt } from './jwt.util';
import { AuthService } from './auth.service';
import { IS_PUBLIC_KEY, IS_OPTIONAL_AUTH_KEY } from './public.decorator';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly authService: AuthService,
    private readonly reflector: Reflector
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets);
    if (isPublic) return true;
    const isOptional = this.reflector.getAllAndOverride<boolean>(IS_OPTIONAL_AUTH_KEY, targets);

    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers['authorization'];
    let token: string | undefined;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7);
    } else if (request.cookies && request.cookies['auth_token']) {
      token = request.cookies['auth_token'];
    }

    if (!token) {
      if (isOptional) return true;
      throw new UnauthorizedException('Authentication token required.');
    }

    const payload = verifyJwt(token);
    if (!payload) {
      throw new UnauthorizedException('Invalid or expired authentication token.');
    }

    // Roles and status always come from the database, never from token claims.
    const ctx = await this.authService.getAuthContext(payload.sub).catch(() => null);
    if (!ctx) {
      throw new UnauthorizedException('User account no longer exists.');
    }
    // Logout / password change / reset bump token_version, instantly revoking older access tokens.
    if (payload.tv !== ctx.tokenVersion) {
      throw new UnauthorizedException('Session has been revoked. Please sign in again.');
    }
    const profile = ctx.profile;

    if (profile.status === 'suspended') {
      throw new ForbiddenException('Account has been suspended.');
    }

    request.user = profile;
    return true;
  }
}
