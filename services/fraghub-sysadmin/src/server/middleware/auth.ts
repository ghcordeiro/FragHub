import { createHash, timingSafeEqual } from 'crypto';
import type { Request, Response, NextFunction } from 'express';

export const MIN_TOKEN_LENGTH = 32;

function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

// Accepts `Authorization: Bearer <token>` (scripts) or HTTP Basic with the token as
// password (browser: fetch and EventSource reuse the credentials without client code).
function extractToken(header: string | undefined): string | null {
  if (!header) return null;
  const [scheme, value] = header.split(' ', 2);
  if (!value) return null;
  if (scheme?.toLowerCase() === 'bearer') return value;
  if (scheme?.toLowerCase() === 'basic') {
    const decoded = Buffer.from(value, 'base64').toString('utf8');
    const sep = decoded.indexOf(':');
    return sep >= 0 ? decoded.slice(sep + 1) : null;
  }
  return null;
}

export function requireToken(token: string) {
  if (token.length < MIN_TOKEN_LENGTH) {
    throw new Error(`SYSADMIN_TOKEN must have at least ${MIN_TOKEN_LENGTH} characters`);
  }
  // Hash both sides so timingSafeEqual gets equal-length buffers and the length does not leak.
  const expected = sha256(token);
  return (req: Request, res: Response, next: NextFunction): void => {
    const given = extractToken(req.headers.authorization);
    if (given !== null && timingSafeEqual(sha256(given), expected)) {
      next();
      return;
    }
    res.setHeader('WWW-Authenticate', 'Basic realm="FragHub SysAdmin", charset="UTF-8"');
    res.status(401).json({ error: 'Authentication required' });
  };
}
