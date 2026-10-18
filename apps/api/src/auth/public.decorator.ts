import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
export const IS_OPTIONAL_AUTH_KEY = 'isOptionalAuth';

/** Route needs no authentication at all (e.g. signed webhooks, public calculators). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Route works for guests, but if a token is supplied it is fully validated and req.user is set. */
export const OptionalAuth = () => SetMetadata(IS_OPTIONAL_AUTH_KEY, true);
