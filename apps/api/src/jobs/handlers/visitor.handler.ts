import { sendMonthlySummary } from '../../modules/visitors/visitor.service';

export interface VisitorSummaryJobPayload {
  /** First instant of the month the recap covers. */
  periodStart?: string;
}

/**
 * Monthly visitor recap. Runs on the first of the month for the month that
 * just ended, and queues the next month's run so the chain never stops.
 */
export async function handleVisitorSummaryJob(payload: VisitorSummaryJobPayload) {
  const periodStart = payload.periodStart ?? new Date().toISOString();
  const result = await sendMonthlySummary(periodStart);
  return {
    periodStart: result.periodStart,
    periodEnd: result.periodEnd,
    visits: result.visits,
    uniqueVisitors: result.uniqueVisitors,
    notified: result.notified,
  };
}
