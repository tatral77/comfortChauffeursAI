import { BadRequestException, PipeTransform } from '@nestjs/common';

/** Any 8-4-4-4-12 hex id. Some seeded rows use ids that are not RFC-4122 versioned, which a strict UUID check rejects. */
export const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ParseIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!ID_PATTERN.test(value)) throw new BadRequestException('Invalid id.');
    return value;
  }
}
