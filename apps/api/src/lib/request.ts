import type { Request } from 'express';

export function requestMeta(req: Request): { ipAddress?: string; userAgent?: string } {
  // Express resolves the client address from X-Forwarded-For only when the
  // app explicitly trusts a proxy, so audit logs cannot be poisoned by a
  // client-supplied header.
  const ipAddress = req.ip ?? req.socket.remoteAddress ?? undefined;
  const userAgent = req.get('user-agent') ?? undefined;
  return { ipAddress, userAgent };
}
