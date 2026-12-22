import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  BellRing,
  Braces,
  Building2,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Download,
  Eye,
  FileDown,
  FileText,
  GraduationCap,
  Mail,
  RefreshCw,
  RotateCcw,
  Save,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Table2,
  UserX,
  UsersRound,
} from "lucide-react";
import {
  ASSIGNABLE_ROLES,
  ROLES,
  ROLE_LABELS,
  SEMESTER_LABELS,
  SEMESTER_TERMS,
  ACCOUNT_DELETION_CONFIRMATION,
  passwordSchema,
  type RoleName,
  type SemesterTerm,
} from "@campus-resolve/shared";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  Pagination,
  PasswordField,
  Select,
  Table,
  Td,
  Textarea,
  Th,
  Tr,
  cn,
  useToast,
} from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { api } from "../../lib/api";
import {
  formatDate,
  formatDateTime,
  formatMinutesAsDuration,
} from "../../lib/format";
import {
  errorMessage,
  useAcademicPeriods,
  useAuditLogs,
  useCategories,
  useCreateAcademicPeriod,
  useDeleteAcademicPeriod,
  useDepartments,
  useSetCurrentAcademicPeriod,
  useSettings,
  useSystemDashboard,
  useSystemHealth,
  useUpdateAcademicPeriod,
  useUsers,
} from "../tickets/api";
import type { AcademicPeriod, Department } from "../../types";
import { DashboardHero } from "./DashboardHero";

// The charting library is large; load it only when the dashboard is opened.
const DashboardCharts = lazy(() =>
  import("./charts").then((module) => ({ default: module.DashboardCharts })),
);

export function AdminDashboardPage() {
  const auth = useAuth();
  const periods = useAcademicPeriods();
  const [periodChoice, setPeriodChoice] = useState("current");
  const currentPeriod = periods.data?.current ?? null;
  const selectedPeriod =
    periodChoice === "current"
      ? currentPeriod
      : periodChoice === "all"
        ? null
        : (periods.data?.items.find((period) => period.id === periodChoice) ??
          null);
  const periodFilter = selectedPeriod?.id;
  const dashboard = useSystemDashboard(periodFilter);
  const health = useSystemHealth();

  if (dashboard.isLoading)
    return <LoadingState label="Loading the operations dashboard…" />;
  if (dashboard.isError) {
    return <ErrorState description={errorMessage(dashboard.error)} />;
  }

  const data = dashboard.data!.dashboard;
  const totals = data.totals;
  const officeCount = data.departments.length;
  const updatedLabel = dashboard.dataUpdatedAt
    ? new Date(dashboard.dataUpdatedAt).toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  const attentionItems = [
    {
      label: "Overdue",
      value: totals.overdue,
      hint: "Past the resolution target",
      zeroHint: "Nothing overdue",
      to: "/staff/queue?scope=overdue",
      icon: AlertTriangle,
      text: "text-rose-600 dark:text-rose-400",
    },
    {
      label: "Unassigned",
      value: totals.unassigned,
      hint: "Waiting for an owner",
      zeroHint: "Everything assigned",
      to: "/staff/queue?scope=unassigned",
      icon: UserX,
      text: "text-amber-600 dark:text-amber-400",
    },
    {
      label: "Escalated",
      value: totals.escalated,
      hint: "Raised beyond the department",
      zeroHint: "No escalations",
      to: "/staff/queue?scope=escalated",
      icon: ShieldAlert,
      text: "text-orange-600 dark:text-orange-400",
    },
    {
      label: "Awaiting students",
      value: totals.awaitingStudent,
      hint: "Waiting on a student reply",
      zeroHint: "No replies pending",
      to: "/staff/queue?scope=awaiting",
      icon: Clock3,
      text: "text-violet-600 dark:text-violet-400",
    },
    {
      label: "Reopened",
      value: totals.reopened,
      hint: "Sent back after resolution",
      zeroHint: "No reopened reports",
      to: "/staff/queue?scope=reopened",
      icon: RotateCcw,
      text: "text-sky-600 dark:text-sky-400",
    },
  ];

  const quickActions = [
    {
      label: "Work queue",
      to: "/staff/queue",
      icon: ClipboardList,
      visible: true,
    },
    {
      label: "Departments",
      to: "/admin/departments",
      icon: Building2,
      visible: auth.hasPermission("department:manage"),
    },
    {
      label: "Staff and users",
      to: "/admin/users",
      icon: UsersRound,
      visible: auth.hasPermission("user:manage"),
    },
    {
      label: "Academic periods",
      to: "/admin/academic",
      icon: CalendarRange,
      visible: auth.hasPermission("settings:institution"),
    },
    {
      label: "Visitors",
      to: "/admin/visitors",
      icon: Eye,
      visible: auth.hasPermission("analytics:global"),
    },
    {
      label: "Audit trail",
      to: "/admin/audit",
      icon: ScrollText,
      visible: auth.hasPermission("audit:read"),
    },
    {
      label: "Reports and exports",
      to: "/admin/reports",
      icon: FileDown,
      visible: auth.hasPermission("export:create"),
    },
    {
      label: "System settings",
      to: "/admin/settings",
      icon: Settings,
      visible: auth.hasPermission("settings:manage"),
    },
  ].filter((action) => action.visible);

  const departmentsByRisk = [...data.departments].sort(
    (left, right) =>
      right.overdue - left.overdue ||
      right.open - left.open ||
      left.name.localeCompare(right.name),
  );

  const failedJobs = health.data?.jobs.failed ?? 0;
  const failedNotifications = health.data?.notifications.failed ?? 0;
  const healthy = health.data
    ? failedJobs === 0 && failedNotifications === 0
    : null;

  const refreshAll = () => {
    void dashboard.refetch();
    void health.refetch();
  };

  return (
    <div className="space-y-6">
      <DashboardHero
        fullName={auth.user?.fullName ?? "Administrator"}
        totals={totals}
        officeCount={officeCount}
        periodLabel={selectedPeriod?.label ?? null}
        updatedLabel={updatedLabel}
        controls={
          <>
            <Select
              aria-label="Academic period"
              value={periodChoice}
              onChange={(event) => setPeriodChoice(event.target.value)}
              className="h-9 w-48 border-white/25 bg-white/95 text-sm text-slate-800 shadow-sm backdrop-blur focus:border-white focus:ring-white/40 dark:border-white/20 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-white/60"
            >
              <option value="current">
                {currentPeriod
                  ? `Current: ${currentPeriod.label}`
                  : "Current period"}
              </option>
              <option value="all">All periods</option>
              {(periods.data?.items ?? []).map((period) => (
                <option key={period.id} value={period.id}>
                  {period.label}
                  {period.isCurrent ? " (current)" : ""}
                </option>
              ))}
            </Select>
            <button
              type="button"
              onClick={refreshAll}
              aria-label="Refresh dashboard"
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 text-sm font-medium text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              <RefreshCw
                className={cn(
                  "h-4 w-4",
                  (dashboard.isFetching || health.isFetching) && "animate-spin",
                )}
                aria-hidden
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <Link
              to="/staff/queue"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3.5 text-sm font-semibold text-brand-700 shadow-sm transition hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              Work queue
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {attentionItems.map((item) => (
          <Link
            key={item.label}
            to={item.to}
            className="group rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700"
          >
            <span className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <item.icon
                  className={cn(
                    "h-4 w-4",
                    item.value > 0
                      ? item.text
                      : "text-slate-400 dark:text-slate-500",
                  )}
                  aria-hidden
                />
                {item.label}
              </span>
              <ArrowUpRight
                className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100"
                aria-hidden
              />
            </span>
            <span
              className={cn(
                "mt-2 block text-2xl font-semibold tabular-nums tracking-tight",
                item.value > 0 ? item.text : "text-slate-900 dark:text-white",
              )}
            >
              {item.value}
            </span>
            <span className="mt-0.5 block text-[11px] text-slate-400 dark:text-slate-500">
              {item.value > 0 ? item.hint : item.zeroHint}
            </span>
          </Link>
        ))}
      </div>

      <nav
        aria-label="Admin quick actions"
        className="flex flex-wrap items-center gap-2"
      >
        {quickActions.map((action) => (
          <Link
            key={action.to}
            to={action.to}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-indigo-300 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-700 dark:hover:text-indigo-300"
          >
            <action.icon className="h-3.5 w-3.5" aria-hidden />
            {action.label}
          </Link>
        ))}
      </nav>

      <Suspense
        fallback={
          <Card>
            <CardBody>
              <LoadingState label="Loading charts…" />
            </CardBody>
          </Card>
        }
      >
        <DashboardCharts
          dashboard={data}
          academicPeriodId={periodFilter}
          period={selectedPeriod}
        />
      </Suspense>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Department performance"
            description="Sorted by overdue load. Select any number to open the matching queue."
            action={
              auth.hasPermission("department:manage") ? (
                <Link
                  to="/admin/departments"
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline dark:text-indigo-300"
                >
                  All departments
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              ) : undefined
            }
          />
          {data.departments.length === 0 ? (
            <EmptyState
              title="No departments configured"
              description="Add the offices that receive reports to start routing work."
              action={
                auth.hasPermission("department:manage") ? (
                  <Link
                    to="/admin/departments"
                    className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
                  >
                    Set up departments
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Department</Th>
                  <Th>Total</Th>
                  <Th>Open</Th>
                  <Th>Unassigned</Th>
                  <Th>Overdue</Th>
                  <Th>Target</Th>
                </tr>
              </thead>
              <tbody>
                {departmentsByRisk.map((department) => {
                  const departmentQueue = `/staff/queue?departmentId=${department.id}`;
                  return (
                    <Tr key={department.id}>
                      <Td>
                        <Link
                          to={departmentQueue}
                          className="text-sm font-medium text-slate-800 hover:text-indigo-700 hover:underline dark:text-slate-200"
                        >
                          {department.name}
                        </Link>
                      </Td>
                      <Td>
                        <Link
                          to={departmentQueue}
                          className="hover:text-indigo-700 hover:underline"
                        >
                          {department.total}
                        </Link>
                      </Td>
                      <Td>
                        <Link
                          to={`${departmentQueue}&scope=open`}
                          className="hover:text-indigo-700 hover:underline"
                        >
                          {department.open}
                        </Link>
                      </Td>
                      <Td>
                        {department.unassigned > 0 ? (
                          <Link to={`${departmentQueue}&scope=unassigned`}>
                            <Badge tone="warning">
                              {department.unassigned}
                            </Badge>
                          </Link>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">
                            0
                          </span>
                        )}
                      </Td>
                      <Td>
                        {department.overdue > 0 ? (
                          <Link to={`${departmentQueue}&scope=overdue`}>
                            <Badge tone="danger">{department.overdue}</Badge>
                          </Link>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">
                            0
                          </span>
                        )}
                      </Td>
                      <Td className="text-xs text-slate-500 dark:text-slate-400">
                        {department.resolutionTargetMinutes
                          ? formatMinutesAsDuration(
                              department.resolutionTargetMinutes,
                            )
                          : "Not set"}
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Delivery and job health"
              description="Notification delivery and background job status."
              action={
                health.isLoading ? null : health.isError ? (
                  <Badge tone="danger">Unavailable</Badge>
                ) : (
                  <Badge tone={healthy ? "success" : "danger"}>
                    {healthy ? "All systems normal" : "Action required"}
                  </Badge>
                )
              }
            />
            <CardBody className="space-y-4">
              {health.isLoading ? (
                <LoadingState label="Checking delivery health…" />
              ) : health.isError ? (
                <ErrorState description={errorMessage(health.error)} />
              ) : (
                <>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <section aria-label="Background jobs">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                        Background jobs
                      </h3>
                      <dl className="mt-2 space-y-2">
                        <HealthRow
                          label="Pending"
                          value={String(health.data!.jobs.pending)}
                        />
                        <HealthRow
                          label="Running"
                          value={String(health.data!.jobs.running)}
                        />
                        <HealthRow
                          label="Failed"
                          value={String(health.data!.jobs.failed)}
                          tone={
                            health.data!.jobs.failed > 0 ? "danger" : "default"
                          }
                        />
                      </dl>
                    </section>
                    <section aria-label="Notifications">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                        Notifications
                      </h3>
                      <dl className="mt-2 space-y-2">
                        <HealthRow
                          label="Provider"
                          value={health.data!.emailProvider}
                        />
                        <HealthRow
                          label="Sent"
                          value={String(health.data!.notifications.sent)}
                        />
                        <HealthRow
                          label="Failed"
                          value={String(health.data!.notifications.failed)}
                          tone={
                            health.data!.notifications.failed > 0
                              ? "danger"
                              : "default"
                          }
                        />
                      </dl>
                    </section>
                  </div>

                  {health.data!.notifications.failed > 0 ? (
                    <RetryFailedNotifications className="w-full sm:w-auto" />
                  ) : null}

                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {failedJobs > 0
                      ? "Failed jobs need investigation in the worker before they can clear."
                      : failedNotifications > 0
                        ? "Retry the failed notifications once the email provider is reachable."
                        : "No failed jobs or notifications are waiting."}
                  </p>
                </>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Service timeliness"
              description="Rolling averages across every report, compared with the institution targets."
            />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <TimelinessMetric
                label="Average first response"
                minutes={data.timings.averageFirstResponseMinutes}
                targetMinutes={8 * 60}
                targetLabel="8 hours"
              />
              <TimelinessMetric
                label="Average resolution"
                minutes={data.timings.averageResolutionMinutes}
                targetMinutes={72 * 60}
                targetLabel="72 hours"
              />
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

function TimelinessMetric({
  label,
  minutes,
  targetMinutes,
  targetLabel,
}: {
  label: string;
  minutes: number | null;
  targetMinutes: number;
  targetLabel: string;
}) {
  const withinTarget = minutes !== null && minutes <= targetMinutes;
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
          {label}
        </p>
        {minutes === null ? (
          <Badge>No data yet</Badge>
        ) : (
          <Badge tone={withinTarget ? "success" : "danger"}>
            {withinTarget ? "Within target" : "Over target"}
          </Badge>
        )}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-slate-900 dark:text-white">
        {minutes === null ? "No data" : formatMinutesAsDuration(minutes)}
      </p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Institution target: {targetLabel}
      </p>
    </div>
  );
}

function HealthRow({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "danger";
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2 text-sm last:border-0 dark:border-slate-800">
      <span className="text-slate-500 dark:text-slate-400">{label}</span>
      <span
        className={
          tone === "danger"
            ? "font-semibold text-rose-600 dark:text-rose-400"
            : "font-medium text-slate-900 dark:text-white"
        }
      >
        {value}
      </span>
    </div>
  );
}

function RetryFailedNotifications({ className }: { className?: string } = {}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const retry = useMutation({
    mutationFn: () =>
      api.post<{ queued: number }>(
        "/api/v1/admin/system/retry-failed-notifications",
      ),
    onSuccess: (result) => {
      toast.push({
        tone: "success",
        title: `Queued ${result.queued} notification(s) for retry`,
      });
      void queryClient.invalidateQueries({ queryKey: ["admin", "health"] });
    },
    onError: (error) => {
      toast.push({
        tone: "error",
        title: "Retry failed",
        description: errorMessage(error),
      });
    },
  });

  return (
    <Button
      variant="warning"
      className={cn("w-full", className)}
      loading={retry.isPending}
      onClick={() => retry.mutate()}
    >
      Retry failed notifications
    </Button>
  );
}

export function AdminUsersPage() {
  const auth = useAuth();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [view, setView] = useState<"active" | "deleted">("active");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    fullName: string;
  } | null>(null);
  const [resetTarget, setResetTarget] = useState<{
    id: string;
    fullName: string;
    email: string;
  } | null>(null);
  const isDeletedView = view === "deleted";

  const users = useUsers({
    page,
    pageSize: 20,
    search: search || undefined,
    role: isDeletedView ? undefined : role || undefined,
    deleted: isDeletedView ? true : undefined,
  });
  const departments = useDepartments();

  const switchView = (next: "active" | "deleted") => {
    setView(next);
    setPage(1);
    if (next === "deleted") setRole("");
  };

  const invite = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api.post("/api/v1/admin/users/invite", body),
    onSuccess: () => {
      setInviteOpen(false);
      toast.push({ tone: "success", title: "Invitation sent" });
      void users.refetch();
    },
  });

  const updateRole = useMutation({
    mutationFn: (input: {
      userId: string;
      role: RoleName;
      departmentId?: string | null;
    }) =>
      api.patch(`/api/v1/admin/users/${input.userId}/role`, {
        role: input.role,
        departmentId: input.departmentId ?? null,
        departmentRole: "OFFICER",
      }),
    onSuccess: () => {
      toast.push({ tone: "success", title: "Role updated" });
      void users.refetch();
    },
    onError: (error) => {
      toast.push({
        tone: "error",
        title: "Role update failed",
        description: errorMessage(error),
      });
    },
  });

  const updateStatus = useMutation({
    mutationFn: (input: { userId: string; accountStatus: string }) =>
      api.patch(`/api/v1/admin/users/${input.userId}/status`, {
        accountStatus: input.accountStatus,
        reason: "Changed by an administrator",
      }),
    onSuccess: () => {
      toast.push({ tone: "success", title: "Account updated" });
      void users.refetch();
    },
    onError: (error) => {
      toast.push({
        tone: "error",
        title: "Update failed",
        description: errorMessage(error),
      });
    },
  });

  const resetPassword = useMutation({
    mutationFn: (input: { userId: string; email: string; password: string }) =>
      api.post(`/api/v1/admin/users/${input.userId}/reset-password`, {
        password: input.password,
      }),
    onSuccess: (_result, input) => {
      setResetTarget(null);
      toast.push({
        tone: "success",
        title: "Password reset",
        description: `The new password was emailed to ${input.email}.`,
      });
      void users.refetch();
    },
    onError: (error) => {
      toast.push({
        tone: "error",
        title: "Reset failed",
        description: errorMessage(error),
      });
    },
  });

  const deleteUser = useMutation({
    mutationFn: (input: { userId: string; reason: string }) =>
      api.delete(`/api/v1/admin/users/${input.userId}`, {
        reason: input.reason,
        confirmation: ACCOUNT_DELETION_CONFIRMATION,
      }),
    onSuccess: () => {
      setDeleteTarget(null);
      toast.push({
        tone: "success",
        title: "Account deleted",
        description:
          "Moved to Deleted accounts. The reports and the audit trail were kept on record.",
      });
      void users.refetch();
    },
    onError: (error) => {
      toast.push({
        tone: "error",
        title: "Deletion failed",
        description: errorMessage(error),
      });
    },
  });

  const grantableRoles = useMemo<RoleName[]>(() => {
    for (const role of [
      "SUPER_ADMIN",
      "ADMIN",
      "DEPARTMENT_HEAD",
      "OFFICER",
    ] as RoleName[]) {
      if (auth.hasRole(role)) return [...ASSIGNABLE_ROLES[role]];
    }
    return ["STUDENT"];
  }, [auth]);
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Staff &amp; users
          </h1>
          <p className="text-sm text-slate-500">
            {isDeletedView
              ? "Deleted accounts are anonymised. Their reports, replies and audit history are retained."
              : "Roles are scoped to departments. A staff role always replaces the student role."}
          </p>
        </div>
        {isDeletedView ? null : (
          <Button onClick={() => setInviteOpen(true)}>
            Invite staff member
          </Button>
        )}
      </header>

      <div
        className="flex flex-wrap items-center gap-2"
        role="tablist"
        aria-label="Account lists"
      >
        <Button
          role="tab"
          size="sm"
          aria-selected={!isDeletedView}
          variant={isDeletedView ? "secondary" : "primary"}
          onClick={() => switchView("active")}
        >
          Active accounts
        </Button>
        <Button
          role="tab"
          size="sm"
          aria-selected={isDeletedView}
          variant={isDeletedView ? "primary" : "secondary"}
          onClick={() => switchView("deleted")}
        >
          Deleted accounts
        </Button>
      </div>

      <Card>
        <CardBody
          className={
            isDeletedView ? "grid gap-3 p-4" : "grid gap-3 p-4 sm:grid-cols-2"
          }
        >
          <FormField label="Search" htmlFor="user-search">
            <Input
              id="user-search"
              placeholder={
                isDeletedView
                  ? "Search deleted accounts"
                  : "Name, email or student ID"
              }
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </FormField>
          {isDeletedView ? null : (
            <FormField label="Role" htmlFor="user-role">
              <Select
                id="user-role"
                value={role}
                onChange={(event) => {
                  setRole(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">All roles</option>
                {ROLES.map((value) => (
                  <option key={value} value={value}>
                    {ROLE_LABELS[value]}
                  </option>
                ))}
              </Select>
            </FormField>
          )}
        </CardBody>
      </Card>

      <Card>
        {users.isLoading ? (
          <LoadingState />
        ) : users.isError ? (
          <CardBody>
            <ErrorState description={errorMessage(users.error)} />
          </CardBody>
        ) : (users.data?.items ?? []).length === 0 ? (
          <EmptyState
            title={
              isDeletedView
                ? "No deleted accounts"
                : "No accounts match these filters"
            }
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Name</Th>
                  <Th>Email</Th>
                  {isDeletedView ? (
                    <>
                      <Th>Reference</Th>
                      <Th>Deleted</Th>
                    </>
                  ) : (
                    <>
                      <Th>Role</Th>
                      <Th>Department</Th>
                      <Th>Status</Th>
                      <Th>Last login</Th>
                      <Th>Actions</Th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {(users.data?.items ?? []).map((user) => (
                  <Tr key={user.id}>
                    <Td className="text-sm font-medium text-slate-800">
                      {user.fullName}
                    </Td>
                    <Td className="max-w-[16rem] break-all text-xs text-slate-600">
                      {user.email}
                    </Td>
                    {isDeletedView ? (
                      <>
                        <Td className="font-mono text-[11px] text-slate-500">
                          {user.id.slice(0, 8)}
                        </Td>
                        <Td className="text-xs text-slate-500">
                          {formatDateTime(user.updatedAt)}
                        </Td>
                      </>
                    ) : (
                      <>
                        <Td>
                          <Badge
                            tone={
                              user.roles.includes("STUDENT")
                                ? "default"
                                : "info"
                            }
                          >
                            {user.roles
                              .map(
                                (value) =>
                                  ROLE_LABELS[value as RoleName] ?? value,
                              )
                              .join(", ")}
                          </Badge>
                        </Td>
                        <Td className="text-xs text-slate-600">
                          {user.departments.length > 0
                            ? user.departments
                                .map((entry) => entry.name)
                                .join(", ")
                            : "Not set"}
                        </Td>
                        <Td>
                          <Badge
                            tone={
                              user.accountStatus === "ACTIVE"
                                ? "success"
                                : user.accountStatus === "SUSPENDED"
                                  ? "danger"
                                  : "default"
                            }
                          >
                            {user.accountStatus
                              .replace(/_/g, " ")
                              .toLowerCase()}
                          </Badge>
                        </Td>
                        <Td className="text-xs text-slate-500">
                          {user.lastLoginAt
                            ? formatDateTime(user.lastLoginAt)
                            : "Never"}
                        </Td>
                        <Td>
                          <div className="flex flex-wrap gap-1">
                            <Select
                              aria-label={`Change role for ${user.fullName}`}
                              value={user.roles[0] ?? "STUDENT"}
                              onChange={(event) =>
                                updateRole.mutate({
                                  userId: user.id,
                                  role: event.target.value as RoleName,
                                  departmentId: user.departments[0]?.id ?? null,
                                })
                              }
                              className="h-8 w-40 py-1 text-xs"
                            >
                              {grantableRoles.map((value) => (
                                <option key={value} value={value}>
                                  {ROLE_LABELS[value]}
                                </option>
                              ))}
                            </Select>
                            {user.accountStatus === "ACTIVE" ? (
                              <Button
                                size="sm"
                                variant="warning"
                                onClick={() =>
                                  updateStatus.mutate({
                                    userId: user.id,
                                    accountStatus: "SUSPENDED",
                                  })
                                }
                              >
                                Suspend
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="success"
                                onClick={() =>
                                  updateStatus.mutate({
                                    userId: user.id,
                                    accountStatus: "ACTIVE",
                                  })
                                }
                              >
                                Activate
                              </Button>
                            )}
                            {user.id !== auth.user?.id ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                  setResetTarget({
                                    id: user.id,
                                    fullName: user.fullName,
                                    email: user.email,
                                  })
                                }
                              >
                                Reset password
                              </Button>
                            ) : null}
                            {user.id !== auth.user?.id ? (
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() =>
                                  setDeleteTarget({
                                    id: user.id,
                                    fullName: user.fullName,
                                  })
                                }
                              >
                                Delete
                              </Button>
                            ) : null}
                          </div>
                        </Td>
                      </>
                    )}
                  </Tr>
                ))}
              </tbody>
            </Table>
            <Pagination
              page={users.data?.page ?? 1}
              totalPages={users.data?.totalPages ?? 1}
              total={users.data?.total ?? 0}
              onChange={setPage}
            />
          </>
        )}
      </Card>

      <InviteStaffDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        onSubmit={(body) => invite.mutate(body)}
        pending={invite.isPending}
        error={invite.isError ? errorMessage(invite.error) : null}
        departments={departments.data?.items ?? []}
        grantableRoles={grantableRoles}
      />

      <DeleteUserDialog
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onSubmit={(reason) => {
          if (deleteTarget)
            deleteUser.mutate({ userId: deleteTarget.id, reason });
        }}
        pending={deleteUser.isPending}
        error={deleteUser.isError ? errorMessage(deleteUser.error) : null}
      />

      <ResetPasswordDialog
        target={resetTarget}
        onClose={() => setResetTarget(null)}
        onSubmit={(password) => {
          if (resetTarget) {
            resetPassword.mutate({
              userId: resetTarget.id,
              email: resetTarget.email,
              password,
            });
          }
        }}
        pending={resetPassword.isPending}
        error={resetPassword.isError ? errorMessage(resetPassword.error) : null}
      />
    </div>
  );
}

/**
 * Deleting somebody else's account. The reports and the audit trail stay on
 * record, so the dialog says so plainly.
 */
function DeleteUserDialog({
  target,
  onClose,
  onSubmit,
  pending,
  error,
}: {
  target: { id: string; fullName: string } | null;
  onClose: () => void;
  onSubmit: (reason: string) => void;
  pending: boolean;
  error: string | null;
}) {
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (target) setReason("");
  }, [target]);

  return (
    <Dialog
      open={target !== null}
      onClose={onClose}
      title={target ? `Delete ${target.fullName}'s account` : "Delete account"}
      description="The account is erased, but the reports it submitted and the audit trail are kept."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button
            variant="danger"
            type="button"
            loading={pending}
            disabled={reason.trim().length < 5}
            onClick={() => onSubmit(reason.trim())}
          >
            Delete account
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div
            role="alert"
            className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700"
          >
            {error}
          </div>
        ) : null}
        <FormField
          label="Why is the account being deleted?"
          htmlFor="delete-user-reason"
          required
          hint="Recorded in the audit trail."
        >
          <Textarea
            id="delete-user-reason"
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </FormField>
        <p className="text-xs text-slate-500">
          The account holder is signed out and can no longer sign in. Their
          reports, replies and audit entries stay in the system.
        </p>
      </div>
    </Dialog>
  );
}

function ResetPasswordDialog({
  target,
  onClose,
  onSubmit,
  pending,
  error,
}: {
  target: { id: string; fullName: string; email: string } | null;
  onClose: () => void;
  onSubmit: (password: string) => void;
  pending: boolean;
  error: string | null;
}) {
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (target) setPassword("");
  }, [target]);

  const validation = passwordSchema.safeParse(password);
  const passwordError =
    password.length > 0 && !validation.success
      ? validation.error.issues[0]?.message
      : undefined;

  return (
    <Dialog
      open={target !== null}
      onClose={onClose}
      title={target ? `Reset ${target.fullName}'s password` : "Reset password"}
      description={
        target
          ? `Set a new password. It will be saved and emailed to ${target.email}.`
          : undefined
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button
            type="button"
            loading={pending}
            disabled={!validation.success}
            onClick={() => onSubmit(password)}
          >
            Save and email password
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div
            role="alert"
            className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700"
          >
            {error}
          </div>
        ) : null}
        <FormField
          label="New password"
          htmlFor="reset-user-password"
          required
          error={passwordError}
          hint="At least 10 characters with upper case, lower case and a number. The user is asked to change it after signing in."
        >
          <PasswordField
            id="reset-user-password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>
      </div>
    </Dialog>
  );
}

function InviteStaffDialog({
  open,
  onClose,
  onSubmit,
  pending,
  error,
  departments,
  grantableRoles,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>) => void;
  pending: boolean;
  error: string | null;
  departments: Department[];
  grantableRoles: RoleName[];
}) {
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<RoleName>("OFFICER");
  const [departmentId, setDepartmentId] = useState("");
  const [password, setPassword] = useState("");
  const [setPasswordNow, setSetPasswordNow] = useState(false);

  const submit = () => {
    onSubmit({
      email,
      fullName,
      role,
      departmentId: departmentId || null,
      departmentRole: "OFFICER",
      ...(setPasswordNow && password ? { password } : {}),
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Invite a staff member"
      description={
        setPasswordNow
          ? "Create account with a password the staff must change on first login."
          : "They receive an email with a link to activate their staff account."
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={pending}
            onClick={submit}
            disabled={!email || !fullName || (setPasswordNow && !password)}
          >
            {setPasswordNow ? "Create staff account" : "Send invitation"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? (
          <p
            role="alert"
            className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700"
          >
            {error}
          </p>
        ) : null}
        <FormField label="Full name" htmlFor="invite-name" required>
          <Input
            id="invite-name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />
        </FormField>
        <FormField label="Email" htmlFor="invite-email" required>
          <Input
            id="invite-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </FormField>
        <FormField label="Role" htmlFor="invite-role" required>
          <Select
            id="invite-role"
            value={role}
            onChange={(event) => setRole(event.target.value as RoleName)}
          >
            {grantableRoles
              .filter((value) => value !== "STUDENT")
              .map((value) => (
                <option key={value} value={value}>
                  {ROLE_LABELS[value]}
                </option>
              ))}
          </Select>
        </FormField>
        <FormField
          label="Department"
          htmlFor="invite-department"
          hint="Staff roles are scoped to a department."
        >
          <Select
            id="invite-department"
            value={departmentId}
            onChange={(event) => setDepartmentId(event.target.value)}
          >
            <option value="">No department</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </Select>
        </FormField>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
            checked={setPasswordNow}
            onChange={(event) => setSetPasswordNow(event.target.checked)}
          />
          <span>Set a password now (user must change it on first login)</span>
        </label>
        {setPasswordNow ? (
          <FormField
            label="Password"
            htmlFor="invite-password"
            required
            hint="User will be asked to change this on first login"
          >
            <Input
              id="invite-password"
              type="text"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </FormField>
        ) : null}
      </div>
    </Dialog>
  );
}

export function AdminDepartmentsPage() {
  const toast = useToast();
  const departments = useDepartments();
  const [editing, setEditing] = useState<Department | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [contactEmail, setContactEmail] = useState("");

  const save = useMutation({
    mutationFn: async (input: {
      id?: string;
      body: Record<string, unknown>;
    }) => {
      if (input.id)
        return api.patch(`/api/v1/admin/departments/${input.id}`, input.body);
      return api.post("/api/v1/admin/departments", input.body);
    },
    onSuccess: () => {
      toast.push({ tone: "success", title: "Department saved" });
      setEditing(null);
      setCreating(false);
      setName("");
      setDescription("");
      setContactEmail("");
      void departments.refetch();
    },
    onError: (error) => {
      toast.push({
        tone: "error",
        title: "Save failed",
        description: errorMessage(error),
      });
    },
  });

  const saveTarget = useMutation({
    mutationFn: (input: {
      departmentId: string;
      body: Record<string, unknown>;
    }) =>
      api.put(
        `/api/v1/admin/departments/${input.departmentId}/service-target`,
        input.body,
      ),
    onSuccess: () =>
      toast.push({ tone: "success", title: "Service target updated" }),
    onError: (error) =>
      toast.push({
        tone: "error",
        title: "Update failed",
        description: errorMessage(error),
      }),
  });

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Departments
          </h1>
          <p className="text-sm text-slate-500">
            Each department owns a queue, a service target and its category
            list.
          </p>
        </div>
        <Button
          onClick={() => {
            setCreating(true);
            setEditing(null);
          }}
        >
          New department
        </Button>
      </header>

      <Card>
        {departments.isLoading ? (
          <LoadingState />
        ) : departments.isError ? (
          <CardBody>
            <ErrorState description={errorMessage(departments.error)} />
          </CardBody>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Code</Th>
                <Th>Staff</Th>
                <Th>Categories</Th>
                <Th>Service target</Th>
                <Th>Status</Th>
                <Th>Actions</Th>
              </tr>
            </thead>
            <tbody>
              {(departments.data?.items ?? []).map((department) => (
                <Tr key={department.id}>
                  <Td className="text-sm font-medium text-slate-800">
                    {department.name}
                  </Td>
                  <Td className="text-xs text-slate-500">
                    {department.code ?? "Not set"}
                  </Td>
                  <Td>{department.staffCount}</Td>
                  <Td>{department.categoryCount}</Td>
                  <Td className="text-xs text-slate-600">
                    {department.serviceTarget
                      ? `${formatMinutesAsDuration(department.serviceTarget.firstResponseMinutes)} response · ${formatMinutesAsDuration(department.serviceTarget.resolutionMinutes)} resolution`
                      : "Default"}
                  </Td>
                  <Td>
                    <Badge tone={department.isActive ? "success" : "default"}>
                      {department.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setEditing(department);
                          setCreating(false);
                          setName(department.name);
                          setDescription(department.description ?? "");
                          setContactEmail(department.contactEmail ?? "");
                        }}
                      >
                        Edit
                      </Button>
                      <ServiceTargetDialog
                        department={department}
                        onSave={(body) =>
                          saveTarget.mutate({
                            departmentId: department.id,
                            body,
                          })
                        }
                        pending={saveTarget.isPending}
                      />
                    </div>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Dialog
        open={creating || editing !== null}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        title={editing ? "Edit department" : "New department"}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setCreating(false);
                setEditing(null);
              }}
            >
              Cancel
            </Button>
            <Button
              loading={save.isPending}
              disabled={name.trim().length < 2}
              onClick={() =>
                save.mutate({
                  id: editing?.id,
                  body: {
                    name,
                    description: description || undefined,
                    contactEmail: contactEmail || undefined,
                  },
                })
              }
            >
              Save
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <FormField label="Name" htmlFor="department-name" required>
            <Input
              id="department-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </FormField>
          <FormField label="Description" htmlFor="department-description">
            <Textarea
              id="department-description"
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </FormField>
          <FormField label="Contact email" htmlFor="department-email">
            <Input
              id="department-email"
              type="email"
              value={contactEmail}
              onChange={(event) => setContactEmail(event.target.value)}
            />
          </FormField>
        </div>
      </Dialog>
    </div>
  );
}

function ServiceTargetDialog({
  department,
  onSave,
  pending,
}: {
  department: Department;
  onSave: (body: Record<string, unknown>) => void;
  pending: boolean;
}) {
  const [open, setOpen] = useState(false);
  const target = department.serviceTarget;
  const [firstResponse, setFirstResponse] = useState(
    String(target?.firstResponseMinutes ?? 480),
  );
  const [resolution, setResolution] = useState(
    String(target?.resolutionMinutes ?? 4320),
  );
  const [reminderInterval, setReminderInterval] = useState(
    String(target?.reminderIntervalMinutes ?? 120),
  );
  const [maxReminders, setMaxReminders] = useState(
    String(target?.maxReminders ?? 8),
  );
  const [escalationAfter, setEscalationAfter] = useState(
    String(target?.escalationAfterReminders ?? 3),
  );

  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Service target
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Service target for ${department.name}`}
        description="Targets drive reminders, escalation and the overdue indicators."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={pending}
              onClick={() => {
                onSave({
                  firstResponseMinutes: Number(firstResponse),
                  resolutionMinutes: Number(resolution),
                  reminderIntervalMinutes: Number(reminderInterval),
                  maxReminders: Number(maxReminders),
                  escalationAfterReminders: Number(escalationAfter),
                  businessHoursOnly: false,
                });
                setOpen(false);
              }}
            >
              Save target
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <FormField
            label="First response (minutes)"
            htmlFor="target-first-response"
            required
          >
            <Input
              id="target-first-response"
              type="number"
              min={5}
              value={firstResponse}
              onChange={(event) => setFirstResponse(event.target.value)}
            />
          </FormField>
          <FormField
            label="Resolution (minutes)"
            htmlFor="target-resolution"
            required
          >
            <Input
              id="target-resolution"
              type="number"
              min={30}
              value={resolution}
              onChange={(event) => setResolution(event.target.value)}
            />
          </FormField>
          <FormField
            label="Reminder interval (minutes)"
            htmlFor="target-reminder"
          >
            <Input
              id="target-reminder"
              type="number"
              min={15}
              value={reminderInterval}
              onChange={(event) => setReminderInterval(event.target.value)}
            />
          </FormField>
          <FormField label="Maximum reminders" htmlFor="target-max-reminders">
            <Input
              id="target-max-reminders"
              type="number"
              min={0}
              value={maxReminders}
              onChange={(event) => setMaxReminders(event.target.value)}
            />
          </FormField>
          <FormField
            label="Escalate after reminders"
            htmlFor="target-escalation"
          >
            <Input
              id="target-escalation"
              type="number"
              min={0}
              value={escalationAfter}
              onChange={(event) => setEscalationAfter(event.target.value)}
            />
          </FormField>
        </div>
      </Dialog>
    </>
  );
}

export function AdminCategoriesPage() {
  const toast = useToast();
  const categories = useCategories();
  const departments = useDepartments();
  const [editing, setEditing] = useState<{
    id?: string;
    name: string;
    departmentId: string;
  } | null>(null);
  const [name, setName] = useState("");
  const [departmentId, setDepartmentId] = useState("");

  const save = useMutation({
    mutationFn: async (input: {
      id?: string;
      body: Record<string, unknown>;
    }) => {
      if (input.id)
        return api.patch(`/api/v1/admin/categories/${input.id}`, input.body);
      return api.post("/api/v1/admin/categories", input.body);
    },
    onSuccess: () => {
      toast.push({ tone: "success", title: "Category saved" });
      setEditing(null);
      setName("");
      setDepartmentId("");
      void categories.refetch();
    },
    onError: (error) => {
      toast.push({
        tone: "error",
        title: "Save failed",
        description: errorMessage(error),
      });
    },
  });

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Categories
          </h1>
          <p className="text-sm text-slate-500">
            Categories drive routing and the options students see when
            reporting.
          </p>
        </div>
        <Button
          onClick={() => {
            setEditing({ name: "", departmentId: "" });
          }}
        >
          New category
        </Button>
      </header>

      <Card>
        {categories.isLoading ? (
          <LoadingState />
        ) : categories.isError ? (
          <CardBody>
            <ErrorState description={errorMessage(categories.error)} />
          </CardBody>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Department</Th>
                <Th>Default priority</Th>
                <Th>Sensitive</Th>
                <Th>Status</Th>
                <Th>Actions</Th>
              </tr>
            </thead>
            <tbody>
              {(categories.data?.items ?? []).map((category) => (
                <Tr key={category.id}>
                  <Td className="text-sm font-medium text-slate-800">
                    {category.name}
                  </Td>
                  <Td className="text-sm">
                    {category.departmentName ?? "Not set"}
                  </Td>
                  <Td>
                    <Badge tone="default">{category.defaultPriority}</Badge>
                  </Td>
                  <Td>{category.isSensitive ? "Yes" : "No"}</Td>
                  <Td>
                    <Badge tone={category.isActive ? "success" : "default"}>
                      {category.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </Td>
                  <Td>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setEditing({
                          id: category.id,
                          name: category.name,
                          departmentId: category.departmentId ?? "",
                        });
                        setName(category.name);
                        setDepartmentId(category.departmentId ?? "");
                      }}
                    >
                      Edit
                    </Button>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? "Edit category" : "New category"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              loading={save.isPending}
              disabled={name.trim().length < 2}
              onClick={() =>
                save.mutate({
                  id: editing?.id,
                  body: { name, departmentId: departmentId || null },
                })
              }
            >
              Save
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <FormField label="Name" htmlFor="category-name" required>
            <Input
              id="category-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </FormField>
          <FormField label="Department" htmlFor="category-department">
            <Select
              id="category-department"
              value={departmentId}
              onChange={(event) => setDepartmentId(event.target.value)}
            >
              <option value="">No department</option>
              {(departments.data?.items ?? []).map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
      </Dialog>
    </div>
  );
}

export function AdminAuditPage() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const logs = useAuditLogs({
    page,
    pageSize: 25,
    action: action || undefined,
  });

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Audit trail
        </h1>
        <p className="text-sm text-slate-500">
          Every privileged action is recorded with the actor, the target and the
          request metadata.
        </p>
      </header>

      <Card>
        <CardBody className="p-4">
          <FormField label="Filter by action" htmlFor="audit-action">
            <Input
              id="audit-action"
              placeholder="e.g. TICKET_ASSIGNED"
              value={action}
              onChange={(event) => {
                setAction(event.target.value);
                setPage(1);
              }}
            />
          </FormField>
        </CardBody>
      </Card>

      <Card>
        {logs.isLoading ? (
          <LoadingState />
        ) : logs.isError ? (
          <CardBody>
            <ErrorState description={errorMessage(logs.error)} />
          </CardBody>
        ) : (logs.data?.items ?? []).length === 0 ? (
          <EmptyState title="No audit entries match" />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>When</Th>
                  <Th>Actor</Th>
                  <Th>Action</Th>
                  <Th>Entity</Th>
                  <Th>Details</Th>
                </tr>
              </thead>
              <tbody>
                {(logs.data?.items ?? []).map((entry) => (
                  <Tr key={entry.id}>
                    <Td className="text-xs text-slate-500">
                      {formatDateTime(entry.createdAt)}
                    </Td>
                    <Td className="text-sm">
                      {entry.actor?.fullName ?? "System"}
                    </Td>
                    <Td>
                      <Badge tone="info">{entry.action}</Badge>
                    </Td>
                    <Td className="text-xs text-slate-600">
                      {entry.entityType}
                      {entry.entityId ? ` · ${entry.entityId.slice(0, 8)}` : ""}
                    </Td>
                    <Td className="max-w-md truncate text-xs text-slate-500">
                      {entry.details || "None"}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <Pagination
              page={logs.data?.page ?? 1}
              totalPages={logs.data?.totalPages ?? 1}
              total={logs.data?.total ?? 0}
              onChange={setPage}
            />
          </>
        )}
      </Card>
    </div>
  );
}

function toDateInput(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toISOString().slice(0, 10);
}

function defaultAcademicYear(): string {
  const year = new Date().getFullYear();
  return `${year}/${year + 1}`;
}

export function AdminAcademicPeriodsPage() {
  const toast = useToast();
  const periods = useAcademicPeriods();
  const createPeriod = useCreateAcademicPeriod();
  const updatePeriod = useUpdateAcademicPeriod();
  const setCurrent = useSetCurrentAcademicPeriod();
  const deletePeriod = useDeleteAcademicPeriod();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AcademicPeriod | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AcademicPeriod | null>(null);
  const [academicYear, setAcademicYear] = useState(defaultAcademicYear);
  const [semester, setSemester] = useState<SemesterTerm>("FIRST");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [isCurrent, setIsCurrent] = useState(false);

  const openCreate = () => {
    const start = new Date();
    const end = new Date();
    end.setMonth(end.getMonth() + 4);
    setEditing(null);
    setAcademicYear(defaultAcademicYear());
    setSemester("FIRST");
    setStartsAt(toDateInput(start));
    setEndsAt(toDateInput(end));
    setIsCurrent(false);
    setOpen(true);
  };

  const openEdit = (period: AcademicPeriod) => {
    setEditing(period);
    setAcademicYear(period.academicYear);
    setSemester(period.semester);
    setStartsAt(toDateInput(period.startsAt));
    setEndsAt(toDateInput(period.endsAt));
    setIsCurrent(period.isCurrent);
    setOpen(true);
  };

  const yearValid = /^\d{4}\/\d{4}$/.test(academicYear);
  const datesValid = Boolean(startsAt && endsAt) && startsAt < endsAt;

  const save = () => {
    if (!yearValid || !datesValid) return;
    const body = {
      academicYear,
      semester,
      startsAt: new Date(`${startsAt}T00:00:00.000Z`).toISOString(),
      endsAt: new Date(`${endsAt}T23:59:59.000Z`).toISOString(),
      isCurrent,
    };
    const onSuccess = () => {
      setOpen(false);
      toast.push({
        tone: "success",
        title: editing ? "Period updated" : "Period added",
      });
    };
    const onError = (error: unknown) => {
      toast.push({
        tone: "error",
        title: "Save failed",
        description: errorMessage(error),
      });
    };
    if (editing)
      updatePeriod.mutate({ id: editing.id, body }, { onSuccess, onError });
    else createPeriod.mutate(body, { onSuccess, onError });
  };

  const activate = (period: AcademicPeriod) => {
    setCurrent.mutate(period.id, {
      onSuccess: () =>
        toast.push({
          tone: "success",
          title: `${period.label} is now current`,
        }),
      onError: (error) =>
        toast.push({
          tone: "error",
          title: "Update failed",
          description: errorMessage(error),
        }),
    });
  };

  const remove = (period: AcademicPeriod) => {
    deletePeriod.mutate(period.id, {
      onSuccess: () => {
        setDeleteTarget(null);
        toast.push({ tone: "success", title: "Period deleted" });
      },
      onError: (error) =>
        toast.push({
          tone: "error",
          title: "Delete failed",
          description: errorMessage(error),
        }),
    });
  };

  if (periods.isLoading)
    return <LoadingState label="Loading academic periods…" />;
  if (periods.isError)
    return <ErrorState description={errorMessage(periods.error)} />;

  const items = periods.data?.items ?? [];
  const current = periods.data?.current ?? null;

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Academic periods
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Set the academic year and semester everyone reports under. New reports
          are filed into the current period automatically, and dashboards and
          exports can be filtered by period.
        </p>
      </header>

      <Card className="border-indigo-200 bg-indigo-50/50 dark:border-indigo-900 dark:bg-indigo-950/30">
        <CardBody className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            <CalendarRange
              className="h-5 w-5 text-indigo-600 dark:text-indigo-400"
              aria-hidden
            />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {current ? current.label : "No current period"}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {current
                  ? `${current.ticketCount} reports filed in this period.`
                  : "Add a period and set it as current so new reports are filed correctly."}
              </p>
            </div>
          </div>
          <Button onClick={openCreate}>Add period</Button>
        </CardBody>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title="All periods"
          description="Each period keeps its own reports, dashboards and exports."
        />
        {items.length === 0 ? (
          <EmptyState
            title="No periods yet"
            description="Add the first academic year and semester to start filing reports by period."
            action={<Button onClick={openCreate}>Add period</Button>}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Period</Th>
                <Th>Dates</Th>
                <Th>Reports</Th>
                <Th>Actions</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((period) => (
                <Tr key={period.id}>
                  <Td>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-900 dark:text-white">
                        {period.label}
                      </span>
                      {period.isCurrent ? (
                        <Badge tone="success">Current</Badge>
                      ) : null}
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap text-slate-600 dark:text-slate-300">
                    {formatDate(period.startsAt)} to {formatDate(period.endsAt)}
                  </Td>
                  <Td className="tabular-nums text-slate-700 dark:text-slate-200">
                    {period.ticketCount}
                  </Td>
                  <Td>
                    <div className="flex flex-wrap items-center gap-2">
                      {!period.isCurrent ? (
                        <Button
                          size="sm"
                          variant="success"
                          loading={setCurrent.isPending}
                          onClick={() => activate(period)}
                        >
                          Set current
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openEdit(period)}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={period.isCurrent || period.ticketCount > 0}
                        title={
                          period.isCurrent
                            ? "Set another period as current first"
                            : period.ticketCount > 0
                              ? "Periods with reports cannot be deleted"
                              : "Delete this period"
                        }
                        onClick={() => setDeleteTarget(period)}
                      >
                        Delete
                      </Button>
                    </div>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? "Edit academic period" : "Add academic period"}
        description="Dates decide the export range. The current period receives every new report."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={createPeriod.isPending || updatePeriod.isPending}
              disabled={
                !academicYear ||
                !startsAt ||
                !endsAt ||
                !yearValid ||
                !datesValid
              }
              onClick={save}
            >
              {editing ? "Save changes" : "Add period"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <FormField
            label="Academic year"
            htmlFor="period-year"
            required
            hint="For example 2026/2027"
            error={
              academicYear && !yearValid
                ? "Use the format 2026/2027."
                : undefined
            }
          >
            <Input
              id="period-year"
              value={academicYear}
              onChange={(event) => setAcademicYear(event.target.value)}
              placeholder="2026/2027"
            />
          </FormField>
          <FormField label="Semester" htmlFor="period-semester" required>
            <Select
              id="period-semester"
              value={semester}
              onChange={(event) =>
                setSemester(event.target.value as SemesterTerm)
              }
            >
              {SEMESTER_TERMS.map((term) => (
                <option key={term} value={term}>
                  {SEMESTER_LABELS[term]}
                </option>
              ))}
            </Select>
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Starts" htmlFor="period-start" required>
              <Input
                id="period-start"
                type="date"
                value={startsAt}
                max={endsAt || undefined}
                onChange={(event) => setStartsAt(event.target.value)}
              />
            </FormField>
            <FormField
              label="Ends"
              htmlFor="period-end"
              required
              error={
                startsAt && endsAt && !datesValid
                  ? "Choose a date after the start."
                  : undefined
              }
            >
              <Input
                id="period-end"
                type="date"
                value={endsAt}
                min={startsAt || undefined}
                onChange={(event) => setEndsAt(event.target.value)}
              />
            </FormField>
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
              checked={isCurrent}
              onChange={(event) => setIsCurrent(event.target.checked)}
            />
            <span>Make this the current period for every user.</span>
          </label>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete this period?"
        description="This cannot be undone."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deletePeriod.isPending}
              onClick={() => deleteTarget && remove(deleteTarget)}
            >
              Delete period
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {deleteTarget?.label} has no reports attached, so it can be removed
          safely.
        </p>
      </Dialog>
    </div>
  );
}

const EXPORT_DATASETS = [
  {
    value: "tickets",
    label: "Tickets",
    description: "Every report with its status, priority, department and dates.",
    icon: ClipboardList,
    accent: "from-indigo-500 to-blue-500",
  },
  {
    value: "analytics",
    label: "Analytics",
    description: "Volume by department and status for the chosen range.",
    icon: BarChart3,
    accent: "from-emerald-500 to-teal-500",
  },
  {
    value: "notifications",
    label: "Notifications",
    description: "What was emailed, to which address and whether it was delivered.",
    icon: Bell,
    accent: "from-amber-500 to-orange-500",
  },
  {
    value: "audit",
    label: "Audit trail",
    description: "Every privileged action with its actor and target.",
    icon: ScrollText,
    accent: "from-violet-500 to-purple-500",
  },
] as const;

type ExportType = (typeof EXPORT_DATASETS)[number]["value"];
type ExportFormat = "csv" | "json";

const EXPORT_FORMATS = [
  { value: "csv", label: "CSV", hint: "Spreadsheets", icon: Table2 },
  { value: "json", label: "JSON", hint: "Developers", icon: Braces },
] as const;

export function AdminReportsPage() {
  const toast = useToast();
  const departments = useDepartments();
  const periods = useAcademicPeriods();
  const [type, setType] = useState<ExportType>("tickets");
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [departmentId, setDepartmentId] = useState("");
  const [periodId, setPeriodId] = useState("");
  const [running, setRunning] = useState(false);

  const dataset = EXPORT_DATASETS.find((entry) => entry.value === type)!;
  const departmentLabel =
    departments.data?.items.find((department) => department.id === departmentId)?.name ??
    "All departments";
  const periodLabel =
    periods.data?.items.find((period) => period.id === periodId)?.label ?? "All periods";

  const runExport = async () => {
    if (running) return;
    setRunning(true);
    try {
      const params = new URLSearchParams({ type, format });
      if (departmentId) params.set("departmentId", departmentId);
      if (periodId) params.set("academicPeriodId", periodId);
      const payload = await api.get<{
        csv?: string;
        rows?: Record<string, unknown>[];
      }>(`/api/v1/admin/reports?${params.toString()}`);

      const isJson = format === "json";
      const rows = payload.rows ?? [];
      const content = isJson ? JSON.stringify(rows, null, 2) : (payload.csv ?? toCsv(rows));
      downloadFile(
        content,
        `campus-resolve-${type}-${new Date().toISOString().slice(0, 10)}.${format}`,
        isJson ? "application/json" : "text/csv",
      );
      toast.push({
        tone: "success",
        title: "Export downloaded",
        description: isJson
          ? `${rows.length} record(s) saved as JSON.`
          : "Saved as a CSV file, ready for a spreadsheet.",
      });
    } catch (error) {
      toast.push({
        tone: "error",
        title: "Export failed",
        description: errorMessage(error),
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="relative overflow-hidden rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-violet-50 p-5 shadow-sm sm:p-6 dark:border-indigo-500/20 dark:from-indigo-500/10 dark:via-slate-900 dark:to-violet-500/10">
        <div
          className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-indigo-200/40 blur-3xl dark:bg-indigo-500/10"
          aria-hidden
        />
        <div className="relative flex items-start gap-3">
          <span className="rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 p-2.5 text-white shadow-lg shadow-indigo-500/25">
            <FileDown className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Reports &amp; exports
            </h1>
            <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-300">
              Download institutional records as CSV or JSON. Exports contain
              ticket metadata only - student contact details are never included.
            </p>
          </div>
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <SettingsSection
            icon={ClipboardList}
            title="1. Choose what to export"
            description="Each dataset is scoped to your administrative permissions."
          >
            <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Export dataset">
              {EXPORT_DATASETS.map((entry) => {
                const selected = entry.value === type;
                const Icon = entry.icon;
                return (
                  <button
                    key={entry.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setType(entry.value)}
                    className={cn(
                      "group relative overflow-hidden rounded-xl border p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500",
                      selected
                        ? "border-indigo-400 bg-indigo-50/60 ring-1 ring-indigo-300 dark:border-indigo-500 dark:bg-indigo-500/10 dark:ring-indigo-500/40"
                        : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={cn(
                          "rounded-lg bg-gradient-to-br p-2 text-white shadow-sm",
                          entry.accent,
                        )}
                      >
                        <Icon className="h-4 w-4" aria-hidden />
                      </span>
                      {selected ? (
                        <CheckCircle2
                          className="h-4 w-4 text-indigo-600 dark:text-indigo-400"
                          aria-hidden
                        />
                      ) : null}
                    </div>
                    <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                      {entry.label}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {entry.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </SettingsSection>

          <SettingsSection
            icon={Settings}
            title="2. Refine the export"
            description="Optional filters narrow the records without changing the columns."
          >
            <div>
              <p className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                File format
              </p>
              <div
                className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
                role="group"
                aria-label="Export format"
              >
                {EXPORT_FORMATS.map((option) => {
                  const selected = format === option.value;
                  const Icon = option.icon;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setFormat(option.value)}
                      className={cn(
                        "flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-all duration-150",
                        selected
                          ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
                          : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200",
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden />
                      {option.label}
                      <span className="hidden text-[11px] font-normal text-slate-400 sm:inline">
                        {option.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label="Department"
                htmlFor="export-department"
                hint="Narrows the export to one office."
              >
                <Select
                  id="export-department"
                  value={departmentId}
                  onChange={(event) => setDepartmentId(event.target.value)}
                >
                  <option value="">All departments</option>
                  {(departments.data?.items ?? []).map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField
                label="Academic period"
                htmlFor="export-period"
                hint="A period export covers its full date range."
              >
                <Select
                  id="export-period"
                  value={periodId}
                  onChange={(event) => setPeriodId(event.target.value)}
                >
                  <option value="">All periods</option>
                  {(periods.data?.items ?? []).map((period) => (
                    <option key={period.id} value={period.id}>
                      {period.label}
                      {period.isCurrent ? " (current)" : ""}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
          </SettingsSection>

          <div className="sticky bottom-4 z-10">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/90 px-4 py-3 shadow-lg shadow-slate-900/5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {dataset.label}
                </span>
                <span className="text-slate-400"> · </span>
                {format.toUpperCase()}
                <span className="text-slate-400"> · </span>
                {departmentLabel}
                <span className="text-slate-400"> · </span>
                {periodLabel}
              </p>
              <Button
                onClick={() => void runExport()}
                loading={running}
                icon={<Download className="h-4 w-4" />}
              >
                Generate export
              </Button>
            </div>
          </div>
        </div>

        <aside className="space-y-6">
          <Card>
            <CardHeader
              title="What's included"
              description="Exports are privacy-reviewed before they leave the system."
            />
            <CardBody className="space-y-3">
              <SideNote icon={ShieldCheck}>
                Ticket metadata only: reference, status, priority, department and
                timestamps.
              </SideNote>
              <SideNote icon={FileText}>
                Student names, emails, phone numbers and message bodies are never
                exported.
              </SideNote>
              <SideNote icon={CheckCircle2}>
                The student ID column is included because the institution needs
                it for reporting.
              </SideNote>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Tips" />
            <CardBody className="space-y-3">
              <SideNote icon={Table2}>
                CSV opens directly in Excel, Google Sheets and most BI tools.
              </SideNote>
              <SideNote icon={Braces}>
                JSON keeps the exact field names and is best for scripts.
              </SideNote>
              <SideNote icon={Download}>
                Your browser downloads the file; large exports may take a
                moment.
              </SideNote>
            </CardBody>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]!);
  const escape = (value: unknown): string => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [
    headers.join(","),
    ...rows.map((row) =>
      headers.map((header) => escape(row[header])).join(","),
    ),
  ].join("\n");
}

function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8;` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function AdminSettingsPage() {
  const settings = useSettings();

  if (settings.isLoading) return <LoadingState label="Loading settings…" />;
  if (settings.isError)
    return <ErrorState description={errorMessage(settings.error)} />;

  return (
    <SettingsWorkspace
      current={settings.data?.settings ?? {}}
      onSaved={() => void settings.refetch()}
    />
  );
}

type SettingsSnapshot = Record<string, unknown> & {
  institutionName?: string;
  supportEmail?: string;
  remindersPaused?: boolean;
  allowStudentOfficerSelection?: boolean;
};

/**
 * The settings form. Values are edited locally and only leave the browser
 * when the administrator saves them, so a half-finished change is never
 * applied to the platform by accident.
 */
function SettingsWorkspace({
  current,
  onSaved,
}: {
  current: SettingsSnapshot;
  onSaved: () => void;
}) {
  const toast = useToast();
  const initial = useMemo(
    () => ({
      institutionName: String(current.institutionName ?? ""),
      supportEmail: String(current.supportEmail ?? ""),
      remindersPaused: Boolean(current.remindersPaused),
      allowOfficerSelection: current.allowStudentOfficerSelection !== false,
    }),
    [current],
  );
  const [institutionName, setInstitutionName] = useState(
    initial.institutionName,
  );
  const [supportEmail, setSupportEmail] = useState(initial.supportEmail);
  const [remindersPaused, setRemindersPaused] = useState(
    initial.remindersPaused,
  );
  const [allowOfficerSelection, setAllowOfficerSelection] = useState(
    initial.allowOfficerSelection,
  );

  const nameValid = institutionName.trim().length >= 2;
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail.trim());
  const dirty =
    institutionName !== initial.institutionName ||
    supportEmail !== initial.supportEmail ||
    remindersPaused !== initial.remindersPaused ||
    allowOfficerSelection !== initial.allowOfficerSelection;

  const save = useMutation({
    mutationFn: () =>
      api.patch("/api/v1/admin/settings", {
        institutionName: institutionName.trim(),
        supportEmail: supportEmail.trim(),
        remindersPaused,
        allowStudentOfficerSelection: allowOfficerSelection,
      }),
    onSuccess: () => {
      toast.push({
        tone: "success",
        title: "Settings saved",
        description: "The changes apply immediately across the platform.",
      });
      onSaved();
    },
    onError: (error) => {
      toast.push({
        tone: "error",
        title: "Save failed",
        description: errorMessage(error),
      });
    },
  });

  const discard = () => {
    setInstitutionName(initial.institutionName);
    setSupportEmail(initial.supportEmail);
    setRemindersPaused(initial.remindersPaused);
    setAllowOfficerSelection(initial.allowOfficerSelection);
  };

  return (
    <div className="space-y-6 pb-2">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 p-2.5 text-white shadow-lg shadow-indigo-500/25">
            <Settings className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              System settings
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Institution-wide defaults for identity, reminders and the student
              experience.
            </p>
          </div>
        </div>
        <Badge tone={dirty ? "warning" : "success"}>
          {dirty ? "Unsaved changes" : "Up to date"}
        </Badge>
      </header>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <SettingsSection
            icon={Building2}
            title="Institution identity"
            description="Shown in emails, the sign-in pages and the page footer."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label="Institution name"
                htmlFor="setting-name"
                required
                error={
                  institutionName.length > 0 && !nameValid
                    ? "Use at least 2 characters."
                    : undefined
                }
              >
                <Input
                  id="setting-name"
                  value={institutionName}
                  onChange={(event) => setInstitutionName(event.target.value)}
                  placeholder="Ghana Communication Technology University"
                />
              </FormField>
              <FormField
                label="Support email"
                htmlFor="setting-support"
                required
                error={
                  supportEmail.length > 0 && !emailValid
                    ? "Enter a valid email address."
                    : undefined
                }
                hint="Students are told to write here when they need help."
              >
                <Input
                  id="setting-support"
                  type="email"
                  value={supportEmail}
                  onChange={(event) => setSupportEmail(event.target.value)}
                  placeholder="support@example.edu.gh"
                />
              </FormField>
            </div>
          </SettingsSection>

          <SettingsSection
            icon={BellRing}
            title="Reminders & notifications"
            description="Controls the automatic mail the system sends to staff."
          >
            <ToggleRow
              id="setting-pause-reminders"
              label="Pause reminders and escalation emails"
              description="Reports keep their state, but no reminder is sent until this is turned off."
              checked={remindersPaused}
              onChange={setRemindersPaused}
              activeTone="warning"
            />
          </SettingsSection>

          <SettingsSection
            icon={GraduationCap}
            title="Student experience"
            description="What students can do when they file a report."
          >
            <ToggleRow
              id="setting-officer-selection"
              label="Allow students to nominate a responsible officer"
              description="The department still decides who handles the report, but the request is visible to them."
              checked={allowOfficerSelection}
              onChange={setAllowOfficerSelection}
            />
          </SettingsSection>
        </div>

        <aside className="space-y-6">
          <Card>
            <CardHeader
              title="Good to know"
              description="A few things these settings affect."
            />
            <CardBody className="space-y-3">
              <SideNote icon={Mail}>
                The support address is printed in every notification email.
              </SideNote>
              <SideNote icon={BellRing}>
                Pausing reminders does not stop ticket updates or student
                replies.
              </SideNote>
              <SideNote icon={CheckCircle2}>
                Changes apply immediately, without a restart.
              </SideNote>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Current configuration"
              description="Read-only snapshot of the stored values."
            />
            <CardBody>
              <dl className="space-y-2 text-sm">
                {Object.entries(current)
                  .filter(([, value]) => value !== undefined)
                  .map(([key, value]) => (
                    <div
                      key={key}
                      className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2 last:border-0 dark:border-slate-800"
                    >
                      <dt className="text-slate-500 dark:text-slate-400">
                        {humanizeSettingKey(key)}
                      </dt>
                      <dd className="max-w-[60%] break-words text-right font-medium text-slate-800 dark:text-slate-200">
                        {typeof value === "boolean" ? (
                          <Badge tone={value ? "success" : "default"}>
                            {value ? "On" : "Off"}
                          </Badge>
                        ) : (
                          formatSettingValue(value)
                        )}
                      </dd>
                    </div>
                  ))}
              </dl>
            </CardBody>
          </Card>
        </aside>
      </div>

      <div className="sticky bottom-4 z-10">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/90 px-4 py-3 shadow-lg shadow-slate-900/5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {dirty
              ? "You have unsaved changes."
              : "Everything is saved and in effect."}
          </p>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              disabled={!dirty || save.isPending}
              onClick={discard}
            >
              Discard
            </Button>
            <Button
              disabled={!dirty || !nameValid || !emailValid}
              loading={save.isPending}
              onClick={() => save.mutate()}
              icon={<Save className="h-4 w-4" />}
            >
              Save changes
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SettingsSection({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: typeof Settings;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <header className="flex items-start gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <span className="rounded-lg bg-indigo-50 p-2 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {title}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {description}
          </p>
        </div>
      </header>
      <div className="space-y-4 px-5 py-4">{children}</div>
    </section>
  );
}

function ToggleRow({
  id,
  label,
  description,
  checked,
  onChange,
  activeTone = "primary",
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  activeTone?: "primary" | "warning";
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3.5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-slate-700">
      <div className="min-w-0">
        <p
          id={`${id}-label`}
          className="text-sm font-medium text-slate-800 dark:text-slate-100"
        >
          {label}
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {description}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        id={id}
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500",
          checked
            ? activeTone === "warning"
              ? "bg-amber-500"
              : "bg-indigo-600"
            : "bg-slate-300 dark:bg-slate-700",
        )}
      >
        <span
          className={cn(
            "inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-200",
            checked ? "translate-x-[22px]" : "translate-x-0.5",
          )}
        />
      </button>
    </div>
  );
}

function SideNote({
  icon: Icon,
  children,
}: {
  icon: typeof Settings;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5 text-sm text-slate-600 dark:text-slate-300">
      <Icon
        className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500 dark:text-indigo-400"
        aria-hidden
      />
      <span>{children}</span>
    </div>
  );
}

function humanizeSettingKey(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function formatSettingValue(value: unknown): string {
  if (value === null || value === undefined) return "Not set";
  if (Array.isArray(value))
    return value.length === 0 ? "None" : value.join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function AdminHomeRedirect() {
  return <Navigate to="/admin/dashboard" replace />;
}
