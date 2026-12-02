import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { FeatureFlagsService } from './feature-flags.service';

/** Blocks routes of a feature that is not switched on yet (only when enforcement is on). */
@Injectable()
export class FeatureFlagGuard implements CanActivate {
  constructor(private readonly flags: FeatureFlagsService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (!this.flags.enforced) return true;
    const req = ctx.switchToHttp().getRequest();
    const flag = this.flags.flagFor(req.originalUrl || req.url || '');
    if (!flag) return true;
    if (await this.flags.isEnabled(flag)) return true;
    throw new ForbiddenException({ message: 'This feature has not been switched on yet.', code: 'FEATURE_DISABLED', flag });
  }
}
