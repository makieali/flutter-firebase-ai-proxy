import * as admin from 'firebase-admin';
import * as logger from 'firebase-functions/logger';
import { CallableRequest } from 'firebase-functions/v2/https';
import { AuthenticationError } from '../types';
import { features } from '../config';

export interface AuthContext {
  userId: string;
  email?: string;
  emailVerified: boolean;
  isAnonymous: boolean;
}

export async function verifyAuth(request: CallableRequest): Promise<AuthContext> {
  if (!features.requireAuthentication) {
    // Return a default context for unauthenticated requests
    return {
      userId: 'anonymous',
      email: undefined,
      emailVerified: false,
      isAnonymous: true,
    };
  }

  const auth = request.auth;

  if (!auth) {
    logger.warn('Unauthenticated request attempted');
    throw new AuthenticationError('You must be signed in to use this service');
  }

  // Verify the token is not revoked
  try {
    const decodedToken = await admin.auth().verifyIdToken(auth.token || '', true);

    logger.info('Authenticated request', {
      userId: decodedToken.uid,
      email: decodedToken.email,
    });

    return {
      userId: decodedToken.uid,
      email: decodedToken.email,
      emailVerified: decodedToken.email_verified || false,
      isAnonymous: decodedToken.firebase?.sign_in_provider === 'anonymous',
    };
  } catch (error) {
    logger.error('Token verification failed', { error });
    throw new AuthenticationError('Invalid or expired authentication token');
  }
}

export async function verifyAppCheck(request: CallableRequest): Promise<void> {
  if (!features.enableAppCheck) {
    return;
  }

  const appCheckToken = request.rawRequest?.headers?.['x-firebase-appcheck'];

  if (!appCheckToken || typeof appCheckToken !== 'string') {
    logger.warn('Missing App Check token');
    throw new AuthenticationError('App Check verification failed');
  }

  try {
    await admin.appCheck().verifyToken(appCheckToken);
    logger.info('App Check verified');
  } catch (error) {
    logger.error('App Check verification failed', { error });
    throw new AuthenticationError('App Check verification failed');
  }
}
