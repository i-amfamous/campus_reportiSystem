import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  STATUS_LABELS,
  STATUS_TRANSITIONS,
  TICKET_STATUSES,
  type TicketStatus,
} from '@campus-resolve/shared';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  Download,
  FileText,
  Lock,
  MessageSquare,
  Paperclip,
  RotateCcw,
  Send,
  Star,
  Tag,
  Upload,
  UserCheck,
} from 'lucide-react';
import {
  Badge,
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  FormField,
  LoadingState,
  PriorityBadge,
  Select,
  StatusBadge,
  Textarea,
  cn,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { formatBytes, formatDateTime, relativeTime } from '../../lib/format';
import type { TicketDetail } from '../../types';
import { errorMessage, useDepartmentOfficers, useTicket, useTicketMutations } from './api';

const INACTIVE_STATUSES: TicketStatus[] = ['RESOLVED', 'CLOSED', 'WITHDRAWN'];

const PROGRESS_STAGES = [
  { key: 'submitted', label: 'Submitted' },
  { key: 'assigned', label: 'Assigned' },
  { key: 'progress', label: 'In review' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'closed', label: 'Closed' },
] as const;

function stageIndexForStatus(status: TicketStatus): number {
  switch (status) {
    case 'SUBMITTED':
    case 'AWAITING_ASSIGNMENT':
      return 0;
    case 'ASSIGNED':
    case 'ACKNOWLEDGED':
      return 1;
    case 'IN_PROGRESS':
    case 'AWAITING_STUDENT':
    case 'AWAITING_EXTERNAL':
    case 'ESCALATED':
    case 'REOPENED':
      return 2;
    case 'RESOLVED':
      return 3;
    case 'CLOSED':
      return 4;
    case 'WITHDRAWN':
    default:
      return -1;
  }
}

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function CaseStepper({ status }: { status: TicketStatus }) {
  if (status === 'WITHDRAWN') {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-xs font-medium text-slate-200 ring-1 ring-inset ring-white/15">
        <RotateCcw className="h-3.5 w-3.5 text-slate-300" aria-hidden />
        This report was withdrawn before processing completed.
      </div>
    );
  }

  const activeIndex = stageIndexForStatus(status);

  return (
    <ol className="grid grid-cols-5 gap-2" aria-label="Report progress">
      {PROGRESS_STAGES.map((stage, index) => {
        const done = index < activeIndex;
        const current = index === activeIndex;
        return (
          <li key={stage.key} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'h-1.5 w-full rounded-full transition-colors duration-300',
                  done
                    ? 'bg-emerald-400'
                    : current
                      ? 'bg-gradient-to-r from-sky-300 to-cyan-200'
                      : 'bg-white/15',
                )}
              />
            </div>
            <div className="flex items-center gap-1">
              {done ? (
                <Check className="h-3 w-3 shrink-0 text-emerald-300" aria-hidden />
              ) : current ? (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-300" aria-hidden />
              ) : null}
              <span
                className={cn(
                  'truncate text-[11px] font-medium',
                  done
                    ? 'text-emerald-200'
                    : current
                      ? 'text-white'
                      : 'text-slate-300/60',
                )}
              >
                {stage.label}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function TicketDetailPage() {
  const { id } = useParams<{ id: string }>();
  const auth = useAuth();
  const toast = useToast();
  const ticketQuery = useTicket(id);
  const mutations = useTicketMutations(id);
  const officers = useDepartmentOfficers(ticketQuery.data?.ticket.department.id);
  const [reply, setReply] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (ticketQuery.isLoading) return <LoadingState label="Loading report…" />;
  if (ticketQuery.isError) {
    return (
      <ErrorState
        title="Report not available"
        description={errorMessage(ticketQuery.error)}
        action={
          <Link to={auth.isStaff ? '/staff' : '/tickets'}>
            <Button variant="secondary">Back</Button>
          </Link>
        }
      />
    );
  }

  const ticket = ticketQuery.data!.ticket;
  const isOwner = auth.user?.id === ticket.student.id;
  const isStaffViewer = auth.isStaff && !isOwner;

  const run = async (action: () => Promise<unknown>, title: string) => {
    setError(null);
    try {
      await action();
      toast.push({ tone: 'success', title });
      return true;
    } catch (caught) {
      const message = errorMessage(caught);
      setError(message);
      toast.push({ tone: 'error', title: 'Action failed', description: message });
      return false;
    }
  };

  const sendReply = async () => {
    if (!reply.trim()) return;
    const ok = await run(() => mutations.postMessage.mutateAsync(reply), 'Reply sent');
    if (ok) setReply('');
  };

  const sendNote = async () => {
    if (!note.trim()) return;
    const ok = await run(() => mutations.postNote.mutateAsync(note), 'Internal note recorded');
    if (ok) setNote('');
  };

  const copyReference = async () => {
    try {
      await navigator.clipboard.writeText(ticket.referenceNumber);
      toast.push({ tone: 'success', title: 'Reference copied' });
    } catch {
      toast.push({ tone: 'error', title: 'Could not copy the reference number' });
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-4">
      {/* Modern Case Hero Banner */}
      <section className="student-hero-surface animate-rise relative overflow-hidden rounded-3xl border border-white/10 px-6 py-6 text-white shadow-[0_24px_60px_-32px_rgba(11,20,42,0.72)] sm:px-8 sm:py-8">
        <div aria-hidden className="student-hero-grid pointer-events-none absolute inset-0" />
        <div aria-hidden className="student-hero-shine pointer-events-none absolute inset-0" />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-sky-400/20 blur-3xl"
        />

        <div className="relative space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-sky-100/80">
              <Link
                to={isStaffViewer ? '/staff' : '/tickets'}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 font-medium text-white ring-1 ring-inset ring-white/15 transition-colors hover:bg-white/20"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                {isStaffViewer ? 'Work queue' : 'My reports'}
              </Link>
              <span className="text-white/40">/</span>
              <span className="font-mono text-sky-100">{ticket.referenceNumber}</span>
            </nav>

            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={ticket.status} label={ticket.statusLabel} />
              <PriorityBadge priority={ticket.priority} />
              {ticket.firstResponseOverdue || ticket.resolutionOverdue ? (
                <Badge tone="danger">Overdue</Badge>
              ) : null}
              {ticket.escalationLevel > 0 ? (
                <Badge tone="warning">Escalation level {ticket.escalationLevel}</Badge>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyReference()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950/35 px-2.5 py-1 font-mono text-xs font-semibold text-sky-100 ring-1 ring-inset ring-white/15 transition-colors hover:bg-slate-950/55"
                  aria-label="Copy reference number"
                >
                  {ticket.referenceNumber}
                  <Copy className="h-3 w-3 text-sky-300" aria-hidden />
                </button>
                <span className="text-xs text-slate-200/80">
                  Updated {relativeTime(ticket.updatedAt)}
                </span>
              </div>

              <h1 className="mt-3 text-2xl font-semibold leading-tight tracking-[-0.025em] text-white sm:text-3xl">
                {ticket.subject}
              </h1>

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-200/90">
                <span className="inline-flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5 text-sky-300" aria-hidden />
                  {ticket.category.name}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-teal-300" aria-hidden />
                  {ticket.department.name}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden />
                  {ticket.assignedTo
                    ? `Handled by ${ticket.assignedTo.fullName}`
                    : 'Awaiting an officer'}
                </span>
              </div>
            </div>
          </div>

          <div className="border-t border-white/10 pt-4">
            <CaseStepper status={ticket.status} />
          </div>
        </div>
      </section>

      {ticket.status === 'AWAITING_STUDENT' ? (
        <Callout tone="warning" title="The department is waiting for your response">
          Open the conversation below and reply with the information they requested.
        </Callout>
      ) : null}

      {ticket.resolutionSummary ? (
        <Callout tone="success" title="Resolution summary">
          {ticket.resolutionSummary}
        </Callout>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          {error}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="animate-rise-delay-1 overflow-hidden rounded-2xl border-slate-200/80 dark:border-slate-800">
            <CardHeader
              title="Reported issue"
              description={`Submitted ${formatDateTime(ticket.createdAt)}`}
            />
            <CardBody className="space-y-5 p-6">
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  {ticket.description}
                </p>
              </div>
              <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
                <Detail label="Submitted by" value={ticket.student.fullName} />
                <Detail label="Student ID" value={ticket.student.studentId ?? 'Not recorded'} />
                <Detail label="Submitted" value={formatDateTime(ticket.createdAt)} />
                <Detail label="Last updated" value={relativeTime(ticket.updatedAt)} />
                {ticket.courseCode ? (
                  <Detail label="Course code" value={ticket.courseCode} />
                ) : null}
                {ticket.courseTitle ? (
                  <Detail label="Course title" value={ticket.courseTitle} />
                ) : null}
                {ticket.semester ? <Detail label="Semester" value={ticket.semester} /> : null}
                {ticket.academicPeriod ? (
                  <Detail label="Academic period" value={ticket.academicPeriod.label} />
                ) : null}
                {ticket.assessmentReference ? (
                  <Detail label="Examination reference" value={ticket.assessmentReference} />
                ) : null}
                {ticket.transactionReference ? (
                  <Detail label="Transaction reference" value={ticket.transactionReference} />
                ) : null}
                {ticket.preferredContactMethod ? (
                  <Detail label="Preferred contact" value={ticket.preferredContactMethod} />
                ) : null}
                {isStaffViewer ? (
                  <Detail label="Student email" value={ticket.student.email} />
                ) : null}
              </dl>
            </CardBody>
          </Card>

          <Card className="animate-rise-delay-2 overflow-hidden rounded-2xl border-slate-200/80 dark:border-slate-800">
            <CardHeader
              title="Conversation"
              description={
                isStaffViewer
                  ? 'Public replies are visible to the student. Internal notes are not.'
                  : 'Messages between you and the department.'
              }
              action={
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <MessageSquare className="h-3 w-3" aria-hidden />
                  {ticket.messages.length}
                </span>
              }
            />
            <CardBody className="space-y-4 p-6">
              {ticket.messages.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center dark:border-slate-700">
                  <MessageSquare className="mx-auto h-5 w-5 text-slate-400" aria-hidden />
                  <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                    No messages yet
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Add a follow-up detail below if you want to share anything else.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {ticket.messages.map((message) => (
                    <MessageBubble
                      key={message.id}
                      body={message.body}
                      author={message.sender.fullName}
                      at={message.createdAt}
                      own={message.sender.id === auth.user?.id}
                      internal={message.visibility === 'INTERNAL'}
                    />
                  ))}
                </div>
              )}

              {!INACTIVE_STATUSES.includes(ticket.status) ? (
                <div className="space-y-3 border-t border-slate-100 pt-5 dark:border-slate-800">
                  <Textarea
                    value={reply}
                    onChange={(event) => setReply(event.target.value)}
                    placeholder={
                      isStaffViewer ? 'Reply to the student…' : 'Write a reply to the department…'
                    }
                    rows={3}
                    aria-label="Reply"
                  />
                  <div className="flex justify-end">
                    <Button
                      onClick={() => void sendReply()}
                      loading={mutations.postMessage.isPending}
                      disabled={!reply.trim()}
                      icon={<Send className="h-4 w-4" aria-hidden />}
                    >
                      Send reply
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  This report is {STATUS_LABELS[ticket.status].toLowerCase()} and no longer accepts
                  new messages.
                </p>
              )}
            </CardBody>
          </Card>

          <AttachmentsCard ticket={ticket} canUpload={!INACTIVE_STATUSES.includes(ticket.status)} />
        </div>

        <div className="space-y-6">
          {isStaffViewer ? (
            <StaffPanel
              ticket={ticket}
              officers={(officers.data?.items ?? []).map((officer) => ({
                id: officer.id,
                fullName: officer.fullName,
              }))}
              note={note}
              onNoteChange={setNote}
              onSubmitNote={() => void sendNote()}
              notePending={mutations.postNote.isPending}
              onAcknowledge={() =>
                void run(() => mutations.acknowledge.mutateAsync(), 'Report acknowledged')
              }
              acknowledgePending={mutations.acknowledge.isPending}
              onStatus={(status) =>
                void run(() => mutations.changeStatus.mutateAsync({ status }), 'Status updated')
              }
              onAssign={(assignedToId) =>
                void run(() => mutations.assign.mutateAsync({ assignedToId }), 'Assignment updated')
              }
              onResolve={(resolutionSummary) =>
                void run(() => mutations.resolve.mutateAsync(resolutionSummary), 'Report resolved')
              }
            />
          ) : null}

          {isOwner ? <StudentPanel ticket={ticket} run={run} /> : null}

          <Card className="rounded-2xl border-slate-200/80 dark:border-slate-800">
            <CardHeader title="Status history" />
            <CardBody className="p-5">
              <ol className="space-y-4">
                {ticket.history.map((entry, idx) => (
                  <li
                    key={entry.id}
                    className={cn(
                      'relative pl-5',
                      idx < ticket.history.length - 1 &&
                        'before:absolute before:bottom-[-16px] before:left-[5px] before:top-3 before:w-px before:bg-slate-200 dark:before:bg-slate-700',
                    )}
                  >
                    <span className="absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full bg-brand-500 ring-4 ring-brand-50 dark:ring-brand-950/60" />
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      {historyLabel(entry.actionType)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {entry.actor?.fullName ?? 'System'} · {formatDateTime(entry.createdAt)}
                    </p>
                    {entry.reason ? (
                      <p className="mt-1 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                        {entry.reason}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>

          <Card className="rounded-2xl border-slate-200/80 dark:border-slate-800">
            <CardHeader
              title="Service targets"
              action={<Clock3 className="h-4 w-4 text-slate-400" aria-hidden />}
            />
            <CardBody className="space-y-3 p-5 text-sm">
              <Detail
                label="First response due"
                value={formatDateTime(ticket.firstResponseDueAt)}
              />
              <Detail label="Resolution due" value={formatDateTime(ticket.resolutionDueAt)} />
              <Detail
                label="First response"
                value={
                  ticket.firstResponseOverdue
                    ? 'Overdue'
                    : ticket.firstResponseAt
                      ? formatDateTime(ticket.firstResponseAt)
                      : 'Not yet answered'
                }
              />
              <Detail
                label="Resolution"
                value={
                  ticket.resolutionOverdue
                    ? 'Overdue'
                    : ticket.resolvedAt
                      ? formatDateTime(ticket.resolvedAt)
                      : 'Open'
                }
              />
              <Detail label="Reminders sent" value={String(ticket.remindersSentInCycle)} />
              <Detail
                label="Reopened"
                value={ticket.reopenedCount > 0 ? `${ticket.reopenedCount} time(s)` : 'No'}
              />
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

function StaffPanel({
  ticket,
  officers,
  note,
  onNoteChange,
  onSubmitNote,
  notePending,
  onAcknowledge,
  acknowledgePending,
  onStatus,
  onAssign,
  onResolve,
}: {
  ticket: TicketDetail;
  officers: Array<{ id: string; fullName: string }>;
  note: string;
  onNoteChange: (value: string) => void;
  onSubmitNote: () => void;
  notePending: boolean;
  onAcknowledge: () => void;
  acknowledgePending: boolean;
  onStatus: (status: TicketStatus) => void;
  onAssign: (assignedToId: string | null) => void;
  onResolve: (summary: string) => void;
}) {
  const [resolution, setResolution] = useState('');
  const allowedNext = STATUS_TRANSITIONS[ticket.status] ?? [];
  const closed = INACTIVE_STATUSES.includes(ticket.status);

  return (
    <Card className="rounded-2xl border-slate-200/80 dark:border-slate-800">
      <CardHeader title="Staff actions" description="Actions are recorded in the audit trail." />
      <CardBody className="space-y-4">
        <Button
          variant="secondary"
          className="w-full"
          onClick={onAcknowledge}
          loading={acknowledgePending}
          disabled={closed || ['ACKNOWLEDGED', 'RESOLVED', 'CLOSED'].includes(ticket.status)}
        >
          Acknowledge receipt
        </Button>

        <FormField label="Assign officer" htmlFor="assignee">
          <Select
            id="assignee"
            value={ticket.assignedTo?.id ?? ''}
            onChange={(event) => onAssign(event.target.value || null)}
            disabled={closed}
          >
            <option value="">Unassigned: return to the department queue</option>
            {officers.map((officer) => (
              <option key={officer.id} value={officer.id}>
                {officer.fullName}
              </option>
            ))}
          </Select>
        </FormField>

        {allowedNext.length > 0 ? (
          <FormField label="Change status" htmlFor="status">
            <Select
              id="status"
              value=""
              onChange={(event) => {
                if (event.target.value) onStatus(event.target.value as TicketStatus);
              }}
              disabled={closed}
            >
              <option value="">Select a status…</option>
              {allowedNext.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </Select>
          </FormField>
        ) : null}

        {!closed ? (
          <>
            <div className="space-y-1.5">
              <label
                htmlFor="resolution"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Resolution summary
              </label>
              <Textarea
                id="resolution"
                rows={3}
                value={resolution}
                onChange={(event) => setResolution(event.target.value)}
                placeholder="What was done and what the student should expect."
              />
            </div>
            <Button
              variant="success"
              className="w-full"
              disabled={resolution.trim().length < 10}
              onClick={() => onResolve(resolution)}
            >
              Mark as resolved
            </Button>
          </>
        ) : null}

        {!closed ? (
          <div className="space-y-1.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <label
              htmlFor="note"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Internal note
            </label>
            <Textarea
              id="note"
              rows={3}
              value={note}
              onChange={(event) => onNoteChange(event.target.value)}
              placeholder="Visible to staff only."
            />
            <Button
              variant="subtle"
              className="w-full"
              disabled={!note.trim()}
              loading={notePending}
              onClick={onSubmitNote}
            >
              Save internal note
            </Button>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

function StudentPanel({
  ticket,
  run,
}: {
  ticket: TicketDetail;
  run: (action: () => Promise<unknown>, title: string) => Promise<boolean>;
}) {
  const [reason, setReason] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const mutations = useTicketMutations(ticket.id);

  const hasActions =
    ticket.status === 'RESOLVED' ||
    ['ASSIGNED', 'ACKNOWLEDGED', 'IN_PROGRESS', 'AWAITING_EXTERNAL'].includes(ticket.status) ||
    ['SUBMITTED', 'AWAITING_ASSIGNMENT'].includes(ticket.status);

  if (!hasActions) {
    return (
      <Card className="rounded-2xl border-slate-200/80 dark:border-slate-800">
        <CardHeader title="Available actions" />
        <CardBody className="flex items-start gap-3 p-5 text-sm text-slate-600 dark:text-slate-400">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" aria-hidden />
          <p>
            No actions are needed on your side right now. We will notify you as soon as there is an
            update.
          </p>
        </CardBody>
      </Card>
    );
  }

  return (
    <Card className="rounded-2xl border-slate-200/80 dark:border-slate-800">
      <CardHeader title="Available actions" />
      <CardBody className="space-y-4 p-5">
        {ticket.status === 'RESOLVED' ? (
          <>
            <div className="space-y-2">
              <label
                htmlFor="reopen-reason"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Why is the issue still unresolved?
              </label>
              <Textarea
                id="reopen-reason"
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Explain what still needs attention…"
              />
            </div>
            <Button
              variant="warning"
              className="w-full"
              disabled={reason.trim().length < 5}
              icon={<RotateCcw className="h-4 w-4" aria-hidden />}
              onClick={() =>
                void run(() => mutations.reopen.mutateAsync(reason), 'Report reopened')
              }
            >
              Reopen this report
            </Button>

            <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Rate the support you received
              </p>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((value) => {
                  const active = value <= rating;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setRating(value)}
                      aria-pressed={rating === value}
                      aria-label={`Rate ${value} out of 5`}
                      className={cn(
                        'inline-flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-150',
                        active
                          ? 'bg-amber-50 text-amber-500 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/50 dark:text-amber-400 dark:ring-amber-800'
                          : 'bg-slate-100 text-slate-400 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-500',
                      )}
                    >
                      <Star className={cn('h-5 w-5', active && 'fill-current')} aria-hidden />
                    </button>
                  );
                })}
              </div>
              <Textarea
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                placeholder="Optional comment about your experience"
                rows={2}
                aria-label="Feedback comment"
              />
              <Button
                variant="secondary"
                className="w-full"
                disabled={ticket.feedback !== null}
                onClick={() =>
                  void run(
                    () => mutations.feedback.mutateAsync({ rating, comment }),
                    'Thank you for your feedback',
                  )
                }
              >
                {ticket.feedback ? 'Feedback recorded' : 'Submit feedback'}
              </Button>
            </div>
          </>
        ) : null}

        {['ASSIGNED', 'ACKNOWLEDGED', 'IN_PROGRESS', 'AWAITING_EXTERNAL'].includes(
          ticket.status,
        ) ? (
          <>
            <div className="space-y-1.5">
              <label
                htmlFor="escalate-reason"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Why should this be escalated?
              </label>
              <Textarea
                id="escalate-reason"
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Share why this needs urgent review…"
              />
            </div>
            <Button
              variant="warning"
              className="w-full"
              disabled={reason.trim().length < 5}
              onClick={() =>
                void run(() => mutations.escalate.mutateAsync(reason), 'Escalation requested')
              }
            >
              Escalate this report
            </Button>
          </>
        ) : null}

        {['SUBMITTED', 'AWAITING_ASSIGNMENT'].includes(ticket.status) ? (
          <Button
            variant="danger"
            className="w-full"
            onClick={() =>
              void run(
                () => mutations.withdraw.mutateAsync('Withdrawn by the student'),
                'Report withdrawn',
              )
            }
          >
            Withdraw this report
          </Button>
        ) : null}
      </CardBody>
    </Card>
  );
}

function AttachmentsCard({ ticket, canUpload }: { ticket: TicketDetail; canUpload: boolean }) {
  const toast = useToast();
  const mutations = useTicketMutations(ticket.id);
  const [file, setFile] = useState<File | null>(null);

  const upload = async () => {
    if (!file) return;
    try {
      await mutations.uploadAttachment.mutateAsync(file);
      setFile(null);
      toast.push({ tone: 'success', title: 'Document attached' });
    } catch (caught) {
      toast.push({ tone: 'error', title: 'Upload failed', description: errorMessage(caught) });
    }
  };

  return (
    <Card className="overflow-hidden rounded-2xl border-slate-200/80 dark:border-slate-800">
      <CardHeader
        title="Supporting documents"
        description="Screenshots, receipts and other evidence."
        action={
          ticket.attachments.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <Paperclip className="h-3 w-3" aria-hidden />
              {ticket.attachments.length}
            </span>
          ) : null
        }
      />
      <CardBody className="space-y-3 p-6">
        {ticket.attachments.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">No documents attached.</p>
        ) : (
          ticket.attachments.map((attachment) => (
            <div
              key={attachment.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/40"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-brand-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-brand-300 dark:ring-slate-700">
                  <FileText className="h-4 w-4" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                    {attachment.originalFilename}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {formatBytes(attachment.fileSize)} · {formatDateTime(attachment.createdAt)}
                  </span>
                </span>
              </div>
              <a
                href={`/api/v1/tickets/${ticket.id}/attachments/${attachment.id}/download`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-slate-200 transition-colors hover:bg-brand-50 dark:bg-slate-900 dark:text-brand-300 dark:ring-slate-700 dark:hover:bg-brand-950/60"
              >
                <Download className="h-3.5 w-3.5" aria-hidden />
                Download
              </a>
            </div>
          ))
        )}

        {canUpload ? (
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-800/30">
            <FormField label="Add a document" htmlFor="attachment">
              <input
                id="attachment"
                type="file"
                className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-brand-700 hover:file:bg-brand-100 dark:text-slate-300 dark:file:bg-brand-950/60 dark:file:text-brand-300"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </FormField>
            <Button
              variant="secondary"
              disabled={!file}
              loading={mutations.uploadAttachment.isPending}
              onClick={() => void upload()}
              icon={<Upload className="h-4 w-4" aria-hidden />}
            >
              Upload
            </Button>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

export function MessageBubble({
  body,
  author,
  at,
  own,
  internal,
}: {
  body: string;
  author: string;
  at: string;
  own: boolean;
  internal: boolean;
}) {
  return (
    <div className={cn('flex items-end gap-2.5', own ? 'flex-row-reverse' : 'flex-row')}>
      <span
        aria-hidden
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
          internal
            ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
            : own
              ? 'bg-brand-600 text-white'
              : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
        )}
      >
        {initialsOf(author)}
      </span>
      <div
        className={cn(
          'max-w-[82%] rounded-2xl px-4 py-3 text-sm shadow-sm',
          internal
            ? 'rounded-bl-md border border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
            : own
              ? 'rounded-br-md bg-gradient-to-br from-brand-600 to-brand-700 text-white'
              : 'rounded-bl-md border border-slate-200/80 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100',
        )}
      >
        {internal ? (
          <p className="mb-1 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide">
            <Lock className="h-3 w-3" aria-hidden />
            Internal note, staff only
          </p>
        ) : null}
        <p className="whitespace-pre-wrap leading-relaxed">{body}</p>
        <p
          className={cn(
            'mt-1.5 text-[11px]',
            own && !internal ? 'text-sky-100/85' : 'text-slate-500 dark:text-slate-400',
          )}
        >
          {author} · {formatDateTime(at)}
        </p>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {label}
      </dt>
      <dd className="mt-0.5 text-sm font-medium text-slate-800 dark:text-slate-200">{value}</dd>
    </div>
  );
}

export function historyLabel(actionType: string): string {
  const labels: Record<string, string> = {
    CREATED: 'Report submitted',
    STATUS_CHANGED: 'Status changed',
    ASSIGNED: 'Officer assigned',
    REASSIGNED: 'Reassigned',
    PRIORITY_CHANGED: 'Priority changed',
    ESCALATED: 'Escalated',
    RESOLVED: 'Marked as resolved',
    REOPENED: 'Reopened',
    CLOSED: 'Closed',
    WITHDRAWN: 'Withdrawn',
    MESSAGE_ADDED: 'Message sent',
    NOTE_ADDED: 'Internal note added',
    ATTACHMENT_ADDED: 'Document attached',
    FEEDBACK_ADDED: 'Feedback recorded',
    INFORMATION_REQUESTED: 'More information requested',
    REMINDER_SENT: 'Reminder activity',
    SLA_BREACHED: 'Service target breached',
    TRANSFERRED: 'Transferred',
  };
  return labels[actionType] ?? actionType.replace(/_/g, ' ').toLowerCase();
}

export const ALL_TICKET_STATUSES = TICKET_STATUSES;
