import type { Router } from 'express';
import { createRouter } from '../lib/router';
import {
  acceptInvitationSchema,
  changePasswordSchema,
  deleteAccountSchema,
  forgotPasswordSchema,
  googleLoginSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyOtpSchema,
} from '@campus-resolve/shared';
import { validate } from '../middleware/validate';
import { requireAuth } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { getConfig } from '../config/env';
import { requestMeta } from '../lib/request';
import * as authService from '../modules/auth/auth.service';
import * as accountService from '../modules/auth/account.service';
import { clearSessionCookies, setSessionCookies } from '../modules/auth/session.service';

export const authRouter: Router = createRouter();

const loginLimiter = createRateLimiter({
  windowMs: getConfig().LOGIN_RATE_LIMIT_WINDOW_MS,
  max: getConfig().LOGIN_RATE_LIMIT_MAX,
  key: (req) => `login:${req.ip ?? req.socket.remoteAddress ?? 'unknown'}`,
  message: 'Too many sign-in attempts. Please try again later.',
});

const passwordResetLimiter = createRateLimiter({
  windowMs: getConfig().PASSWORD_RESET_RATE_LIMIT_WINDOW_MS,
  max: getConfig().PASSWORD_RESET_RATE_LIMIT_MAX,
  key: (req) => `password-reset:${req.ip}`,
  message: 'Too many password reset requests. Please try again later.',
});

const verificationLimiter = createRateLimiter({
  windowMs: getConfig().PASSWORD_RESET_RATE_LIMIT_WINDOW_MS,
  max: getConfig().PASSWORD_RESET_RATE_LIMIT_MAX,
  key: (req) => `verification:${req.ip}`,
  message: 'Too many verification emails requested. Please try again later.',
});

const validationLimiter = createRateLimiter({
  windowMs: getConfig().PASSWORD_RESET_RATE_LIMIT_WINDOW_MS,
  max: getConfig().PASSWORD_RESET_RATE_LIMIT_MAX,
  key: (req) => `validation:${req.ip}`,
  message: 'Too many attempts. Please try again later.',
});

authRouter.post('/register', verificationLimiter, validate(registerSchema), async (req, res) => {
  const result = await authService.registerStudent(req.body);
  res.status(201).json({
    id: result.user.id,
    email: result.user.email,
    fullName: result.user.fullName,
    studentId: result.user.studentId,
    emailVerified: false,
    message: 'Check your inbox to verify your email address.',
  });
});

authRouter.post('/verify-otp', validationLimiter, validate(verifyOtpSchema), async (req, res) => {
  const result = await authService.verifyOtp(req.body.email, req.body.otp);
  res.json({ verified: true, email: result.email, fullName: result.fullName });
});

authRouter.post(
  '/resend-verification',
  verificationLimiter,
  validate(resendVerificationSchema),
  async (req, res) => {
    await authService.resendVerification(req.body.email);
    res.json({ message: 'If the account exists and is unverified, a new link has been sent.' });
  },
);

authRouter.post(
  '/accept-invitation',
  validationLimiter,
  validate(acceptInvitationSchema),
  async (req, res) => {
    const result = await authService.acceptInvitation(req.body.token, req.body.password);
    res.json({
      email: result.email,
      fullName: result.fullName,
      message: 'Your staff account is active. You can sign in now.',
    });
  },
);

authRouter.post('/login', loginLimiter, validate(loginSchema), async (req, res) => {
  const result = await authService.login(req.body.email, req.body.password, requestMeta(req));
  setSessionCookies(res, {
    sessionId: result.sessionId,
    sessionToken: result.sessionToken,
    csrfToken: result.csrfToken,
    expiresAt: result.expiresAt,
  });
  res.json({
    user: {
      id: result.user.id,
      email: result.user.email,
      fullName: result.user.fullName,
      studentId: result.user.studentId,
      emailVerified: result.user.emailVerifiedAt !== null,
      accountStatus: result.user.accountStatus,
    },
    mustChangePassword: result.mustChangePassword,
  });
});

authRouter.post('/google', loginLimiter, validate(googleLoginSchema), async (req, res) => {
  const result = await authService.loginWithGoogle(req.body.credential, requestMeta(req));
  setSessionCookies(res, {
    sessionId: result.sessionId,
    sessionToken: result.sessionToken,
    csrfToken: result.csrfToken,
    expiresAt: result.expiresAt,
  });
  res.json({
    user: {
      id: result.user.id,
      email: result.user.email,
      fullName: result.user.fullName,
      studentId: result.user.studentId,
      emailVerified: result.user.emailVerifiedAt !== null,
      accountStatus: result.user.accountStatus,
    },
    mustChangePassword: result.mustChangePassword,
  });
});

authRouter.post('/logout', requireAuth, async (req, res) => {
  await authService.logout(req.auth!.sessionId);
  clearSessionCookies(res);
  res.json({ message: 'Signed out.' });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  res.json({ user: authService.toSessionUser(req.auth!) });
});

/** Editable profile fields for the signed-in person. */
authRouter.patch('/me', requireAuth, validate(updateProfileSchema), async (req, res) => {
  const user = await authService.updateProfile(req.auth!, req.body);
  res.json({ user });
});

authRouter.post(
  '/forgot-password',
  passwordResetLimiter,
  validate(forgotPasswordSchema),
  async (req, res) => {
    await authService.requestPasswordReset(req.body.email);
    res.json({ message: 'If the account exists, a password reset link has been sent.' });
  },
);

authRouter.post(
  '/reset-password',
  passwordResetLimiter,
  validate(resetPasswordSchema),
  async (req, res) => {
    await authService.resetPassword(req.body.token, req.body.password);
    res.json({ message: 'Your password has been updated. You can sign in now.' });
  },
);

authRouter.post(
  '/change-password',
  requireAuth,
  validate(changePasswordSchema),
  async (req, res) => {
    await authService.changePassword(
      req.auth!.userId,
      req.body.currentPassword,
      req.body.newPassword,
    );
    res.json({ message: 'Password updated.' });
  },
);

/**
 * Danger Zone: a person erases their own account.
 *
 * The credentials and every personal record are removed, but the tickets,
 * replies and audit trail stay in the system, so the institution keeps its
 * history, the person keeps their right to be forgotten.
 */
authRouter.delete(
  '/account',
  requireAuth,
  validate(deleteAccountSchema),
  async (req, res) => {
    const result = await accountService.deleteOwnAccount(
      req.auth!,
      { currentPassword: req.body.currentPassword },
      requestMeta(req),
    );
    clearSessionCookies(res);
    res.json({
      message: 'Your account has been deleted.',
      retainedRecords: result.retained,
    });
  },
);
