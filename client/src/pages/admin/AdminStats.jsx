import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Clock,
  Download,
  IndianRupee,
  Leaf,
  Package,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import {
  buildAdminStatsCsv,
  computeAdminStats,
  fetchAdminAnalyticsSource,
  TIME_RANGES,
} from '../../utils/adminStats';
import { formatTimestamp } from '../../firebase/firestoreHelpers';
import StatusBadge from '../../components/common/StatusBadge';
import SpotlightCard from '../../components/motion/SpotlightCard';
import { GlassNavGroup, GlassNavItem } from '../../components/motion/GlassNavGroup';
import Magnetic from '../../components/motion/Magnetic';
import { useIsland } from '../../components/motion/IslandContext';

const CATEGORY_COLORS = [
  '#065F46',
  '#10B981',
  '#0EA5E9',
  '#6366F1',
  '#F59E0B',
  '#14B8A6',
  '#64748B',
];

const CHART_TABS = [
  {
    id: 'activity',
    label: 'Circular Activity Over Time',
    subtitle:
      'Donations submitted vs. refurbished units vs. marketplace orders',
    Icon: TrendingUp,
  },
  {
    id: 'category',
    label: 'E-Waste Share by Category',
    subtitle: 'Device category mix and estimated diverted mass (kg)',
    Icon: Package,
  },
  {
    id: 'pipeline',
    label: 'Donation Pipeline Distribution',
    subtitle:
      'Current counts across Pending, Accepted, Picked Up, Refurbished & Recycled',
    Icon: Activity,
  },
  {
    id: 'ngos',
    label: 'Top Performing NGOs',
    subtitle: 'Pickups claimed vs. devices successfully refurbished',
    Icon: ShieldCheck,
  },
];

const OPS_TABS = [
  { id: 'ongoing', label: 'Ongoing Donations' },
  { id: 'audits', label: 'Recent Refurbishment Audits' },
  { id: 'orders', label: 'Recent Orders' },
];

function EmptyChartState({ icon: Icon, title, subtitle }) {
  return (
    <div className="flex h-72 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
      <Icon className="h-8 w-8 text-slate-400" />
      <p className="mt-2.5 text-sm font-bold text-slate-800">{title}</p>
      <p className="mt-1 max-w-xs text-xs text-slate-500">{subtitle}</p>
    </div>
  );
}

export default function AdminStats() {
  const { notify } = useIsland();
  const [source, setSource] = useState(null);
  const [range, setRange] = useState('30D');
  const [chartTab, setChartTab] = useState('activity');
  const [opsTab, setOpsTab] = useState('ongoing');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');

    try {
      const data = await fetchAdminAnalyticsSource();
      setSource(data);
      if (isRefresh) {
        notify({
          title: 'Analytics refreshed',
          subtitle: 'Live Firestore metrics recalculated.',
          type: 'info',
        });
      }
    } catch (err) {
      console.error('[AdminStats] Load error:', err);
      setError(
        err.message || 'Failed to load analytics data from Cloud Firestore.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics(false);
  }, [loadAnalytics]);

  const stats = useMemo(() => computeAdminStats(source, range), [source, range]);

  const handleExportCsv = () => {
    const csv = buildAdminStatsCsv(stats);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ecoloop-admin-stats-${range.toLowerCase()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const activeChartMeta =
    CHART_TABS.find((t) => t.id === chartTab) || CHART_TABS[0];

  const formatTurnaround = (hrs) => {
    if (hrs === null || hrs === undefined) return 'N/A';
    if (hrs < 24) return `${hrs}h`;
    return `${(hrs / 24).toFixed(1)}d`;
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header Controls */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:flex-row lg:items-center">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-eco-emerald">
            <BarChart3 className="h-3.5 w-3.5" />
            EcoLoop Circular Analytics
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Platform Statistics &amp; Operations
          </h1>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            Live Firestore metrics across e-waste collection, NGO refurbishment
            turnaround, and reuse marketplace performance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Time Range Pills */}
          <GlassNavGroup
            hoverLayoutId="stats-range-hover"
            activeLayoutId="stats-range-active"
            variant="light"
            className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1"
          >
            {TIME_RANGES.map((item) => (
              <GlassNavItem
                key={item.id}
                id={item.id}
                isActive={range === item.id}
                roundedClass="rounded-lg"
              >
                <button
                  type="button"
                  onClick={() => setRange(item.id)}
                  className={`px-3 py-1.5 text-xs font-bold transition-colors ${
                    range === item.id
                      ? 'text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              </GlassNavItem>
            ))}
          </GlassNavGroup>

          <Magnetic maxOffset={5}>
            <button
              type="button"
              onClick={() => loadAnalytics(true)}
              disabled={loading || refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              Refresh Data
            </button>
          </Magnetic>

          <Magnetic maxOffset={5}>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-eco-emerald px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV Summary
            </button>
          </Magnetic>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div>
              <p className="font-bold">Unable to load platform analytics</p>
              <p className="text-xs text-red-700">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => loadAnalytics(true)}
            className="inline-flex items-center gap-1.5 self-start rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 sm:self-center"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeletons */}
      {loading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-88 animate-pulse rounded-2xl border border-slate-200 bg-white p-6"
              />
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {/* 1. Total E-Waste Donations */}
            <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Total E-Waste Donations
                </span>
                <Package className="h-5 w-5 text-eco-emerald" />
              </div>
              <p className="mt-3 text-3xl font-extrabold text-slate-900">
                {stats.pipeline.totalDonations}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700">
                  <Activity className="h-3 w-3" />
                  {stats.pipeline.activeCount} active pickups
                </span>
                {stats.pipeline.stalledPickups > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                    <AlertTriangle className="h-3 w-3" />
                    {stats.pipeline.stalledPickups} stalled
                  </span>
                )}
              </div>
            </SpotlightCard>

            {/* 2. Circular Diversion Rate */}
            <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Circular Diversion Rate
                </span>
                <Wrench className="h-5 w-5 text-eco-mint" />
              </div>
              <p className="mt-3 text-3xl font-extrabold text-slate-900">
                {stats.impact.circularDiversionRate}%
              </p>
              <p className="mt-2 text-xs text-slate-500">
                <span className="font-semibold text-emerald-700">
                  {stats.pipeline.refurbished} Refurbished
                </span>{' '}
                vs{' '}
                <span className="font-semibold text-teal-700">
                  {stats.pipeline.recycled} Recycled
                </span>
              </p>
            </SpotlightCard>

            {/* 3. E-Waste Diverted & CO2 Saved */}
            <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  E-Waste Diverted
                </span>
                <Leaf className="h-5 w-5 text-eco-emerald" />
              </div>
              <p className="mt-3 text-3xl font-extrabold text-slate-900">
                {stats.impact.divertedKg}{' '}
                <span className="text-base font-bold text-slate-400">kg</span>
              </p>
              <p className="mt-2 text-xs font-medium text-emerald-700">
                Est. {stats.impact.co2SavedKg} kg CO₂ saved
              </p>
            </SpotlightCard>

            {/* 4. Total Reuse Revenue & Sell-Through */}
            <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Total Reuse Revenue
                </span>
                <IndianRupee className="h-5 w-5 text-eco-emerald" />
              </div>
              <p className="mt-3 text-3xl font-extrabold text-slate-900">
                ₹{stats.marketplace.totalRevenue.toLocaleString('en-IN')}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                <span className="font-semibold text-slate-700">
                  {stats.marketplace.sellThroughRate}%
                </span>{' '}
                sell-through • Avg ₹
                {stats.marketplace.avgOrderValue.toLocaleString('en-IN')}
              </p>
            </SpotlightCard>

            {/* 5. Verified NGOs */}
            <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Verified NGOs
                </span>
                <ShieldCheck className="h-5 w-5 text-eco-mint" />
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <p className="text-3xl font-extrabold text-slate-900">
                  {stats.ngoNetwork.verifiedNgos}
                </p>
                <span className="text-xs text-slate-400">
                  / {stats.ngoNetwork.totalNgos} total
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {stats.ngoNetwork.pendingNgos > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                    <ShieldAlert className="h-3 w-3" />
                    {stats.ngoNetwork.pendingNgos} pending approval
                  </span>
                ) : (
                  <span className="text-xs text-slate-500">
                    Avg pickup: {formatTurnaround(stats.ngoNetwork.avgPickupHours)}
                  </span>
                )}
              </div>
            </SpotlightCard>
          </div>

          {/* Interactive Analytics Charts (Horizontal Tabs) */}
          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 xl:flex-row xl:items-center">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {activeChartMeta.label}
                </h2>
                <p className="text-xs text-slate-500">
                  {activeChartMeta.subtitle}
                </p>
              </div>

              <GlassNavGroup
                hoverLayoutId="stats-chart-hover"
                activeLayoutId="stats-chart-active"
                variant="light"
                className="flex flex-wrap gap-2"
              >
                {CHART_TABS.map(({ id, label, Icon }) => (
                  <GlassNavItem key={id} id={id} isActive={chartTab === id}>
                    <button
                      type="button"
                      onClick={() => setChartTab(id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold transition-colors ${
                        chartTab === id
                          ? 'text-white'
                          : 'rounded-xl border border-slate-200/80 bg-slate-50/70 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{label}</span>
                    </button>
                  </GlassNavItem>
                ))}
              </GlassNavGroup>
            </div>

            <div key={chartTab} className="animate-eco-content mt-6">
              {/* Tab 1: Area Chart — Circular Activity Over Time */}
              {chartTab === 'activity' &&
                (stats.charts.trendSeries.length === 0 ? (
                  <EmptyChartState
                    icon={TrendingUp}
                    title="No timeline activity yet"
                    subtitle="Submit donations or place marketplace orders in this time window to populate the trend chart."
                  />
                ) : (
                  <div className="h-80 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <AreaChart
                        data={stats.charts.trendSeries}
                        margin={{ top: 10, right: 16, left: -10, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient
                            id="ecoDonationsGrad"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="5%"
                              stopColor="#065F46"
                              stopOpacity={0.35}
                            />
                            <stop
                              offset="95%"
                              stopColor="#065F46"
                              stopOpacity={0}
                            />
                          </linearGradient>
                          <linearGradient
                            id="ecoRefurbGrad"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="5%"
                              stopColor="#10B981"
                              stopOpacity={0.35}
                            />
                            <stop
                              offset="95%"
                              stopColor="#10B981"
                              stopOpacity={0}
                            />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis
                          dataKey="date"
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          axisLine={{ stroke: '#CBD5E1' }}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          axisLine={{ stroke: '#CBD5E1' }}
                        />
                        <Tooltip
                          contentStyle={{
                            borderRadius: '12px',
                            borderColor: '#E2E8F0',
                            fontSize: '12px',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Area
                          type="monotone"
                          dataKey="donations"
                          name="Donations"
                          stroke="#065F46"
                          strokeWidth={2}
                          fill="url(#ecoDonationsGrad)"
                        />
                        <Area
                          type="monotone"
                          dataKey="refurbished"
                          name="Refurbished"
                          stroke="#10B981"
                          strokeWidth={2}
                          fill="url(#ecoRefurbGrad)"
                        />
                        <Area
                          type="monotone"
                          dataKey="orders"
                          name="Orders"
                          stroke="#0EA5E9"
                          strokeWidth={2}
                          fillOpacity={0}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ))}

              {/* Tab 2: Donut Chart — E-Waste Share by Category */}
              {chartTab === 'category' &&
                (stats.charts.categoryDistribution.length === 0 ? (
                  <EmptyChartState
                    icon={Package}
                    title="No category data available"
                    subtitle="Category breakdown appears once donations are recorded in the selected window."
                  />
                ) : (
                  <div className="grid items-center gap-6 lg:grid-cols-12">
                    <div className="h-80 w-full min-w-0 lg:col-span-7">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <PieChart>
                          <Pie
                            data={stats.charts.categoryDistribution}
                            dataKey="count"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={64}
                            outerRadius={104}
                            paddingAngle={3}
                          >
                            {stats.charts.categoryDistribution.map(
                              (entry, idx) => (
                                <Cell
                                  key={entry.name}
                                  fill={
                                    CATEGORY_COLORS[idx % CATEGORY_COLORS.length]
                                  }
                                />
                              )
                            )}
                          </Pie>
                          <Tooltip
                            formatter={(value, name, props) => [
                              `${value} units (${props?.payload?.percent ?? 0}% • ${props?.payload?.weightKg ?? 0} kg)`,
                              name,
                            ]}
                            contentStyle={{
                              borderRadius: '12px',
                              borderColor: '#E2E8F0',
                              fontSize: '12px',
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="space-y-2.5 lg:col-span-5">
                      {stats.charts.categoryDistribution.map((cat, idx) => (
                        <div
                          key={cat.name}
                          className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-3 w-3 rounded-full"
                              style={{
                                backgroundColor:
                                  CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
                              }}
                            />
                            <span className="font-semibold text-slate-800">
                              {cat.name}
                            </span>
                          </div>
                          <span className="font-bold text-slate-600">
                            {cat.count} units • {cat.weightKg} kg ({cat.percent}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

              {/* Tab 3: Bar Chart — Donation Pipeline Distribution */}
              {chartTab === 'pipeline' &&
                (stats.pipeline.totalDonations === 0 ? (
                  <EmptyChartState
                    icon={Activity}
                    title="Pipeline is currently empty"
                    subtitle="No e-waste donations were recorded in the selected time range."
                  />
                ) : (
                  <div className="h-80 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart
                        data={stats.charts.pipelineStages}
                        margin={{ top: 10, right: 16, left: -10, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis
                          dataKey="stage"
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          axisLine={{ stroke: '#CBD5E1' }}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          axisLine={{ stroke: '#CBD5E1' }}
                        />
                        <Tooltip
                          contentStyle={{
                            borderRadius: '12px',
                            borderColor: '#E2E8F0',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="count" name="Devices" radius={[8, 8, 0, 0]}>
                          {stats.charts.pipelineStages.map((entry) => (
                            <Cell key={entry.key} fill={entry.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ))}

              {/* Tab 4: Horizontal Bar Chart — Top Performing NGOs */}
              {chartTab === 'ngos' &&
                (stats.charts.ngoLeaderboard.length === 0 ? (
                  <EmptyChartState
                    icon={ShieldCheck}
                    title="No verified NGO activity yet"
                    subtitle="Approve NGOs and claim pickup requests to compare refurbishment throughput."
                  />
                ) : (
                  <div className="h-80 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart
                        layout="vertical"
                        data={stats.charts.ngoLeaderboard}
                        margin={{ top: 6, right: 20, left: 16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis
                          type="number"
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          axisLine={{ stroke: '#CBD5E1' }}
                        />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={140}
                          tick={{ fontSize: 11, fill: '#0F172A' }}
                          axisLine={{ stroke: '#CBD5E1' }}
                        />
                        <Tooltip
                          contentStyle={{
                            borderRadius: '12px',
                            borderColor: '#E2E8F0',
                            fontSize: '12px',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar
                          dataKey="pickupsHandled"
                          name="Pickups Claimed"
                          fill="#065F46"
                          radius={[0, 6, 6, 0]}
                        />
                        <Bar
                          dataKey="refurbished"
                          name="Devices Refurbished"
                          fill="#10B981"
                          radius={[0, 6, 6, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ))}
            </div>
          </section>

          {/* Bottom Section: Ongoing Operations & Live Review Panel */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Ongoing Operations &amp; Live Review
                </h2>
                <p className="text-xs text-slate-500">
                  Monitor stalled pickups (&gt;48h), refurbishment audit logs,
                  and marketplace order fulfillment.
                </p>
              </div>

              <GlassNavGroup
                hoverLayoutId="stats-ops-hover"
                activeLayoutId="stats-ops-active"
                variant="light"
                className="flex flex-wrap gap-2"
              >
                {OPS_TABS.map((t) => {
                  const badgeCount =
                    t.id === 'ongoing'
                      ? stats.operations.ongoingDonations.length
                      : t.id === 'audits'
                      ? stats.operations.recentRefurbishAudits.length
                      : stats.operations.recentOrders.length;

                  return (
                    <GlassNavItem key={t.id} id={t.id} isActive={opsTab === t.id}>
                      <button
                        type="button"
                        onClick={() => setOpsTab(t.id)}
                        className={`px-3.5 py-2 text-xs font-bold transition-colors ${
                          opsTab === t.id
                            ? 'text-white'
                            : 'rounded-xl border border-slate-200/80 bg-slate-50/70 text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t.label} ({badgeCount})
                      </button>
                    </GlassNavItem>
                  );
                })}
              </GlassNavGroup>
            </div>

            {/* Tab 1: Ongoing Donations */}
            {opsTab === 'ongoing' && (
              <div className="mt-4">
                {stats.operations.ongoingDonations.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    No active ongoing donations (`pending`, `accepted`, or
                    `picked_up`) in this window.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                      <thead className="bg-slate-50 font-bold uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Device</th>
                          <th className="px-4 py-3">Donor</th>
                          <th className="px-4 py-3">Assigned NGO</th>
                          <th className="px-4 py-3">Age / SLA</th>
                          <th className="px-4 py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stats.operations.ongoingDonations.map((don) => (
                          <tr
                            key={don.donationId}
                            className={
                              don.isStalled
                                ? 'bg-amber-50/70 hover:bg-amber-50'
                                : 'hover:bg-slate-50'
                            }
                          >
                            <td className="px-4 py-3 font-semibold text-slate-900">
                              <div>{don.deviceName || 'Unnamed Device'}</div>
                              <div className="text-[11px] font-normal text-slate-500">
                                {don.category || 'Other'}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-slate-600">
                              {don.donorName || 'Donor'}
                            </td>
                            <td className="px-4 py-3 text-slate-600">
                              {don.assignedNgoName || 'Unassigned'}
                            </td>
                            <td className="px-4 py-3">
                              {don.isStalled ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                                  <AlertTriangle className="h-3 w-3" />
                                  Stalled ({don.ageHours}h)
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-slate-500">
                                  <Clock className="h-3.5 w-3.5" />
                                  {don.ageHours}h •{' '}
                                  {formatTimestamp(don.createdAt)}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={don.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Recent Refurbishment Audits */}
            {opsTab === 'audits' && (
              <div className="mt-4">
                {stats.operations.recentRefurbishAudits.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    No refurbishment audit logs recorded in this time window.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {stats.operations.recentRefurbishAudits.map((log) => (
                      <div
                        key={log.logId}
                        className="flex flex-col justify-between gap-2 py-3.5 sm:flex-row sm:items-start"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">
                              {log.deviceName}
                            </span>
                            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-eco-emerald">
                              {log.ngoName}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-700">
                            {log.repairNotes || 'No repair notes provided.'}
                          </p>
                          {log.partsReplaced && (
                            <p className="mt-1 text-[11px] font-medium text-slate-500">
                              Parts replaced: {log.partsReplaced}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 text-xs text-slate-400">
                          {formatTimestamp(log.updatedAt || log.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Recent Orders */}
            {opsTab === 'orders' && (
              <div className="mt-4">
                {stats.operations.recentOrders.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    No customer orders placed in this time window.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                      <thead className="bg-slate-50 font-bold uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Item</th>
                          <th className="px-4 py-3">Buyer</th>
                          <th className="px-4 py-3">NGO Partner</th>
                          <th className="px-4 py-3">Amount</th>
                          <th className="px-4 py-3">Date</th>
                          <th className="px-4 py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stats.operations.recentOrders.map((ord) => (
                          <tr key={ord.orderId} className="hover:bg-slate-50">
                            <td className="px-4 py-3 font-semibold text-slate-900">
                              <span className="inline-flex items-center gap-1.5">
                                <ShoppingBag className="h-3.5 w-3.5 text-eco-emerald" />
                                {ord.itemTitle || 'Refurbished Device'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-slate-600">
                              {ord.customerName}
                            </td>
                            <td className="px-4 py-3 text-slate-600">
                              {ord.ngoName}
                            </td>
                            <td className="px-4 py-3 font-bold text-eco-emerald">
                              ₹{Number(ord.amount || 0).toLocaleString('en-IN')}
                            </td>
                            <td className="px-4 py-3 text-slate-500">
                              {formatTimestamp(ord.createdAt)}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={ord.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
