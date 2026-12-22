import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  createTicketSchema,
  STATUS_LABELS,
  TICKET_STATUSES,
  type CreateTicketInput,
  type TicketStatus,
} from '@campus-resolve/shared';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Building2,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Copy,
  CreditCard,
  FilePlus2,
  FileText,
  GraduationCap,
  Inbox,
  LayoutGrid,
  List,
  Lock,
  MessageSquareText,
  MonitorSmartphone,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Tag,
  UserCheck,
  X,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  Pagination,
  PriorityBadge,
  Select,
  StatusBadge,
  Table,
  Td,
  Textarea,
  Th,
  Tr,
  cn,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { formatDateTime, formatMinutesAsDuration, relativeTime } from '../../lib/format';
import type { TicketSummary } from '../../types';
import {
  errorMessage,
  useAcademicPeriods,
  useCategories,
  useCreateTicket,
  useDepartments,
  useDepartmentOfficers,
  useMyTickets,
  useNotifications,
  useRoleDashboard,
} from './api';

// Charts are loaded only when a dashboard is opened.
const RoleDashboardCharts = lazy(() =>
  import('../admin/charts').then((module) => ({ default: module.RoleDashboardCharts })),
);

const STATUS_DOT_COLOR: Record<TicketStatus, string> = {
  SUBMITTED: 'bg-slate-400',
  AWAITING_ASSIGNMENT: 'bg-amber-400',
  ASSIGNED: 'bg-sky-500',
  ACKNOWLEDGED: 'bg-indigo-500',
  IN_PROGRESS: 'bg-blue-500',
  AWAITING_STUDENT: 'bg-violet-500',
  AWAITING_EXTERNAL: 'bg-cyan-500',
  ESCALATED: 'bg-orange-500',
  RESOLVED: 'bg-emerald-500',
  CLOSED: 'bg-slate-400',
  REOPENED: 'bg-rose-500',
  WITHDRAWN: 'bg-slate-300',
};

const STATUS_ACCENT_BAR: Record<TicketStatus, string> = {
  SUBMITTED: 'bg-slate-300 dark:bg-slate-600',
  AWAITING_ASSIGNMENT: 'bg-amber-400',
  ASSIGNED: 'bg-sky-500',
  ACKNOWLEDGED: 'bg-indigo-500',
  IN_PROGRESS: 'bg-blue-500',
  AWAITING_STUDENT: 'bg-violet-500',
  AWAITING_EXTERNAL: 'bg-cyan-500',
  ESCALATED: 'bg-orange-500',
  RESOLVED: 'bg-emerald-500',
  CLOSED: 'bg-slate-300 dark:bg-slate-700',
  REOPENED: 'bg-rose-500',
  WITHDRAWN: 'bg-slate-200 dark:bg-slate-700',
};

const QUICK_TOPICS = [
  { label: 'Missing result', topic: 'result', icon: GraduationCap },
  { label: 'Fees & payment', topic: 'payment', icon: CreditCard },
  { label: 'Portal / ICT', topic: 'ict', icon: MonitorSmartphone },
  { label: 'Registration', topic: 'registration', icon: FileText },
] as const;

const QUICK_STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: '', label: 'All' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'AWAITING_STUDENT', label: 'Awaiting you' },
  { value: 'AWAITING_ASSIGNMENT', label: 'Unassigned' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'CLOSED', label: 'Closed' },
];

function greetingForHour(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function firstNameOf(fullName: string | undefined): string {
  if (!fullName) return '';
  return fullName.trim().split(/\s+/)[0] ?? '';
}

function formatNotificationMeta(type: string): { label: string; tone: string } {
  const map: Record<string, { label: string; tone: string }> = {
    TICKET_CREATED: {
      label: 'Report received & logged',
      tone: 'bg-brand-50 text-brand-600 dark:bg-brand-950/60 dark:text-brand-300',
    },
    TICKET_ASSIGNED: {
      label: 'Assigned to an officer',
      tone: 'bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300',
    },
    TICKET_ACKNOWLEDGED: {
      label: 'Acknowledged by department',
      tone: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300',
    },
    TICKET_STATUS_CHANGED: {
      label: 'Report status updated',
      tone: 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-300',
    },
    TICKET_RESOLVED: {
      label: 'Report marked as resolved',
      tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300',
    },
    TICKET_REOPENED: {
      label: 'Report reopened',
      tone: 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300',
    },
    TICKET_ESCALATED: {
      label: 'Report escalated for review',
      tone: 'bg-orange-50 text-orange-600 dark:bg-orange-950/60 dark:text-orange-300',
    },
    MESSAGE_RECEIVED: {
      label: 'New reply on your report',
      tone: 'bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-300',
    },
    INFORMATION_REQUESTED: {
      label: 'More information requested',
      tone: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300',
    },
    REMINDER_SENT: {
      label: 'Service reminder sent',
      tone: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    },
  };
  if (map[type]) return map[type]!;
  const clean = type.replace(/_/g, ' ').toLowerCase();
  return {
    label: clean.charAt(0).toUpperCase() + clean.slice(1),
    tone: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  };
}

function ResolutionRing({ percentage }: { percentage: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative inline-flex h-[84px] w-[84px] shrink-0 items-center justify-center">
      <svg className="h-full w-full -rotate-90" viewBox="0 0 84 84" aria-hidden>
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="7"
        />
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke="url(#studentResolutionGradient)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
        <defs>
          <linearGradient id="studentResolutionGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#34d399" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-lg font-bold tabular-nums leading-none text-white">{clamped}%</span>
        <span className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-sky-100/75">
          done
        </span>
      </div>
    </div>
  );
}

function HeroBackdrop() {
  return (
    <>
      <div aria-hidden className="student-hero-grid pointer-events-none absolute inset-0" />
      <div aria-hidden className="student-hero-shine pointer-events-none absolute inset-0" />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-28 left-12 h-64 w-64 rounded-full bg-teal-400/15 blur-3xl"
      />
    </>
  );
}

function StudentKpiCard({
  label,
  value,
  hint,
  icon: Icon,
  iconClass,
  valueClass,
  to,
  delayClass,
}: {
  label: string;
  value: number;
  hint: string;
  icon: typeof FileText;
  iconClass: string;
  valueClass?: string;
  to: string;
  delayClass: string;
}) {
  return (
    <Link
      to={to}
      className={cn(
        'student-card-hover group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 dark:border-slate-800 dark:bg-slate-900 dark:focus-visible:ring-offset-slate-950',
        'hover:border-brand-300 hover:shadow-soft dark:hover:border-brand-700',
        delayClass,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span
          className={cn(
            'inline-flex h-10 w-10 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105',
            iconClass,
          )}
        >
          <Icon className="h-5 w-5" aria-hidden />
        </span>
        <ArrowUpRight
          className="h-4 w-4 text-slate-300 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand-600 dark:text-slate-600 dark:group-hover:text-brand-400"
          aria-hidden
        />
      </div>
      <div className="mt-4">
        <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </p>
        <p
          className={cn(
            'mt-1 text-3xl font-bold tabular-nums tracking-tight text-slate-950 dark:text-white',
            valueClass,
          )}
        >
          {value}
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      </div>
    </Link>
  );
}

export function StudentDashboardPage() {
  const auth = useAuth();
  const dashboard = useRoleDashboard();
  const tickets = useMyTickets({ pageSize: 100 });
  const notifications = useNotifications();

  const items = tickets.data?.items ?? [];
  const needsAttention = items.filter((ticket) => ticket.status === 'AWAITING_STUDENT');
  const recent = [...items]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 6);

  if (tickets.isLoading || dashboard.isLoading) {
    return <LoadingState label="Loading your dashboard…" />;
  }
  if (tickets.isError || dashboard.isError) {
    return (
      <ErrorState
        description={errorMessage(tickets.error ?? dashboard.error)}
        action={
          <Button
            onClick={() => {
              void tickets.refetch();
              void dashboard.refetch();
            }}
          >
            Try again
          </Button>
        }
      />
    );
  }

  const data = dashboard.data!.dashboard;
  const totals = data.totals;
  const hasReports = totals.total > 0;
  const firstName = firstNameOf(auth.user?.fullName);
  const greeting = greetingForHour();

  const heroSubtitle =
    totals.awaitingStudent > 0
      ? `You have ${totals.awaitingStudent} report${totals.awaitingStudent === 1 ? '' : 's'} waiting for your reply so the team can keep moving.`
      : totals.open > 0
        ? `${totals.open} active report${totals.open === 1 ? ' is' : 's are'} being handled right now. Every update shows up here in real time.`
        : hasReports
          ? 'All of your submitted reports are settled. Need help with something new? File a report in under a minute.'
          : 'Your personal hub for campus support. Submit an academic or administrative issue once and track every step clearly.';

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-4">
      {/* Modern Student Hero */}
      <section className="student-hero-surface animate-rise relative overflow-hidden rounded-3xl border border-white/10 px-6 py-7 text-white shadow-[0_28px_70px_-34px_rgba(11,20,42,0.75)] sm:px-8 sm:py-9 lg:px-10 lg:py-10">
        <HeroBackdrop />

        <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-center">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-sky-100 ring-1 ring-inset ring-white/15 backdrop-blur">
                <Sparkles className="h-3.5 w-3.5 text-sky-300" aria-hidden />
                Student Portal
              </span>
              {data.period ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-slate-100 ring-1 ring-inset ring-white/15">
                  <CalendarRange className="h-3.5 w-3.5 text-teal-300" aria-hidden />
                  {data.period.label}
                </span>
              ) : null}
              {auth.user?.studentId ? (
                <span className="inline-flex items-center rounded-full bg-slate-950/30 px-2.5 py-1 font-mono text-[11px] font-medium text-sky-100/90 ring-1 ring-inset ring-white/10">
                  ID {auth.user.studentId}
                </span>
              ) : null}
            </div>

            <h1 className="mt-5 text-3xl font-semibold leading-[1.08] tracking-[-0.035em] text-white sm:text-4xl lg:text-[2.75rem]">
              {greeting}
              {firstName ? (
                <>
                  ,{' '}
                  <span className="bg-gradient-to-r from-sky-200 via-cyan-200 to-emerald-200 bg-clip-text text-transparent">
                    {firstName}
                  </span>
                </>
              ) : null}
            </h1>

            <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-200/85 sm:text-[0.95rem]">
              {heroSubtitle}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                to="/tickets/new"
                className="group inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-[0_12px_30px_-10px_rgba(255,255,255,0.45)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0e1a36]"
              >
                <Plus className="h-4 w-4 text-brand-600 transition-transform duration-200 group-hover:rotate-90" aria-hidden />
                Create new report
              </Link>
              <Link
                to="/tickets"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-medium text-white ring-1 ring-inset ring-white/20 backdrop-blur transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              >
                View all reports
                <ArrowRight className="h-4 w-4 text-sky-200" aria-hidden />
              </Link>
            </div>
          </div>

          {/* Glassmorphic Student Pulse & Quick Launch */}
          <div className="student-glass-tile rounded-2xl p-5 shadow-inner transition-colors">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-200/80">
                  Resolution pulse
                </p>
                <p className="mt-1 text-base font-semibold text-white">
                  {hasReports ? `${totals.resolved} of ${totals.total} resolved` : 'Ready when you are'}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-200/85">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-sky-400" aria-hidden />
                    {totals.open} open
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden />
                    {totals.awaitingStudent} waiting
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden />
                    {totals.resolved} done
                  </span>
                </div>
              </div>
              <ResolutionRing percentage={hasReports ? totals.resolutionRate : 0} />
            </div>

            <div className="mt-5 border-t border-white/10 pt-4">
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-sky-100/70">
                Quick report topics
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {QUICK_TOPICS.map(({ label, topic, icon: Icon }) => (
                  <Link
                    key={topic}
                    to={`/tickets/new?topic=${topic}`}
                    className="group flex items-center gap-2 rounded-xl bg-white/[0.06] px-3 py-2 text-xs font-medium text-white/90 ring-1 ring-inset ring-white/10 transition-all duration-150 hover:bg-white/[0.14] hover:text-white"
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-sky-300 transition-transform duration-150 group-hover:scale-110" aria-hidden />
                    <span className="truncate">{label}</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* New updates banner */}
      {totals.newSinceLastLogin > 0 ? (
        <Link
          to="/tickets"
          className="animate-rise-delay-1 group flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-200 bg-gradient-to-r from-brand-50 via-white to-sky-50 px-5 py-3.5 shadow-sm transition-all hover:border-brand-300 dark:border-brand-900/70 dark:from-brand-950/50 dark:via-slate-900 dark:to-sky-950/30 dark:hover:border-brand-700"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
              <Bell className="h-4 w-4" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {totals.newSinceLastLogin} new update{totals.newSinceLastLogin === 1 ? '' : 's'}{' '}
                since your last visit
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Open your reports list to see the latest progress from campus offices.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 dark:text-brand-300">
            Review reports
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
      ) : null}

      {/* Bento KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StudentKpiCard
          label="Reports submitted"
          value={totals.submittedByMe}
          hint={hasReports ? 'Every report you own' : 'Your first report starts here'}
          icon={FileText}
          iconClass="bg-brand-50 text-brand-600 dark:bg-brand-950/60 dark:text-brand-300"
          to="/tickets"
          delayClass="animate-rise-delay-1"
        />
        <StudentKpiCard
          label="Open now"
          value={totals.open}
          hint={totals.open > 0 ? 'Actively being handled' : 'Nothing open right now'}
          icon={Clock3}
          iconClass="bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300"
          to="/tickets?status=IN_PROGRESS"
          delayClass="animate-rise-delay-2"
        />
        <StudentKpiCard
          label="Awaiting response"
          value={totals.awaitingStudent}
          hint={
            totals.awaitingStudent > 0 ? 'Officers need your reply' : 'Nothing needs you right now'
          }
          icon={MessageSquareText}
          iconClass={
            totals.awaitingStudent > 0
              ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
              : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
          }
          valueClass={totals.awaitingStudent > 0 ? 'text-amber-600 dark:text-amber-400' : undefined}
          to="/tickets?status=AWAITING_STUDENT"
          delayClass="animate-rise-delay-3"
        />
        <StudentKpiCard
          label="Resolved"
          value={totals.resolved}
          hint={
            hasReports
              ? `${Math.round(totals.resolutionRate)}% resolution rate`
              : 'No reports yet'
          }
          icon={CheckCircle2}
          iconClass="bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300"
          valueClass="text-emerald-600 dark:text-emerald-400"
          to="/tickets?status=RESOLVED"
          delayClass="animate-rise-delay-4"
        />
      </div>

      {/* Action required banner */}
      {needsAttention.length > 0 ? (
        <section className="animate-rise-delay-2 rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50/50 p-5 shadow-sm dark:border-amber-900/70 dark:from-amber-950/40 dark:via-slate-900 dark:to-orange-950/20">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300">
                <AlertCircle className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Reports waiting for you
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  A department officer asked for extra information to keep moving.
                </p>
              </div>
            </div>
            <Badge tone="warning">{needsAttention.length} pending</Badge>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {needsAttention.map((ticket) => (
              <Link
                key={ticket.id}
                to={`/tickets/${ticket.id}`}
                className="student-card-hover group flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-white px-4 py-3.5 shadow-sm hover:border-amber-400 dark:border-amber-900/60 dark:bg-slate-900 dark:hover:border-amber-600"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      {ticket.referenceNumber}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      · {relativeTime(ticket.updatedAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-sm font-semibold text-slate-900 group-hover:text-amber-800 dark:text-white dark:group-hover:text-amber-200">
                    {ticket.subject}
                  </p>
                  {ticket.department?.name ? (
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {ticket.department.name}
                    </p>
                  ) : null}
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition-colors group-hover:bg-amber-200 dark:bg-amber-900/60 dark:text-amber-200">
                  Reply
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* Recent reports + Notifications feed */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="overflow-hidden rounded-2xl border-slate-200/80 lg:col-span-2 dark:border-slate-800">
          <CardHeader
            title="Recently updated reports"
            description={
              recent.length > 0
                ? 'Jump straight back into your latest conversations.'
                : 'Your submitted cases will appear here as soon as you file one.'
            }
            action={
              <Link
                to="/tickets"
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-950/60"
              >
                View all
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            }
          />
          {recent.length === 0 ? (
            <EmptyState
              title="No reports yet"
              description="Submit your first report and you will be able to follow every update, reply, and service target here."
              icon={<FilePlus2 className="h-5 w-5" aria-hidden />}
              action={
                <Link to="/tickets/new">
                  <Button>Create new report</Button>
                </Link>
              }
            />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {recent.map((ticket) => (
                <li key={ticket.id}>
                  <Link
                    to={`/tickets/${ticket.id}`}
                    className="group flex flex-col gap-2.5 px-5 py-4 transition-colors hover:bg-slate-50/90 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-slate-800/50"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={cn(
                          'mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-slate-100 dark:ring-slate-800',
                          STATUS_DOT_COLOR[ticket.status] ?? 'bg-slate-400',
                        )}
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {ticket.referenceNumber}
                          </span>
                          {ticket.department?.name ? (
                            <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {ticket.department.name}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 truncate text-sm font-semibold text-slate-900 transition-colors group-hover:text-brand-700 dark:text-slate-100 dark:group-hover:text-brand-300">
                          {ticket.subject}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-between gap-3 pl-5 sm:justify-end sm:pl-0">
                      <StatusBadge status={ticket.status} label={ticket.statusLabel} />
                      <span className="min-w-[4.75rem] text-right text-xs text-slate-500 dark:text-slate-400">
                        {relativeTime(ticket.updatedAt)}
                      </span>
                      <ChevronRight
                        className="h-4 w-4 text-slate-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-brand-600 dark:text-slate-600 dark:group-hover:text-brand-400"
                        aria-hidden
                      />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="overflow-hidden rounded-2xl border-slate-200/80 dark:border-slate-800">
          <CardHeader
            title="Notifications"
            description="Recent updates about your reports."
            action={
              (notifications.data?.items ?? []).length > 0 ? (
                <Badge tone="info">{(notifications.data?.items ?? []).length}</Badge>
              ) : null
            }
          />
          <CardBody className="space-y-2.5">
            {(notifications.data?.items ?? []).length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800">
                  <Bell className="h-4 w-4" aria-hidden />
                </span>
                <p className="mt-2.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                  All caught up
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Email and status updates appear here.
                </p>
              </div>
            ) : (
              (notifications.data?.items ?? []).slice(0, 7).map((notification) => {
                const meta = formatNotificationMeta(notification.type);
                const inner = (
                  <>
                    <span
                      className={cn(
                        'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                        meta.tone,
                      )}
                    >
                      <Bell className="h-3.5 w-3.5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {meta.label}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {formatDateTime(notification.createdAt)}
                      </p>
                    </div>
                  </>
                );

                return notification.ticketId ? (
                  <Link
                    key={notification.id}
                    to={`/tickets/${notification.ticketId}`}
                    className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5 transition-colors hover:border-brand-200 hover:bg-brand-50/40 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-brand-800 dark:hover:bg-brand-950/30"
                  >
                    {inner}
                  </Link>
                ) : (
                  <div
                    key={notification.id}
                    className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    {inner}
                  </div>
                );
              })
            )}
          </CardBody>
        </Card>
      </div>

      {/* Activity & Insights */}
      {hasReports ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2 px-1">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
                Activity &amp; insights
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Visual summary of your reports over the last two weeks.
              </p>
            </div>
          </div>
          <Suspense
            fallback={
              <Card className="rounded-2xl">
                <CardBody>
                  <LoadingState label="Loading your charts…" />
                </CardBody>
              </Card>
            }
          >
            <RoleDashboardCharts dashboard={data} audience="student" />
          </Suspense>
        </section>
      ) : null}
    </div>
  );
}

function TicketCardRow({ ticket }: { ticket: TicketSummary }) {
  return (
    <Link
      to={`/tickets/${ticket.id}`}
      className="student-card-hover group relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm hover:border-brand-300 hover:shadow-soft dark:border-slate-800 dark:bg-slate-900 dark:hover:border-brand-700"
    >
      <span
        aria-hidden
        className={cn(
          'absolute inset-y-0 left-0 w-1',
          STATUS_ACCENT_BAR[ticket.status] ?? 'bg-slate-300',
        )}
      />

      <div className="flex flex-col gap-3 pl-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {ticket.referenceNumber}
            </span>
            {ticket.overdue ? <Badge tone="danger">Overdue</Badge> : null}
            {ticket.escalationLevel > 0 ? (
              <Badge tone="warning">Escalated L{ticket.escalationLevel}</Badge>
            ) : null}
            <span className="text-xs text-slate-400 dark:text-slate-500">
              Updated {relativeTime(ticket.updatedAt)}
            </span>
          </div>

          <h3 className="mt-2 truncate text-base font-semibold tracking-tight text-slate-900 transition-colors group-hover:text-brand-700 dark:text-white dark:group-hover:text-brand-300">
            {ticket.subject}
          </h3>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
            {ticket.category?.name ? (
              <span className="inline-flex items-center gap-1.5">
                <Tag className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                {ticket.category.name}
              </span>
            ) : null}
            {ticket.department?.name ? (
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                {ticket.department.name}
              </span>
            ) : null}
            {ticket.assignedTo?.fullName ? (
              <span className="inline-flex items-center gap-1.5">
                <UserCheck className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                {ticket.assignedTo.fullName}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge status={ticket.status} label={ticket.statusLabel} />
            <PriorityBadge priority={ticket.priority} />
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 opacity-90 transition-all group-hover:translate-x-0.5 group-hover:opacity-100 dark:text-brand-400">
            Open case
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </span>
        </div>
      </div>
    </Link>
  );
}

export function TicketListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStatus = searchParams.get('status') ?? '';
  const initialSearch = searchParams.get('search') ?? '';

  const [page, setPage] = useState(1);
  const [status, setStatus] = useState(initialStatus);
  const [search, setSearch] = useState(initialSearch);
  const [view, setView] = useState<'cards' | 'table'>('cards');

  const dashboard = useRoleDashboard();
  const tickets = useMyTickets({
    page,
    pageSize: 20,
    status: status || undefined,
    search: search || undefined,
  });

  const totals = dashboard.data?.dashboard.totals;
  const items = tickets.data?.items ?? [];
  const hasActiveFilters = Boolean(status || search.trim());

  const applyStatus = (nextStatus: string) => {
    setStatus(nextStatus);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    if (nextStatus) next.set('status', nextStatus);
    else next.delete('status');
    setSearchParams(next, { replace: true });
  };

  const clearFilters = () => {
    setSearch('');
    setStatus('');
    setPage(1);
    setSearchParams({}, { replace: true });
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-4">
      {/* Compact Modern Hero */}
      <section className="student-hero-surface animate-rise relative overflow-hidden rounded-3xl border border-white/10 px-6 py-7 text-white shadow-[0_24px_60px_-32px_rgba(11,20,42,0.7)] sm:px-8 sm:py-8">
        <HeroBackdrop />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-sky-100 ring-1 ring-inset ring-white/15">
              <Inbox className="h-3.5 w-3.5 text-sky-300" aria-hidden />
              Case tracker
            </span>
            <h1 className="mt-4 text-3xl font-semibold tracking-[-0.03em] text-white sm:text-4xl">
              My reports
            </h1>
            <p className="mt-2 max-w-xl text-sm text-slate-200/85">
              Follow every report you have submitted, filter by status, and reply directly to
              campus departments.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/tickets/new"
              className="group inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-[0_12px_30px_-10px_rgba(255,255,255,0.4)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-sky-50"
            >
              <Plus className="h-4 w-4 text-brand-600 transition-transform group-hover:rotate-90" aria-hidden />
              Create new report
            </Link>
          </div>
        </div>

        {/* Interactive Hero Quick-Stats */}
        {totals ? (
          <div className="relative mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { label: 'All reports', value: totals.total, filter: '' },
              { label: 'In progress', value: totals.open, filter: 'IN_PROGRESS' },
              { label: 'Awaiting you', value: totals.awaitingStudent, filter: 'AWAITING_STUDENT' },
              { label: 'Resolved', value: totals.resolved, filter: 'RESOLVED' },
            ].map((stat) => {
              const active = status === stat.filter;
              return (
                <button
                  key={stat.label}
                  type="button"
                  onClick={() => applyStatus(stat.filter)}
                  className={cn(
                    'flex items-center justify-between rounded-2xl px-4 py-3 text-left transition-all duration-150',
                    active
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'bg-white/[0.08] text-white ring-1 ring-inset ring-white/15 hover:bg-white/[0.14]',
                  )}
                >
                  <span
                    className={cn(
                      'text-xs font-medium',
                      active ? 'text-slate-600' : 'text-sky-100/80',
                    )}
                  >
                    {stat.label}
                  </span>
                  <span className="text-lg font-bold tabular-nums">{stat.value}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </section>

      {/* Modern Search & Filter Toolbar */}
      <Card className="animate-rise-delay-1 rounded-2xl border-slate-200/80 dark:border-slate-800">
        <CardBody className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-end">
            <div className="flex-1">
              <label
                htmlFor="search"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                Search reports
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden
                />
                <Input
                  id="search"
                  placeholder="Reference number, subject, or keyword…"
                  className="pl-9 pr-9"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
                {search ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setPage(1);
                    }}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="w-full md:w-56">
              <label
                htmlFor="status"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                Status
              </label>
              <Select
                id="status"
                value={status}
                onChange={(event) => applyStatus(event.target.value)}
              >
                <option value="">All statuses</option>
                {TICKET_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {STATUS_LABELS[value]}
                  </option>
                ))}
              </Select>
            </div>

            <div
              className="inline-flex h-[38px] shrink-0 items-center self-start rounded-lg border border-slate-200 bg-slate-50 p-0.5 md:self-end dark:border-slate-700 dark:bg-slate-800/70"
              role="group"
              aria-label="View mode"
            >
              <button
                type="button"
                onClick={() => setView('cards')}
                aria-pressed={view === 'cards'}
                aria-label="Card view"
                className={cn(
                  'inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors',
                  view === 'cards'
                    ? 'bg-white text-brand-600 shadow-sm dark:bg-slate-900 dark:text-brand-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
                )}
              >
                <LayoutGrid className="h-4 w-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => setView('table')}
                aria-pressed={view === 'table'}
                aria-label="Table view"
                className={cn(
                  'inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors',
                  view === 'table'
                    ? 'bg-white text-brand-600 shadow-sm dark:bg-slate-900 dark:text-brand-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
                )}
              >
                <List className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick status filters">
              {QUICK_STATUS_FILTERS.map((option) => {
                const active = status === option.value;
                return (
                  <button
                    key={option.label}
                    type="button"
                    onClick={() => applyStatus(option.value)}
                    className={cn(
                      'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                      active
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700',
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs font-semibold text-brand-700 hover:underline dark:text-brand-300"
              >
                Reset filters
              </button>
            ) : null}
          </div>
        </CardBody>
      </Card>

      {/* Results */}
      {tickets.isLoading ? (
        <Card className="rounded-2xl">
          <LoadingState label="Loading your reports…" />
        </Card>
      ) : tickets.isError ? (
        <ErrorState description={errorMessage(tickets.error)} />
      ) : items.length === 0 ? (
        <Card className="rounded-2xl">
          <EmptyState
            title="No reports match your filters"
            description={
              hasActiveFilters
                ? 'Try clearing your search or choosing a different status filter.'
                : 'Submit your first report and it will appear right here.'
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {hasActiveFilters ? (
                  <Button variant="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : null}
                <Link to="/tickets/new">
                  <Button>Create new report</Button>
                </Link>
              </div>
            }
          />
        </Card>
      ) : view === 'cards' ? (
        <div className="animate-rise-delay-2 space-y-3">
          {items.map((ticket) => (
            <TicketCardRow key={ticket.id} ticket={ticket} />
          ))}
          <Card className="overflow-hidden rounded-2xl border-slate-200/80 dark:border-slate-800">
            <Pagination
              page={tickets.data?.page ?? 1}
              totalPages={tickets.data?.totalPages ?? 1}
              total={tickets.data?.total ?? 0}
              onChange={setPage}
            />
          </Card>
        </div>
      ) : (
        <Card className="animate-rise-delay-2 overflow-hidden rounded-2xl border-slate-200/80 dark:border-slate-800">
          <Table>
            <thead>
              <tr>
                <Th>Reference</Th>
                <Th>Subject</Th>
                <Th>Department</Th>
                <Th>Priority</Th>
                <Th>Status</Th>
                <Th>Updated</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((ticket) => (
                <Tr key={ticket.id}>
                  <Td className="font-mono text-xs">{ticket.referenceNumber}</Td>
                  <Td>
                    <Link
                      to={`/tickets/${ticket.id}`}
                      className="font-semibold text-brand-700 hover:underline dark:text-brand-300"
                    >
                      {ticket.subject}
                    </Link>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {ticket.category?.name}
                    </p>
                  </Td>
                  <Td className="text-sm">{ticket.department?.name ?? 'Not set'}</Td>
                  <Td>
                    <PriorityBadge priority={ticket.priority} />
                  </Td>
                  <Td>
                    <StatusBadge status={ticket.status} label={ticket.statusLabel} />
                  </Td>
                  <Td className="text-xs text-slate-500 dark:text-slate-400">
                    {relativeTime(ticket.updatedAt)}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <Pagination
            page={tickets.data?.page ?? 1}
            totalPages={tickets.data?.totalPages ?? 1}
            total={tickets.data?.total ?? 0}
            onChange={setPage}
          />
        </Card>
      )}
    </div>
  );
}

function FormStepHeader({
  step,
  title,
  description,
  done,
}: {
  step: number;
  title: string;
  description: string;
  done: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        className={cn(
          'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors',
          done
            ? 'bg-emerald-500 text-white'
            : 'bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200 dark:bg-brand-950/60 dark:text-brand-300 dark:ring-brand-800',
        )}
      >
        {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : step}
      </span>
      <div>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">{description}</p>
      </div>
    </div>
  );
}

export function NewTicketPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const departments = useDepartments();
  const categories = useCategories();
  const periods = useAcademicPeriods();
  const createTicket = useCreateTicket();
  const currentPeriod = periods.data?.current ?? null;
  const [submittedReference, setSubmittedReference] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [topicApplied, setTopicApplied] = useState(false);

  const form = useForm<CreateTicketInput>({
    resolver: zodResolver(createTicketSchema),
    defaultValues: {
      categoryId: '',
      departmentId: '',
      assignedToId: undefined,
      subject: '',
      description: '',
      courseCode: '',
      courseTitle: '',
      semester: '',
      assessmentReference: '',
      transactionReference: '',
      studentEmail: '',
      preferredContactMethod: 'EMAIL',
    },
  });

  const categoryId = form.watch('categoryId');
  const departmentId = form.watch('departmentId');
  const assignedToId = form.watch('assignedToId');
  const subject = form.watch('subject');
  const description = form.watch('description');
  const studentEmail = form.watch('studentEmail');

  const officers = useDepartmentOfficers(departmentId || undefined);
  const selectedCategory = categories.data?.items.find((category) => category.id === categoryId);
  const selectedDepartment = departments.data?.items.find(
    (department) => department.id === departmentId,
  );
  const selectedOfficer = officers.data?.items.find((officer) => officer.id === assignedToId);

  // If the student arrived from a dashboard quick topic chip, gently pre-select a matching category.
  useEffect(() => {
    const topic = searchParams.get('topic')?.trim().toLowerCase();
    if (!topic || topicApplied || !categories.data?.items.length) return;
    const match = categories.data.items.find(
      (category) =>
        category.name.toLowerCase().includes(topic) ||
        (category.description?.toLowerCase().includes(topic) ?? false) ||
        (category.departmentName?.toLowerCase().includes(topic) ?? false),
    );
    if (match) {
      form.setValue('categoryId', match.id, { shouldValidate: false });
      if (match.departmentId) {
        form.setValue('departmentId', match.departmentId, { shouldValidate: false });
      }
    }
    setTopicApplied(true);
  }, [categories.data?.items, form, searchParams, topicApplied]);

  const routingComplete = Boolean(categoryId && departmentId);
  const detailsComplete =
    Boolean(studentEmail?.trim()) &&
    (subject?.trim().length ?? 0) >= 6 &&
    (description?.trim().length ?? 0) >= 20;

  const progressSteps = useMemo(() => {
    let score = 0;
    if (categoryId) score += 20;
    if (departmentId) score += 20;
    if (studentEmail?.trim()) score += 20;
    if ((subject?.trim().length ?? 0) >= 6) score += 20;
    if ((description?.trim().length ?? 0) >= 20) score += 20;
    return score;
  }, [categoryId, departmentId, description, studentEmail, subject]);

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      const result = await createTicket.mutateAsync({
        ...values,
        assignedToId: values.assignedToId || null,
        useTriageQueue: !values.assignedToId,
      });
      setSubmittedReference(result.referenceNumber);
      toast.push({
        tone: 'success',
        title: 'Report submitted',
        description: `Reference ${result.referenceNumber}`,
      });
    } catch (caught) {
      setServerError(errorMessage(caught));
    }
  });

  const copyReference = async () => {
    if (!submittedReference) return;
    try {
      await navigator.clipboard.writeText(submittedReference);
      toast.push({ tone: 'success', title: 'Reference copied to clipboard' });
    } catch {
      toast.push({ tone: 'error', title: 'Could not copy the reference number' });
    }
  };

  if (submittedReference) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 py-4">
        <section className="student-hero-surface animate-rise relative overflow-hidden rounded-3xl border border-white/10 p-8 text-center text-white shadow-[0_28px_70px_-34px_rgba(11,20,42,0.75)] sm:p-12">
          <HeroBackdrop />
          <div className="relative flex flex-col items-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-400/20 text-emerald-300 ring-1 ring-inset ring-emerald-300/35">
              <CheckCircle2 className="h-9 w-9" aria-hidden />
            </span>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-300">
              Report received
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5">
              <p className="font-mono text-3xl font-bold tracking-tight text-white sm:text-4xl">
                {submittedReference}
              </p>
              <button
                type="button"
                onClick={() => void copyReference()}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-sky-100 ring-1 ring-inset ring-white/20 transition-colors hover:bg-white/20"
                aria-label="Copy reference number"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-200/85">
              Keep this reference for your records. The relevant department has been notified and
              you will receive email updates as the report progresses.
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Link
                to="/tickets"
                className="inline-flex items-center justify-center rounded-xl bg-white/10 px-5 py-2.5 text-sm font-medium text-white ring-1 ring-inset ring-white/20 transition-colors hover:bg-white/20"
              >
                Back to my reports
              </Link>
              <button
                type="button"
                onClick={() => {
                  setSubmittedReference(null);
                  form.reset();
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-sky-50"
              >
                Submit another report
              </button>
            </div>
          </div>
        </section>

        <Card className="rounded-2xl border-slate-200/80 dark:border-slate-800">
          <CardBody className="grid gap-4 p-6 sm:grid-cols-3">
            {[
              {
                step: '1',
                title: 'Logged & routed',
                text: 'Your case is now in the right office queue with a live service clock.',
              },
              {
                step: '2',
                title: 'Officer review',
                text: 'Expect an acknowledgement and updates directly in your case thread.',
              },
              {
                step: '3',
                title: 'Resolved & tracked',
                text: 'Review the outcome, leave feedback, or reopen if the issue returns.',
              },
            ].map((item) => (
              <div key={item.step} className="space-y-1.5">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
                  {item.step}
                </span>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{item.title}</p>
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {item.text}
                </p>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
    );
  }

  if (departments.isLoading || categories.isLoading) {
    return <LoadingState label="Preparing the report form…" />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-4">
      {/* Modern Hero Header */}
      <section className="student-hero-surface animate-rise relative overflow-hidden rounded-3xl border border-white/10 px-6 py-7 text-white shadow-[0_24px_60px_-32px_rgba(11,20,42,0.7)] sm:px-8 sm:py-8">
        <HeroBackdrop />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-sky-100 ring-1 ring-inset ring-white/15">
                <Send className="h-3.5 w-3.5 text-sky-300" aria-hidden />
                New report
              </span>
              {currentPeriod ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-teal-100 ring-1 ring-inset ring-white/15">
                  <CalendarRange className="h-3.5 w-3.5 text-teal-300" aria-hidden />
                  Filing under {currentPeriod.label}
                </span>
              ) : null}
            </div>
            <h1 className="mt-4 text-3xl font-semibold tracking-[-0.03em] text-white sm:text-4xl">
              Report an issue
            </h1>
            <p className="mt-2 max-w-xl text-sm text-slate-200/85">
              Tell us what happened and we will route your report straight to the right department
              with a clear reference number and service target.
            </p>
          </div>

          <div className="student-glass-tile rounded-2xl px-4 py-3 sm:min-w-[14rem]">
            <div className="flex items-center justify-between text-xs font-medium text-sky-100/90">
              <span>Form readiness</span>
              <span className="tabular-nums font-bold text-white">{progressSteps}%</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-300 to-emerald-300 transition-all duration-300"
                style={{ width: `${progressSteps}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-slate-200/75">
              {progressSteps === 100
                ? 'Ready to submit your report.'
                : 'Complete the required fields below.'}
            </p>
          </div>
        </div>
      </section>

      {serverError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{serverError}</span>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <Card className="animate-rise-delay-1 rounded-2xl border-slate-200/80 dark:border-slate-800">
          <CardBody className="p-6 sm:p-7">
            <form className="space-y-8" onSubmit={onSubmit} noValidate>
              {/* Section 1: Routing */}
              <div className="space-y-5">
                <FormStepHeader
                  step={1}
                  title="Where should this go?"
                  description="Pick the category and department so your issue reaches the right office immediately."
                  done={routingComplete}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    label="Issue category"
                    htmlFor="categoryId"
                    required
                    error={form.formState.errors.categoryId?.message}
                    hint="Choose the option that best describes your problem."
                  >
                    <Controller
                      name="categoryId"
                      control={form.control}
                      render={({ field }) => (
                        <Select
                          id="categoryId"
                          ref={field.ref}
                          value={field.value}
                          onBlur={field.onBlur}
                          onChange={(event) => {
                            field.onChange(event.target.value);
                            const category = categories.data?.items.find(
                              (item) => item.id === event.target.value,
                            );
                            if (category?.departmentId) {
                              form.setValue('departmentId', category.departmentId, {
                                shouldValidate: true,
                              });
                            }
                          }}
                        >
                          <option value="">Select a category</option>
                          {(categories.data?.items ?? []).map((category) => (
                            <option key={category.id} value={category.id}>
                              {category.name}
                            </option>
                          ))}
                        </Select>
                      )}
                    />
                  </FormField>

                  <FormField
                    label="Department"
                    htmlFor="departmentId"
                    required
                    error={form.formState.errors.departmentId?.message}
                    hint={
                      selectedCategory?.departmentName
                        ? `Suggested: ${selectedCategory.departmentName}. Change it only if you know a different office handles this.`
                        : 'The department that should receive your report.'
                    }
                  >
                    <Controller
                      name="departmentId"
                      control={form.control}
                      render={({ field }) => (
                        <Select
                          id="departmentId"
                          ref={field.ref}
                          value={field.value}
                          onBlur={field.onBlur}
                          onChange={field.onChange}
                        >
                          <option value="">Select a department</option>
                          {(departments.data?.items ?? []).map((department) => (
                            <option key={department.id} value={department.id}>
                              {department.name}
                            </option>
                          ))}
                        </Select>
                      )}
                    />
                  </FormField>
                </div>

                {departmentId ? (
                  <FormField
                    label="Responsible officer (optional)"
                    htmlFor="assignedToId"
                    hint="If you do not know who handles this, leave it blank and the department will assign it."
                  >
                    <Controller
                      name="assignedToId"
                      control={form.control}
                      render={({ field }) => (
                        <Select
                          id="assignedToId"
                          ref={field.ref}
                          value={field.value ?? ''}
                          onBlur={field.onBlur}
                          onChange={(event) =>
                            field.onChange(event.target.value === '' ? undefined : event.target.value)
                          }
                        >
                          <option value="">Send to the department queue</option>
                          {(officers.data?.items ?? []).map((officer) => (
                            <option key={officer.id} value={officer.id}>
                              {officer.fullName}
                            </option>
                          ))}
                        </Select>
                      )}
                    />
                  </FormField>
                ) : null}
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800" />

              {/* Section 2: Core Issue */}
              <div className="space-y-5">
                <FormStepHeader
                  step={2}
                  title="Tell us what happened"
                  description="Give a clear summary and enough context for the officer to act on your first message."
                  done={detailsComplete}
                />

                <FormField
                  label="Student email (mandatory)"
                  htmlFor="studentEmail"
                  required
                  error={form.formState.errors.studentEmail?.message}
                  hint="Enter your student email address. This will be attached to your report."
                >
                  <Input
                    id="studentEmail"
                    type="email"
                    autoComplete="email"
                    placeholder="you@live.gctu.edu.gh"
                    {...form.register('studentEmail')}
                  />
                </FormField>

                <FormField
                  label="Subject"
                  htmlFor="subject"
                  required
                  error={form.formState.errors.subject?.message}
                >
                  <Input
                    id="subject"
                    placeholder="Short summary of the issue"
                    {...form.register('subject')}
                  />
                </FormField>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="description"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                    >
                      Detailed description
                      <span className="ml-0.5 text-rose-600">*</span>
                    </label>
                    <span
                      className={cn(
                        'text-xs tabular-nums',
                        (description?.trim().length ?? 0) >= 20
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400',
                      )}
                    >
                      {description?.length ?? 0} / 8000
                    </span>
                  </div>
                  <Textarea
                    id="description"
                    rows={7}
                    placeholder="What happened, when it started, which course or payment is affected, and what you have already tried…"
                    {...form.register('description')}
                  />
                  {form.formState.errors.description?.message ? (
                    <p className="text-xs font-medium text-rose-600" role="alert">
                      {form.formState.errors.description.message}
                    </p>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Include dates, course codes and what you have already tried. Do not include
                      passwords or PINs.
                    </p>
                  )}
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800" />

              {/* Section 3: Academic / Optional Details */}
              <div className="space-y-5">
                <FormStepHeader
                  step={3}
                  title="Additional details (optional)"
                  description="Course codes and references help officers verify records without back-and-forth."
                  done={false}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Course code" htmlFor="courseCode" hint="Optional">
                    <Input id="courseCode" placeholder="e.g. CS201" {...form.register('courseCode')} />
                  </FormField>
                  <FormField label="Course title" htmlFor="courseTitle" hint="Optional">
                    <Input
                      id="courseTitle"
                      placeholder="e.g. Data Structures"
                      {...form.register('courseTitle')}
                    />
                  </FormField>
                  <FormField label="Semester or academic year" htmlFor="semester" hint="Optional">
                    <Input
                      id="semester"
                      placeholder={currentPeriod?.label ?? 'e.g. 2025/2026 Semester 1'}
                      {...form.register('semester')}
                    />
                  </FormField>
                  <FormField
                    label="Examination reference"
                    htmlFor="assessmentReference"
                    hint="Optional"
                  >
                    <Input id="assessmentReference" {...form.register('assessmentReference')} />
                  </FormField>
                  <FormField
                    label="Payment transaction reference"
                    htmlFor="transactionReference"
                    hint="Optional. Use the receipt reference, never your PIN or full card details."
                  >
                    <Input id="transactionReference" {...form.register('transactionReference')} />
                  </FormField>
                  <FormField label="Preferred contact method" htmlFor="preferredContactMethod">
                    <Select id="preferredContactMethod" {...form.register('preferredContactMethod')}>
                      <option value="EMAIL">Email</option>
                      <option value="PHONE">Phone</option>
                      <option value="IN_PERSON">In person</option>
                    </Select>
                  </FormField>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-5 dark:border-slate-800">
                <Button type="button" variant="secondary" onClick={() => navigate('/tickets')}>
                  Cancel
                </Button>
                <Button type="submit" size="lg" loading={createTicket.isPending}>
                  Submit report
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>

        {/* Sticky Sidebar Guidance */}
        <aside className="animate-rise-delay-2 space-y-4 lg:sticky lg:top-20">
          <Card className="rounded-2xl border-slate-200/80 dark:border-slate-800">
            <CardHeader
              title="Live routing preview"
              description="Where this report will be sent."
            />
            <CardBody className="space-y-3 text-sm">
              <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/50">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Category
                </p>
                <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {selectedCategory?.name ?? 'Not selected yet'}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/50">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Receiving office
                </p>
                <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {selectedDepartment?.name ?? 'Not selected yet'}
                </p>
                {selectedOfficer ? (
                  <p className="mt-1 text-xs text-brand-700 dark:text-brand-300">
                    Directed to {selectedOfficer.fullName}
                  </p>
                ) : selectedDepartment ? (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Department triage queue
                  </p>
                ) : null}
              </div>

              {selectedDepartment?.serviceTarget ? (
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-brand-50/70 p-3 dark:bg-brand-950/40">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-700 dark:text-brand-300">
                      First reply
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                      {formatMinutesAsDuration(selectedDepartment.serviceTarget.firstResponseMinutes)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/40">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      Target fix
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                      {formatMinutesAsDuration(selectedDepartment.serviceTarget.resolutionMinutes)}
                    </p>
                  </div>
                </div>
              ) : null}
            </CardBody>
          </Card>

          <Card className="rounded-2xl border-slate-200/80 dark:border-slate-800">
            <CardBody className="space-y-3 p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Sparkles className="h-4 w-4 text-brand-600 dark:text-brand-400" aria-hidden />
                Tips for faster resolution
              </div>
              <ul className="space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden />
                  Include exact dates, course codes, or receipt numbers.
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden />
                  Attach screenshots or receipts right after submitting.
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden />
                  Never share passwords, PINs, or full payment card numbers.
                </li>
              </ul>
            </CardBody>
          </Card>

          <div className="flex items-start gap-3 rounded-2xl border border-brand-200/70 bg-brand-50/60 p-4 dark:border-brand-900/60 dark:bg-brand-950/30">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white">
              <Lock className="h-4 w-4" aria-hidden />
            </span>
            <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white">
                <ShieldCheck className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" aria-hidden />
                Privacy guaranteed.
              </span>{' '}
              Reports are visible only to authorised staff handling your case. Internal staff notes
              are never shown to students.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
