-- Expand the notification catalogue: Google self-registration plus account
-- security and staff feedback messages.

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'GOOGLE_WELCOME';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PASSWORD_CHANGED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ACCOUNT_LOCKED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ACCOUNT_REACTIVATED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ACCOUNT_DEACTIVATED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ROLE_CHANGED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'FEEDBACK_RECEIVED';
