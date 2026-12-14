import 'express-serve-static-core';

declare module 'express-serve-static-core' {
  interface Request {
    user?: { id: number; email: string; role: string };
    /** Steam ID 64 dígitos, preenchido por `steamLinkedMiddleware` quando aplicável */
    steamId64?: string;
  }
}
