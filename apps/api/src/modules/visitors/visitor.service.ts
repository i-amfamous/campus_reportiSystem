import crypto from 'node:crypto';
import type { VisitorGranularity } from '@campus-resolve/shared';
import { prisma } from '../../lib/prisma';
import { clock } from '../../config/clock';
import { getConfig } from '../../config/env';
import { logger } from '../../config/logger';
import { forbidden } from '../../lib/errors';
import { enqueueJob } from '../../jobs/queue';
import { queueNotification } from '../notifications/notification.service';
import type { AuthContext } from '../auth/auth.types';

/**
 * Visitor analytics.
 *
 * Every page view is recorded as a `Visit`; a `Visitor` represents one
 * browser/device. The visitor key is a one-way hash, so the analytics can tell
 * two people behind the same campus NAT apart without storing a raw client
 * identifier. A brand-new visitor and the monthly recap are delivered through
 * the same notification outbox as every other email.
 */

/** Crawlers and link previews would inflate the numbers and spam the inbox. */
const BOT_PATTERN =
  /bot\b|bot\/|crawl|spider|headless|preview|slurp|facebookexternalhit|python-requests|curl\/|wget\/|axios\/|go-http-client/i;

export function isLikelyBot(userAgent: string | undefined | null): boolean {
  return Boolean(userAgent && BOT_PATTERN.test(userAgent));
}

/** `::ffff:127.0.0.1` and `127.0.0.1` are the same client. */
function normalizeIp(ipAddress: string | undefined): string {
  const value = ipAddress?.trim() || 'unknown';
  return value.replace(/^::ffff:/i, '').slice(0, 64);
}

/**
 * Stable anonymous key for a visitor. A browser-supplied anonymous id is
 * preferred (it survives an address change); the address and user agent are
 * the fallback for clients that do not keep one.
 */
function visitorKeyFor(
  visitorId: string | undefined,
  ipAddress: string,
  userAgent: string | undefined,
): string {
  const basis = visitorId
    ? `id:${visitorId}`
    : `ip:${ipAddress}|ua:${userAgent ?? ''}`;
  return crypto.createHash('sha256').update(basis).digest('hex');
}

function truncate(value: string | undefined, length: number): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, length) : undefined;
}

export interface VisitInput {
  visitorId?: string | undefined;
  path: string;
  referrer?: string | undefined;
  ipAddress?: string | undefined;
  userAgent?: string | undefined;
  country?: string | undefined;
}

export interface VisitResult {
  recorded: boolean;
  newVisitor: boolean;
  visitorId?: string;
}

const startOfUtcDay = (date: Date): Date =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

const startOfUtcWeek = (date: Date): Date => {
  const day = startOfUtcDay(date);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day;
};

const startOfUtcMonth = (date: Date): Date =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));

const startOfUtcYear = (date: Date): Date =>
  new Date(Date.UTC(date.getUTCFullYear(), 0, 1));

function addUtcDays(date: Date, days: number): Date {
  const copy = new Date(date.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function addUtcMonths(date: Date, months: number): Date {
  const copy = new Date(date.getTime());
  copy.setUTCMonth(copy.getUTCMonth() + months);
  return copy;
}

/** Records one page view, notifying the owner when it is a new visitor. */
export async function recordVisit(input: VisitInput): Promise<VisitResult> {
  if (!getConfig().VISITOR_TRACKING_ENABLED) {
    return { recorded: false, newVisitor: false };
  }
  if (isLikelyBot(input.userAgent)) {
    return { recorded: false, newVisitor: false };
  }

  const ipAddress = normalizeIp(input.ipAddress);
  const userAgent = truncate(input.userAgent, 512);
  const path = truncate(input.path, 255) ?? '/';
  const referrer = truncate(input.referrer, 255);
  const country = truncate(input.country, 80);
  const visitorKey = visitorKeyFor(input.visitorId, ipAddress, userAgent);
  const now = clock.now();

  const existing = await prisma.visitor.findUnique({ where: { visitorKey } });
  let visitor;
  let newVisitor = false;

  if (existing) {
    visitor = await prisma.visitor.update({
      where: { id: existing.id },
      data: {
        lastSeenAt: now,
        ipAddress,
        userAgent: userAgent ?? existing.userAgent,
        country: country ?? existing.country,
        visitCount: { increment: 1 },
      },
    });
  } else {
    try {
      visitor = await prisma.visitor.create({
        data: {
          visitorKey,
          ipAddress,
          userAgent,
          country,
          firstPath: path,
          referrer,
          visitCount: 1,
          firstSeenAt: now,
          lastSeenAt: now,
        },
      });
      newVisitor = true;
    } catch (error) {
      // Two simultaneous page views from the same new visitor: the loser of
      // the insert race continues on the winner's row.
      if (!isUniqueViolation(error)) throw error;
      const raced = await prisma.visitor.findUniqueOrThrow({ where: { visitorKey } });
      visitor = await prisma.visitor.update({
        where: { id: raced.id },
        data: {
          lastSeenAt: now,
          ipAddress,
          userAgent: userAgent ?? raced.userAgent,
          country: country ?? raced.country,
          visitCount: { increment: 1 },
        },
      });
    }
  }

  await prisma.visit.create({
    data: {
      visitorId: visitor.id,
      path,
      referrer,
      ipAddress,
      userAgent,
      country,
      createdAt: now,
    },
  });

  if (newVisitor) {
    // Neither a mail failure nor a scheduling problem may break the beacon.
    await Promise.allSettled([
      notifyOwnerOfNewVisitor({
        visitorId: visitor.id,
        ipAddress,
        country,
        path,
        referrer,
        userAgent,
        seenAt: now,
      }),
      ensureMonthlySummaryScheduled(now),
    ]);
  }

  return { recorded: true, newVisitor, visitorId: visitor.id };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'P2002'
  );
}

/**
 * The person who receives the visitor mail: the configured address when it
 * belongs to an account, otherwise the most senior administrator.
 */
async function resolveOwner() {
  const email = (
    getConfig().VISITOR_NOTIFY_EMAIL ??
    getConfig().SUPPORT_EMAIL
  ).toLowerCase();

  const configured = await prisma.user.findUnique({ where: { email } });
  if (configured) return configured;

  return prisma.user.findFirst({
    where: {
      accountStatus: { notIn: ['DEACTIVATED', 'SUSPENDED'] },
      roles: { some: { role: { name: { in: ['SUPER_ADMIN', 'ADMIN'] } } } },
    },
    orderBy: { createdAt: 'asc' },
  });
}

async function notifyOwnerOfNewVisitor(info: {
  visitorId: string;
  ipAddress: string;
  country: string | undefined;
  path: string;
  referrer: string | undefined;
  userAgent: string | undefined;
  seenAt: Date;
}): Promise<void> {
  try {
    const owner = await resolveOwner();
    if (!owner) {
      logger.warn('New visitor not emailed: no administrator account exists');
      return;
    }
    await queueNotification({
      recipientId: owner.id,
      type: 'VISITOR_NEW',
      idempotencyKey: `visitor-new:${info.visitorId}`,
      payload: {
        detail: `New visitor from ${info.ipAddress}`,
        visitorIp: info.ipAddress,
        visitorCountry: info.country,
        visitorPath: info.path,
        visitorReferrer: info.referrer,
        visitorUserAgent: info.userAgent,
        occurredAt: info.seenAt.toISOString(),
      },
    });
  } catch (error) {
    logger.warn('New visitor notification failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Makes sure a recap of the current month is queued for the first of the next
 * month. The dedupe key keeps it to one job per month no matter how many
 * visitors arrive.
 */
export async function ensureMonthlySummaryScheduled(now: Date = clock.now()): Promise<void> {
  const periodStart = startOfUtcMonth(now);
  const runAt = new Date(addUtcMonths(periodStart, 1).getTime() + 10 * 60_000);
  await enqueueJob(
    'VISITOR_MONTHLY_SUMMARY',
    { periodStart: periodStart.toISOString() },
    {
      dedupeKey: `visitor-summary:${periodStart.toISOString().slice(0, 7)}`,
      runAt,
    },
  ).catch((error: unknown) => {
    logger.warn('Monthly visitor summary could not be scheduled', {
      error: error instanceof Error ? error.message : String(error),
    });
  });
}

export interface MonthlySummaryResult {
  periodStart: string;
  periodEnd: string;
  visits: number;
  uniqueVisitors: number;
  notified: boolean;
}

/** Sends the recap for one month and keeps the chain going. */
export async function sendMonthlySummary(
  periodStartIso: string,
): Promise<MonthlySummaryResult> {
  const periodStart = startOfUtcMonth(new Date(periodStartIso));
  const periodEnd = addUtcMonths(periodStart, 1);
  const where = { createdAt: { gte: periodStart, lt: periodEnd } };

  const [visits, groups, pages] = await Promise.all([
    prisma.visit.count({ where }),
    prisma.visit.groupBy({
      by: ['visitorId'],
      where,
      _count: { _all: true },
    }),
    prisma.visit.groupBy({
      by: ['path'],
      where,
      _count: { _all: true },
    }),
  ]);
  const uniqueVisitors = groups.length;

  const periodLabel = periodStart.toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const topPages = pages
    .map((entry) => ({ path: entry.path, visits: entry._count._all }))
    .sort((left, right) => right.visits - left.visits)
    .slice(0, 8)
    .map((entry) => `${entry.path} (${entry.visits})`);

  let notified = false;
  const owner = await resolveOwner();
  if (owner) {
    const queued = await queueNotification({
      recipientId: owner.id,
      type: 'VISITOR_MONTHLY_SUMMARY',
      idempotencyKey: `visitor-summary:${periodStart.toISOString().slice(0, 7)}:${owner.id}`,
      payload: {
        detail: `${visits} visit(s) and ${uniqueVisitors} unique visitor(s) in ${periodLabel}`,
        periodLabel,
        visitsCount: visits,
        uniqueVisitors,
        summaryLines: topPages,
      },
    });
    notified = queued.created || queued.notification.status === 'SENT';
  }

  // Keep the next recap queued even if no visit ever arrives again.
  const next = addUtcMonths(periodStart, 1);
  await enqueueJob(
    'VISITOR_MONTHLY_SUMMARY',
    { periodStart: next.toISOString() },
    {
      dedupeKey: `visitor-summary:${next.toISOString().slice(0, 7)}`,
      runAt: new Date(addUtcMonths(next, 1).getTime() + 10 * 60_000),
    },
  ).catch(() => null);

  return {
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
    visits,
    uniqueVisitors,
    notified,
  };
}

const BUCKET_COUNTS: Record<VisitorGranularity, number> = {
  day: 30,
  week: 12,
  month: 12,
  year: 5,
};

const BUCKET_STEP_MS: Record<VisitorGranularity, number> = {
  day: 86_400_000,
  week: 7 * 86_400_000,
  month: 0,
  year: 0,
};

function bucketStart(date: Date, granularity: VisitorGranularity): Date {
  switch (granularity) {
    case 'day':
      return startOfUtcDay(date);
    case 'week':
      return startOfUtcWeek(date);
    case 'month':
      return startOfUtcMonth(date);
    case 'year':
      return startOfUtcYear(date);
  }
}

function nextBucket(date: Date, granularity: VisitorGranularity): Date {
  switch (granularity) {
    case 'day':
      return new Date(date.getTime() + BUCKET_STEP_MS.day);
    case 'week':
      return new Date(date.getTime() + BUCKET_STEP_MS.week);
    case 'month':
      return addUtcMonths(date, 1);
    case 'year':
      return addUtcMonths(date, 12);
  }
}

export interface VisitorSeriesPoint {
  bucket: string;
  label: string;
  visits: number;
  uniqueVisitors: number;
}

export interface VisitorAnalytics {
  granularity: VisitorGranularity;
  summary: {
    totalVisits: number;
    uniqueVisitors: number;
    today: number;
    thisWeek: number;
    thisMonth: number;
    thisYear: number;
    uniqueThisMonth: number;
  };
  series: VisitorSeriesPoint[];
  topPages: Array<{ path: string; visits: number }>;
  topCountries: Array<{ country: string; visits: number }>;
  topReferrers: Array<{ referrer: string; visits: number }>;
  recent: Array<{
    id: string;
    path: string;
    ipAddress: string;
    country: string | null;
    userAgent: string | null;
    createdAt: Date;
    visitor: { id: string; visitCount: number; firstSeenAt: Date };
  }>;
}

/** Everything the admin visitors page needs, for one bucket size. */
export async function getVisitorAnalytics(
  auth: AuthContext,
  options: { granularity?: VisitorGranularity } = {},
): Promise<VisitorAnalytics> {
  if (!auth.permissions.has('analytics:global')) {
    throw forbidden('Visitor analytics are restricted to administrators.');
  }

  const granularity = options.granularity ?? 'month';
  const now = clock.now();
  const today = startOfUtcDay(now);
  const week = startOfUtcWeek(now);
  const month = startOfUtcMonth(now);
  const year = startOfUtcYear(now);

  const bucketCount = BUCKET_COUNTS[granularity];
  const currentBucket = bucketStart(now, granularity);
  let firstBucket = currentBucket;
  for (let index = 1; index < bucketCount; index += 1) {
    firstBucket =
      granularity === 'day'
        ? addUtcDays(firstBucket, -1)
        : granularity === 'week'
          ? addUtcDays(firstBucket, -7)
          : granularity === 'month'
            ? addUtcMonths(firstBucket, -1)
            : addUtcMonths(firstBucket, -12);
  }
  const rangeEnd = nextBucket(currentBucket, granularity);

  // Bucket in application code instead of using PostgreSQL's date_trunc():
  // PostgreSQL-compatible TiDB Cloud Starter does not implement all PostgreSQL
  // date/time functions, while Prisma queries work identically on both engines.
  const [totalVisits, uniqueVisitors, todayCount, weekCount, monthCount, yearCount, visitsInRange, uniqueMonthRows, topPages, topCountries, topReferrers, recent] =
    await Promise.all([
      prisma.visit.count(),
      prisma.visitor.count(),
      prisma.visit.count({ where: { createdAt: { gte: today } } }),
      prisma.visit.count({ where: { createdAt: { gte: week } } }),
      prisma.visit.count({ where: { createdAt: { gte: month } } }),
      prisma.visit.count({ where: { createdAt: { gte: year } } }),
      prisma.visit.findMany({
        where: { createdAt: { gte: firstBucket, lt: rangeEnd } },
        select: { createdAt: true, visitorId: true },
      }),
      prisma.visit.findMany({
        where: { createdAt: { gte: month } },
        distinct: ['visitorId'],
        select: { visitorId: true },
      }),
      prisma.visit.groupBy({ by: ['path'], _count: { _all: true } }),
      prisma.visit.groupBy({ by: ['country'], _count: { _all: true } }),
      prisma.visit.groupBy({ by: ['referrer'], _count: { _all: true } }),
      prisma.visit.findMany({
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: {
          visitor: { select: { id: true, visitCount: true, firstSeenAt: true } },
        },
      }),
    ]);

  const counts = new Map<string, { visits: number; visitorIds: Set<string> }>();
  for (const visit of visitsInRange) {
    const key = bucketStart(visit.createdAt, granularity).toISOString();
    let entry = counts.get(key);
    if (!entry) {
      entry = { visits: 0, visitorIds: new Set() };
      counts.set(key, entry);
    }
    entry.visits += 1;
    entry.visitorIds.add(visit.visitorId);
  }

  const series: VisitorSeriesPoint[] = [];
  for (let cursor = firstBucket, index = 0; index < bucketCount; index += 1) {
    const key = cursor.toISOString();
    const entry = counts.get(key);
    series.push({
      bucket: key,
      label: formatBucketLabel(cursor, granularity),
      visits: entry?.visits ?? 0,
      uniqueVisitors: entry?.visitorIds.size ?? 0,
    });
    cursor = nextBucket(cursor, granularity);
  }

  const byCount = <T extends { _count: { _all: number } }>(entry: T) =>
    entry._count._all;
  const sortByCount = <T extends { _count: { _all: number } }>(left: T, right: T) =>
    byCount(right) - byCount(left);

  return {
    granularity,
    summary: {
      totalVisits,
      uniqueVisitors,
      today: todayCount,
      thisWeek: weekCount,
      thisMonth: monthCount,
      thisYear: yearCount,
      uniqueThisMonth: uniqueMonthRows.length,
    },
    series,
    topPages: topPages
      .sort(sortByCount)
      .slice(0, 8)
      .map((entry) => ({ path: entry.path, visits: byCount(entry) })),
    topCountries: topCountries
      .sort(sortByCount)
      .slice(0, 8)
      .map((entry) => ({
        country: entry.country ?? 'Unknown',
        visits: byCount(entry),
      })),
    topReferrers: topReferrers
      .filter((entry) => entry.referrer)
      .sort(sortByCount)
      .slice(0, 8)
      .map((entry) => ({ referrer: entry.referrer!, visits: byCount(entry) })),
    recent,
  };
}

function formatBucketLabel(date: Date, granularity: VisitorGranularity): string {
  switch (granularity) {
    case 'day':
      return date.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      });
    case 'week':
      return `Week of ${date.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      })}`;
    case 'month':
      return date.toLocaleDateString('en-GB', {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      });
    case 'year':
      return String(date.getUTCFullYear());
  }
}
