import { useState, type CSSProperties } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Eye,
  Globe2,
  LayoutTemplate,
  RefreshCw,
  TrendingUp,
  UserPlus,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  LoadingState,
  Table,
  Td,
  Th,
  Tr,
} from '../../components/ui';
import { formatDateTime } from '../../lib/format';
import { useTheme } from '../../lib/theme';
import { errorMessage, useVisitorAnalytics } from '../tickets/api';
import type { VisitorAnalytics, VisitorGranularity } from '../../types';

const GRANULARITIES: Array<{ value: VisitorGranularity; label: string }> = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
];

const SERIES_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#f43f5e', '#0ea5e9', '#8b5cf6', '#14b8a6', '#f97316'];

/** Chart chrome follows the light/dark theme, like the other dashboards. */
function useChartTheme() {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const grid = dark ? '#1e293b' : '#e2e8f0';
  const axis = dark ? '#94a3b8' : '#64748b';
  const tooltip: CSSProperties = {
    backgroundColor: dark ? '#0f172a' : '#ffffff',
    border: `1px solid ${grid}`,
    borderRadius: 8,
    boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)',
    color: dark ? '#e2e8f0' : '#0f172a',
    fontSize: 12,
  };
  return { grid, axis, tooltip, label: dark ? '#e2e8f0' : '#0f172a' };
}

/**
 * Visitor traffic for administrators: headline totals, the traffic trend and
 * a visual breakdown of pages, countries and referrers, plus the latest hits.
 */
export function AdminVisitorsPage() {
  const [granularity, setGranularity] = useState<VisitorGranularity>('month');
  const analytics = useVisitorAnalytics(granularity);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Visitors
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Page views and unique visitors across the whole platform. A new
            visitor also triggers an email alert, and a recap is sent every
            month.
          </p>
        </div>
        <Button
          variant="secondary"
          loading={analytics.isFetching}
          onClick={() => void analytics.refetch()}
          icon={<RefreshCw className="h-4 w-4" />}
        >
          Refresh
        </Button>
      </header>

      {analytics.isLoading ? (
        <LoadingState label="Loading visitor analytics…" />
      ) : analytics.isError ? (
        <ErrorState description={errorMessage(analytics.error)} />
      ) : (
        <VisitorAnalyticsBody
          data={analytics.data!.analytics}
          granularity={granularity}
          onGranularityChange={setGranularity}
        />
      )}
    </div>
  );
}

function VisitorAnalyticsBody({
  data,
  granularity,
  onGranularityChange,
}: {
  data: VisitorAnalytics;
  granularity: VisitorGranularity;
  onGranularityChange: (value: VisitorGranularity) => void;
}) {
  const chart = useChartTheme();

  const summaryCards = [
    {
      label: 'Total visits',
      value: data.summary.totalVisits,
      hint: 'All page views ever recorded',
      icon: Eye,
    },
    {
      label: 'Unique visitors',
      value: data.summary.uniqueVisitors,
      hint: 'Distinct browsers or devices',
      icon: UserPlus,
    },
    {
      label: 'Today',
      value: data.summary.today,
      hint: 'Page views since midnight UTC',
      icon: LayoutTemplate,
    },
    {
      label: 'This week',
      value: data.summary.thisWeek,
      hint: 'Since Monday',
      icon: LayoutTemplate,
    },
    {
      label: 'This month',
      value: data.summary.thisMonth,
      hint: `${data.summary.uniqueThisMonth} unique this month`,
      icon: TrendingUp,
    },
    {
      label: 'This year',
      value: data.summary.thisYear,
      hint: 'Since 1 January',
      icon: Globe2,
    },
  ];

  const hasActivity = data.series.some(
    (point) => point.visits > 0 || point.uniqueVisitors > 0,
  );

  const peak = data.series.reduce(
    (best, point) => (point.visits > best.visits ? point : best),
    data.series[0] ?? { label: '–', visits: 0, uniqueVisitors: 0 },
  );
  const average =
    data.series.length === 0
      ? 0
      : Math.round(
          (data.series.reduce((total, point) => total + point.visits, 0) /
            data.series.length) *
            10,
        ) / 10;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {summaryCards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <card.icon className="h-4 w-4 text-indigo-500" aria-hidden />
              {card.label}
            </span>
            <span className="mt-2 block text-2xl font-semibold tabular-nums tracking-tight text-slate-900 dark:text-white">
              {card.value.toLocaleString()}
            </span>
            <span className="mt-0.5 block text-[11px] text-slate-400 dark:text-slate-500">
              {card.hint}
            </span>
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Traffic over time"
            description={
              hasActivity
                ? `Peak ${peak.visits} visits in ${peak.label} · ${average} on average per bucket`
                : 'Page views and unique visitors per bucket, in UTC.'
            }
            action={
              <div
                className="flex flex-wrap items-center gap-1"
                role="group"
                aria-label="Group visits by"
              >
                {GRANULARITIES.map((option) => (
                  <Button
                    key={option.value}
                    size="sm"
                    variant={
                      granularity === option.value ? 'subtle' : 'secondary'
                    }
                    onClick={() => onGranularityChange(option.value)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            }
          />
          <CardBody>
            {!hasActivity ? (
              <div className="flex h-[280px] items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                No visits recorded in this range yet.
              </div>
            ) : (
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={data.series}
                    margin={{ top: 8, right: 12, bottom: 0, left: -8 }}
                  >
                    <defs>
                      <linearGradient id="visitsGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#6366f1" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="uniqueGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke={chart.grid} strokeDasharray="4 4" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: chart.axis, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={16}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: chart.axis, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={36}
                    />
                    <Tooltip
                      contentStyle={chart.tooltip}
                      labelStyle={{ color: chart.label, fontWeight: 600 }}
                      formatter={(value, name) => [
                        Number(value).toLocaleString(),
                        String(name),
                      ]}
                    />
                    <Legend
                      iconType="circle"
                      wrapperStyle={{ fontSize: 12, color: chart.axis, paddingTop: 8 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="visits"
                      name="Visits"
                      stroke="#6366f1"
                      strokeWidth={2}
                      fill="url(#visitsGradient)"
                      activeDot={{ r: 4 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="uniqueVisitors"
                      name="Unique visitors"
                      stroke="#10b981"
                      strokeWidth={2}
                      fill="url(#uniqueGradient)"
                      activeDot={{ r: 4 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardBody>
        </Card>

        <Card className="flex flex-col">
          <CardHeader
            title="Where visitors come from"
            description="Page views by country, when the proxy reports one."
          />
          {data.topCountries.length === 0 ? (
            <EmptyState title="No location data yet" />
          ) : (
            <CardBody className="flex flex-1 flex-col">
              <CountryDonut data={data.topCountries} />
            </CardBody>
          )}
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Most visited pages"
            description="The pages people open the most, across all time."
          />
          {data.topPages.length === 0 ? (
            <EmptyState title="No pages yet" />
          ) : (
            <CardBody>
              <div style={{ height: Math.max(180, data.topPages.length * 38) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.topPages}
                    layout="vertical"
                    margin={{ top: 0, right: 24, bottom: 0, left: 0 }}
                    barCategoryGap={8}
                  >
                    <CartesianGrid stroke={chart.grid} strokeDasharray="4 4" horizontal={false} />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fill: chart.axis, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="path"
                      width={150}
                      tick={{ fill: chart.axis, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: chart.grid, opacity: 0.4 }}
                      contentStyle={chart.tooltip}
                      labelStyle={{ color: chart.label, fontWeight: 600 }}
                      formatter={(value) => [Number(value).toLocaleString(), 'Visits']}
                    />
                    <Bar dataKey="visits" name="Visits" radius={[0, 4, 4, 0]} barSize={16}>
                      {data.topPages.map((entry, index) => (
                        <Cell
                          key={entry.path}
                          fill={SERIES_COLORS[index % SERIES_COLORS.length]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardBody>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Referrers"
            description="Where people clicked through from."
          />
          {data.topReferrers.length === 0 ? (
            <EmptyState title="No external referrers yet" />
          ) : (
            <CardBody className="space-y-2.5">
              {data.topReferrers.map((entry, index) => (
                <RankRow
                  key={entry.referrer}
                  label={entry.referrer}
                  value={entry.visits}
                  max={data.topReferrers[0]?.visits ?? 1}
                  color={SERIES_COLORS[index % SERIES_COLORS.length]}
                />
              ))}
            </CardBody>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Latest visits"
          description="The most recent 25 page views with the address they came from."
        />
        {data.recent.length === 0 ? (
          <EmptyState
            title="No visits recorded"
            description="Open the site in a browser and the first visit appears here."
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Page</Th>
                <Th>IP address</Th>
                <Th>Country</Th>
                <Th>Browser</Th>
                <Th>Visitor</Th>
              </tr>
            </thead>
            <tbody>
              {data.recent.map((visit) => (
                <Tr key={visit.id}>
                  <Td className="whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">
                    {formatDateTime(visit.createdAt)}
                  </Td>
                  <Td className="max-w-[14rem] truncate font-mono text-xs text-slate-700 dark:text-slate-300">
                    {visit.path}
                  </Td>
                  <Td className="font-mono text-xs text-slate-600 dark:text-slate-400">
                    {visit.ipAddress}
                  </Td>
                  <Td className="text-xs text-slate-600 dark:text-slate-400">
                    {visit.country ?? 'Unknown'}
                  </Td>
                  <Td className="max-w-[16rem] truncate text-xs text-slate-500 dark:text-slate-400">
                    <span title={visit.userAgent ?? undefined}>
                      {visit.userAgent ?? 'Unknown'}
                    </span>
                  </Td>
                  <Td>
                    <Badge>
                      {visit.visitor.visitCount === 1
                        ? 'First visit'
                        : `${visit.visitor.visitCount} views`}
                    </Badge>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

function CountryDonut({
  data,
}: {
  data: VisitorAnalytics['topCountries'];
}) {
  const chart = useChartTheme();
  const total = data.reduce((sum, entry) => sum + entry.visits, 0);

  return (
    <>
      <div className="relative h-[200px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="visits"
              nameKey="country"
              innerRadius="58%"
              outerRadius="86%"
              paddingAngle={2}
              stroke="none"
            >
              {data.map((entry, index) => (
                <Cell
                  key={entry.country}
                  fill={SERIES_COLORS[index % SERIES_COLORS.length]}
                />
              ))}
            </Pie>
            <Tooltip
              contentStyle={chart.tooltip}
              labelStyle={{ color: chart.label, fontWeight: 600 }}
              formatter={(value, name) => [Number(value).toLocaleString(), String(name)]}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {total.toLocaleString()}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">visits</span>
        </div>
      </div>
      <ul className="mt-3 grid gap-1.5">
        {data.map((entry, index) => (
          <li key={entry.country} className="flex items-center gap-2 text-xs">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length] }}
            />
            <span className="flex-1 truncate text-slate-600 dark:text-slate-300">
              {entry.country}
            </span>
            <span className="font-medium tabular-nums text-slate-900 dark:text-white">
              {entry.visits.toLocaleString()}
            </span>
            <span className="w-10 text-right tabular-nums text-slate-400 dark:text-slate-500">
              {total === 0 ? '0%' : `${Math.round((entry.visits / total) * 100)}%`}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function RankRow({
  label,
  value,
  max,
  color = '#6366f1',
}: {
  label: string;
  value: number;
  max: number;
  color?: string;
}) {
  const width = max === 0 ? 0 : Math.max(4, Math.round((value / max) * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="truncate text-slate-600 dark:text-slate-300" title={label}>
          {label}
        </span>
        <span className="shrink-0 font-medium tabular-nums text-slate-900 dark:text-white">
          {value.toLocaleString()}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className="h-full rounded-full"
          style={{ width: `${width}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}
