import type { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/session.ts';

export interface AuthenticatedPrincipal {
  uid: string;
  email?: string;
  name?: string;
  userId?: number;
  authProvider: 'firebase' | 'session';
}

export interface AuthRequest extends Request {
  user?: AuthenticatedPrincipal;
}

export async function verifyAnyBearerToken(token: string): Promise<AuthenticatedPrincipal> {
  if (token.startsWith('rush.')) {
    const session = verifySessionToken(token);
    if (!session) {
      throw new Error('Invalid or expired session token');
    }
    return {
      uid: session.uid,
      email: session.email,
      userId: session.userId,
      authProvider: 'session',
    };
  }
  const decoded = await adminAuth.verifyIdToken(token);
  return {
    uid: decoded.uid,
    email: decoded.email,
    name: typeof decoded.name === 'string' ? decoded.name : undefined,
    authProvider: 'firebase',
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    req.user = await verifyAnyBearerToken(token);
    next();
    return;
  } catch (error) {
    console.error('Error verifying auth token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
    return;
  }
};
