import { randomUUID } from 'crypto';

/** Attaches a correlation id to every request/response (client ids are accepted only if well-formed). */
export function requestIdMiddleware(req: any, res: any, next: () => void) {
  const incoming = req.headers['x-request-id'];
  const id =
    typeof incoming === 'string' && /^[A-Za-z0-9._-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}
