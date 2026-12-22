import crypto from 'node:crypto';
import supertest from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ApiClient,
  TEST_PASSWORD,
  buildApp,
  createUser,
  prisma,
  resetDatabase,
} from './helpers/test-app';
import { getConfig } from '../src/config/env';
import { clock } from '../src/config/clock';
import { resetEmailProvider } from '../src/modules/notifications/email.provider';
import { deliverNotification } from '../src/modules/notifications/notification.service';
import {
  ensureMonthlySummaryScheduled,
  sendMonthlySummary,
} from '../src/modules/visitors/visitor.service';

const app = buildApp();
const ownerEmail = (
  getConfig().VISITOR_NOTIFY_EMAIL ?? getConfig().SUPPORT_EMAIL
).toLowerCase();

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0 Safari/537.36';

function beacon(input: { visitorId?: string; path?: string; userAgent?: string }) {
  return supertest(app)
    .post('/api/v1/visits')
    .set('User-Agent', input.userAgent ?? BROWSER_UA)
    .send({ visitorId: input.visitorId ?? crypto.randomUUID(), path: input.path ?? '/' });
}

async function loginAs(email: string): Promise<ApiClient> {
  const client = new ApiClient(app);
  await client.login(email, TEST_PASSWORD);
  return client;
}

describe('visitor analytics', () => {
  beforeEach(async () => {
    await resetDatabase();
    resetEmailProvider();
  });

  it('records a page view and queues one alert for the first visit of a visitor', async () => {
    const owner = await createUser({ email: ownerEmail, roles: ['SUPER_ADMIN'] });
    const visitorId = crypto.randomUUID();

    const first = await beacon({ visitorId, path: '/tickets/new' });
    expect(first.status).toBe(202);
    expect(first.body).toEqual({ recorded: true });

    const visitor = await prisma.visitor.findFirstOrThrow();
    expect(visitor.visitCount).toBe(1);
    expect(visitor.visitorKey).toHaveLength(64);
    // The raw client identifier is never stored.
    expect(visitor.visitorKey).not.toContain(visitorId);

    const alert = await prisma.notification.findFirstOrThrow({
      where: { type: 'VISITOR_NEW' },
    });
    expect(alert.recipientId).toBe(owner.id);
    expect(alert.payload).toMatchObject({
      visitorPath: '/tickets/new',
      visitorIp: expect.any(String),
    });

    // The alert is a real templated email, not just a row: deliver it and
    // inspect what the provider would have sent.
    const delivery = await deliverNotification(alert.id);
    expect(delivery.sent).toBe(true);
    const stored = await prisma.notification.findUniqueOrThrow({ where: { id: alert.id } });
    const rendered = (stored.payload as {
      rendered?: { subject?: string; text?: string; html?: string };
    }).rendered;
    expect(stored.status).toBe('SENT');
    expect(rendered?.subject).toContain('/tickets/new');
    expect(rendered?.text).toContain('A new visitor opened Campus Resolve.');
    expect(rendered?.text).toContain('IP address');
    expect(rendered?.text).toContain('/tickets/new');
    expect(rendered?.html).toContain('<!doctype html>');
    expect(rendered?.html).toContain('A new visitor opened Campus Resolve.');

    // A returning visitor is a new page view but not a new person.
    const second = await beacon({ visitorId, path: '/' });
    expect(second.status).toBe(202);
    expect(await prisma.visit.count()).toBe(2);
    expect(await prisma.notification.count({ where: { type: 'VISITOR_NEW' } })).toBe(1);
    expect((await prisma.visitor.findFirstOrThrow()).visitCount).toBe(2);
  });

  it('separates two people behind the same address by their visitor id', async () => {
    await createUser({ email: ownerEmail, roles: ['SUPER_ADMIN'] });

    await beacon({ visitorId: crypto.randomUUID() });
    await beacon({ visitorId: crypto.randomUUID() });

    expect(await prisma.visitor.count()).toBe(2);
    expect(await prisma.notification.count({ where: { type: 'VISITOR_NEW' } })).toBe(2);
  });

  it('ignores crawlers so they neither count nor send mail', async () => {
    await createUser({ email: ownerEmail, roles: ['SUPER_ADMIN'] });

    const response = await beacon({ userAgent: 'Googlebot/2.1 (+http://www.google.com/bot.html)' });
    expect(response.status).toBe(202);
    expect(response.body).toEqual({ recorded: false });
    expect(await prisma.visit.count()).toBe(0);
    expect(await prisma.visitor.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(0);
  });

  it('rejects a beacon without a page path', async () => {
    const response = await supertest(app)
      .post('/api/v1/visits')
      .set('User-Agent', BROWSER_UA)
      .send({ visitorId: crypto.randomUUID() });
    expect(response.status).toBe(422);
  });

  it('serves the bucketed analytics to administrators only', async () => {
    await createUser({ email: ownerEmail, roles: ['SUPER_ADMIN'] });
    await createUser({ email: 'student@live.gctu.edu.gh', studentId: '10234567' });

    for (const path of ['/', '/help', '/help']) {
      await beacon({ path });
    }

    const admin = await loginAs(ownerEmail);
    const response = await admin.get('/api/v1/admin/visitors?granularity=week');
    expect(response.status).toBe(200);
    expect(response.body.analytics.granularity).toBe('week');
    expect(response.body.analytics.summary.totalVisits).toBe(3);
    expect(response.body.analytics.summary.uniqueVisitors).toBe(3);
    expect(response.body.analytics.series).toHaveLength(12);
    expect(response.body.analytics.topPages[0]).toEqual({ path: '/help', visits: 2 });
    expect(response.body.analytics.recent).toHaveLength(3);

    const student = await loginAs('student@live.gctu.edu.gh');
    const forbidden = await student.get('/api/v1/admin/visitors');
    expect(forbidden.status).toBe(403);
  });

  it('queues one monthly recap per month and keeps the chain going', async () => {
    const owner = await createUser({ email: ownerEmail, roles: ['SUPER_ADMIN'] });
    await beacon({ path: '/' });
    await beacon({ path: '/help' });

    const now = clock.now();
    const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    // A second call for the same month must not create a second job.
    await ensureMonthlySummaryScheduled(now);
    await ensureMonthlySummaryScheduled(now);
    const jobs = await prisma.job.findMany({ where: { type: 'VISITOR_MONTHLY_SUMMARY' } });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.dedupeKey).toBe(
      `visitor-summary:${periodStart.toISOString().slice(0, 7)}`,
    );

    const recap = await sendMonthlySummary(periodStart.toISOString());
    expect(recap.visits).toBe(2);
    expect(recap.uniqueVisitors).toBe(2);
    expect(recap.notified).toBe(true);

    const summary = await prisma.notification.findFirstOrThrow({
      where: { type: 'VISITOR_MONTHLY_SUMMARY' },
    });
    expect(summary.recipientId).toBe(owner.id);
    expect(summary.payload).toMatchObject({ visitsCount: 2, uniqueVisitors: 2 });

    // The recap is templated too: the subject names the month and the body
    // carries the numbers and the most visited pages.
    const delivery = await deliverNotification(summary.id);
    expect(delivery.sent).toBe(true);
    const storedSummary = await prisma.notification.findUniqueOrThrow({
      where: { id: summary.id },
    });
    const renderedSummary = (storedSummary.payload as {
      rendered?: { subject?: string; text?: string; html?: string };
    }).rendered;
    expect(renderedSummary?.subject).toContain(
      periodStart.toLocaleDateString('en-GB', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }),
    );
    expect(renderedSummary?.text).toContain('Total visits: 2');
    expect(renderedSummary?.text).toContain('Unique visitors: 2');
    expect(renderedSummary?.text).toContain('/help (1)');
    expect(renderedSummary?.html).toContain('Most visited pages');

    // The next month is now queued.
    const next = new Date(Date.UTC(periodStart.getUTCFullYear(), periodStart.getUTCMonth() + 1, 1));
    const nextJob = await prisma.job.findUnique({
      where: { dedupeKey: `visitor-summary:${next.toISOString().slice(0, 7)}` },
    });
    expect(nextJob).not.toBeNull();

    // Re-running the same recap is idempotent.
    await sendMonthlySummary(periodStart.toISOString());
    expect(
      await prisma.notification.count({ where: { type: 'VISITOR_MONTHLY_SUMMARY' } }),
    ).toBe(1);
  });

  it('falls back to the most senior administrator when the configured address has no account', async () => {
    const admin = await createUser({
      email: 'someone-else@live.gctu.edu.gh',
      roles: ['ADMIN'],
    });

    await beacon({});

    const alert = await prisma.notification.findFirstOrThrow({
      where: { type: 'VISITOR_NEW' },
    });
    expect(alert.recipientId).toBe(admin.id);
  });
});
