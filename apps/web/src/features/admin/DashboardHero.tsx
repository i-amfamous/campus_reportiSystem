import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import type { SystemDashboard } from "../../types";

/**
 * Animates a number from zero to its target. Respects the reduced-motion
 * preference so the dashboard stays calm for users who ask for it.
 */
function useCountUp(target: number, duration = 700): number {
  const [value, setValue] = useState(target);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      setValue(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - (1 - progress) ** 3;
      setValue(Math.round(target * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
}

function greetingFor(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

interface HeroKpi {
  label: string;
  value: string;
  hint: string;
  to: string;
  progress?: number;
}

function HeroKpiCard({ kpi, index }: { kpi: HeroKpi; index: number }) {
  const numeric = Number(kpi.value.replace(/[^0-9.]/g, ""));
  const animated = useCountUp(Number.isFinite(numeric) ? numeric : 0);
  const display =
    Number.isFinite(numeric) && numeric > 0
      ? kpi.value.replace(/[0-9]+/, String(animated))
      : kpi.value;

  return (
    <Link
      to={kpi.to}
      style={{ animationDelay: `${index * 60}ms` }}
      className="group animate-fade-in rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm transition duration-200 hover:-translate-y-0.5 hover:border-white/30 hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
    >
      <span className="flex items-center justify-between gap-2 text-[11px] font-medium tracking-wide text-white/70">
        {kpi.label}
        <ArrowUpRight
          className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100"
          aria-hidden
        />
      </span>
      <span className="mt-1.5 block text-2xl font-semibold tabular-nums tracking-tight text-white sm:text-3xl">
        {display}
      </span>
      {kpi.progress !== undefined ? (
        <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-white/20">
          <span
            className="block h-full rounded-full bg-white transition-[width] duration-700 ease-out"
            style={{ width: `${Math.min(Math.max(kpi.progress, 0), 100)}%` }}
          />
        </span>
      ) : null}
      <span className="mt-1.5 block text-[11px] leading-snug text-white/60">
        {kpi.hint}
      </span>
    </Link>
  );
}

export function DashboardHero({
  fullName,
  totals,
  officeCount,
  periodLabel,
  updatedLabel,
  controls,
}: {
  fullName: string;
  totals: SystemDashboard["totals"];
  officeCount: number;
  periodLabel: string | null;
  updatedLabel: string | null;
  controls: ReactNode;
}) {
  const now = useMemo(() => new Date(), []);
  const firstName = fullName.trim().split(/\s+/)[0] ?? fullName;
  const dateLabel = now.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const kpis: HeroKpi[] = [
    {
      label: "Total reports",
      value: String(totals.total),
      hint: `${officeCount} ${officeCount === 1 ? "office" : "offices"} connected`,
      to: "/staff/queue",
    },
    {
      label: "Open now",
      value: String(totals.open),
      hint: `${totals.unassigned} waiting for an owner`,
      to: "/staff/queue?scope=open",
    },
    {
      label: "Resolved or closed",
      value: String(totals.resolved),
      hint: `${Math.round(totals.resolutionRate)}% resolution rate`,
      to: "/staff/queue?scope=resolved",
    },
    {
      label: "Resolution rate",
      value: `${Math.round(totals.resolutionRate)}%`,
      hint: `${Math.max(totals.total - totals.resolved, 0)} still in the system`,
      to: "/staff/queue?scope=resolved",
      progress: totals.resolutionRate,
    },
  ];

  return (
    <section
      aria-label="Dashboard overview"
      className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-800 via-brand-600 to-indigo-600 p-5 text-white shadow-lift sm:p-7"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -right-24 -top-28 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-72 w-72 rounded-full bg-indigo-300/20 blur-3xl" />
        <div className="absolute right-1/3 top-0 h-40 w-40 rounded-full bg-brand-300/20 blur-2xl" />
      </div>

      <div className="relative flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-white/60">
            {dateLabel}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            {greetingFor(now.getHours())}, {firstName}.
          </h1>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-white/75">
            {totals.total} reports across {officeCount}{" "}
            {officeCount === 1 ? "office" : "offices"}
            {periodLabel ? ` in ${periodLabel}` : " across all periods"}.
            {updatedLabel ? ` Updated at ${updatedLabel}.` : ""}
          </p>
          <div className="mt-2.5 flex items-center gap-2 text-[11px] text-white/60">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-70" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            Live operations data
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {controls}
        </div>
      </div>

      <div className="relative mt-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {kpis.map((kpi, index) => (
          <HeroKpiCard key={kpi.label} kpi={kpi} index={index} />
        ))}
      </div>
    </section>
  );
}
