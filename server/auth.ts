import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { store } from './store.ts';

const JWT_SECRET =
  process.env.JWT_SECRET || 'memorix-dev-jwt-secret-change-in-production';

export interface AuthenticatedRequest extends Request {
  userId?: string;
}

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: '7d' });
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentification requise (JWT manquant).' });
    return;
  }

  const token = header.slice(7).trim();
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { sub?: string };
    if (!decoded.sub || !store.findUserById(decoded.sub)) {
      res.status(401).json({ error: 'Session expirée ou utilisateur introuvable.' });
      return;
    }
    req.userId = decoded.sub;
    next();
  } catch {
    res.status(401).json({ error: 'Jeton JWT invalide ou expiré.' });
  }
}
