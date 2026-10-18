import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException
} from '@nestjs/common';
import { verifyJwt } from './jwt.util';
import { AuthService } from './auth.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers['authorization'];
    let token: string | undefined;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7);
    } else if (request.cookies && request.cookies['auth_token']) {
      token = request.cookies['auth_token'];
    }

    if (!token) {
      throw new UnauthorizedException('Authentication token required.');
    }

    const payload = verifyJwt(token);
    if (!payload) {
      throw new UnauthorizedException('Invalid or expired authentication token.');
    }

    // Refresh and check profile directly against database
    const profile = await this.authService.getProfile(payload.sub).catch(() => null);
    if (!profile) {
      throw new UnauthorizedException('User account no longer exists.');
    }

    if (profile.status === 'suspended') {
      throw new ForbiddenException('Account has been suspended.');
    }

    request.user = profile;
    return true;
  }
}
