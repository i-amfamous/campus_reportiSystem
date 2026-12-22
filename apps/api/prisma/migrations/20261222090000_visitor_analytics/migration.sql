-- Visitor analytics: page views, unique visitors, new-visitor alerts and the
-- monthly recap notification.

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'VISITOR_NEW';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'VISITOR_MONTHLY_SUMMARY';

ALTER TYPE "JobType" ADD VALUE IF NOT EXISTS 'VISITOR_MONTHLY_SUMMARY';

-- CreateTable
CREATE TABLE "visitors" (
    "id" UUID NOT NULL,
    "visitorKey" VARCHAR(64) NOT NULL,
    "ipAddress" VARCHAR(64) NOT NULL,
    "userAgent" VARCHAR(512),
    "country" VARCHAR(80),
    "firstPath" VARCHAR(255),
    "referrer" VARCHAR(255),
    "visitCount" INTEGER NOT NULL DEFAULT 0,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visitors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visits" (
    "id" UUID NOT NULL,
    "visitorId" UUID NOT NULL,
    "path" VARCHAR(255) NOT NULL,
    "referrer" VARCHAR(255),
    "ipAddress" VARCHAR(64) NOT NULL,
    "userAgent" VARCHAR(512),
    "country" VARCHAR(80),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "visitors_visitorKey_key" ON "visitors"("visitorKey");

-- CreateIndex
CREATE INDEX "visitors_firstSeenAt_idx" ON "visitors"("firstSeenAt");

-- CreateIndex
CREATE INDEX "visitors_lastSeenAt_idx" ON "visitors"("lastSeenAt");

-- CreateIndex
CREATE INDEX "visits_createdAt_idx" ON "visits"("createdAt");

-- CreateIndex
CREATE INDEX "visits_visitorId_createdAt_idx" ON "visits"("visitorId", "createdAt");

-- CreateIndex
CREATE INDEX "visits_path_idx" ON "visits"("path");

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_visitorId_fkey" FOREIGN KEY ("visitorId") REFERENCES "visitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
