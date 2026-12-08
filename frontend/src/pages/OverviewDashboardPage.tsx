import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Calendar,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  HeartPulse,
  MapPin,
  Microscope,
  Send,
  Sparkles,
  Stethoscope,
  Users,
} from 'lucide-react';
import { agentsApi, ApiError, dashboardApi, notificationsApi } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { ErrorBanner, SkeletonGrid, SyntheticBanner } from '../components/ui/FeedbackStates';
import { useAuth } from '../context/AuthContext';
import { useDepartment } from '../context/DepartmentContext';
import { useToast } from '../context/ToastContext';
import type { DashboardOverviewResponse, NotificationItem } from '../types';

function DoctorHeroIllustration() {
  return (
    <svg
      viewBox="0 0 180 170"
      className="h-36 w-40 shrink-0 select-none hidden md:block"
      aria-hidden="true"
    >
      {/* Subtle aura rings */}
      <circle cx="90" cy="88" r="68" fill="#DBEAFE" opacity="0.55" />
      <circle cx="90" cy="88" r="52" fill="#EFF6FF" opacity="0.9" />
      {/* Shoulders / Lab Coat */}
      <path
        d="M38 164 C38 124, 62 114, 90 114 C118 114, 142 124, 142 164 Z"
        fill="#FFFFFF"
        stroke="#BFDBFE"
        strokeWidth="2"
      />
      {/* Scrub collar */}
      <path d="M74 114 L90 140 L106 114 Z" fill="#2563EB" />
      {/* Stethoscope */}
      <path
        d="M68 118 C64 136, 72 148, 86 150 C102 152, 114 140, 112 118"
        fill="none"
        stroke="#1E3A8A"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <circle cx="112" cy="136" r="6" fill="#3B82F6" stroke="#1E3A8A" strokeWidth="2" />
      {/* Neck & Head */}
      <rect x="81" y="96" width="18" height="20" rx="8" fill="#FDBA74" />
      <circle cx="90" cy="74" r="27" fill="#FED7AA" />
      {/* Hair */}
      <path
        d="M63 72 C63 46, 117 46, 117 72 C112 58, 68 58, 63 72 Z"
        fill="#1E293B"
      />
      {/* Glasses & Smile */}
      <rect x="72" y="69" width="14" height="10" rx="3" fill="none" stroke="#1E293B" strokeWidth="2" />
      <rect x="94" y="69" width="14" height="10" rx="3" fill="none" stroke="#1E293B" strokeWidth="2" />
      <line x1="86" y1="74" x2="94" y2="74" stroke="#1E293B" strokeWidth="2" />
      <path d="M83 86 Q90 92 97 86" fill="none" stroke="#9A3412" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function MiniBotMascot() {
  return (
    <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0" aria-hidden="true">
      <rect x="14" y="18" width="36" height="28" rx="12" fill="#DBEAFE" stroke="#3B82F6" strokeWidth="2" />
      <rect x="20" y="25" width="24" height="14" rx="6" fill="#0F172A" />
      <circle cx="27" cy="32" r="2.5" fill="#38BDF8" />
      <circle cx="37" cy="32" r="2.5" fill="#38BDF8" />
      <line x1="32" y1="18" x2="32" y2="10" stroke="#3B82F6" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="32" cy="9" r="3.5" fill="#2563EB" />
      <path d="M22 46 L42 46 L45 58 L19 58 Z" fill="#EFF6FF" stroke="#93C5FD" strokeWidth="1.5" />
    </svg>
  );
}

export function OverviewDashboardPage() {
  const { user, hasPermission } = useAuth();
  const { department } = useDepartment();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<DashboardOverviewResponse | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Right-rail calendar state
  const [selectedDay, setSelectedDay] = useState(9);

  // Embedded right-rail AI Assistant mini-chat state
  const [miniPrompt, setMiniPrompt] = useState('');
  const [miniReply, setMiniReply] = useState<string | null>(null);
  const [miniBusy, setMiniBusy] = useState(false);

  const loadOverview = useCallback(() => {
    setLoading(true);
    setError('');
    Promise.all([
      dashboardApi.overview(department),
      notificationsApi.list().catch(() => [] as NotificationItem[]),
    ])
      .then(([ov, notifs]) => {
        setData(ov);
        setNotifications(notifs);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load dashboard.'))
      .finally(() => setLoading(false));
  }, [department]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleMiniAsk = async (promptText?: string) => {
    const q = (promptText ?? miniPrompt).trim();
    if (!q || miniBusy) return;
    if (!hasPermission('agents:invoke')) {
      addToast('Your role does not have AI invocation permission.', 'warning');
      return;
    }
    setMiniPrompt('');
    setMiniBusy(true);
    try {
      const res = await agentsApi.chatStream(
        { message: q, department },
        {}
      );
      setMiniReply(res.answer.slice(0, 260) + (res.answer.length > 260 ? '…' : ''));
      addToast(`Routed to ${res.routed_agents.join(', ')}`, 'success');
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'AI request failed', 'error');
    } finally {
      setMiniBusy(false);
    }
  };

  const kpiIcons: Record<string, { icon: typeof Users; bg: string; fg: string }> = {
    registered_patients: { icon: Users, bg: 'bg-blue-50', fg: 'text-blue-600' },
    active_transplant: { icon: Activity, bg: 'bg-sky-50', fg: 'text-sky-600' },
    todays_opd: { icon: CalendarClock, bg: 'bg-emerald-50', fg: 'text-emerald-600' },
    pending_biopsy: { icon: Microscope, bg: 'bg-amber-50', fg: 'text-amber-600' },
    overdue_followups: { icon: AlertTriangle, bg: 'bg-red-50', fg: 'text-red-600' },
    scheduled_endoscopy: { icon: Stethoscope, bg: 'bg-indigo-50', fg: 'text-indigo-600' },
    pending_approvals: { icon: CheckSquare, bg: 'bg-amber-50', fg: 'text-amber-700' },
    agent_activity: { icon: Bot, bg: 'bg-blue-50', fg: 'text-blue-700' },
  };

  const primaryFiveKeys = [
    'registered_patients',
    'active_transplant',
    'todays_opd',
    'pending_biopsy',
    'overdue_followups',
  ];
  const primaryMetrics =
    data?.metrics.filter((m) => primaryFiveKeys.includes(m.key)) || [];
  const secondaryMetrics =
    data?.metrics.filter((m) => !primaryFiveKeys.includes(m.key)) || [];

  // Donut chart geometry
  const totalQueue = Math.max(
    1,
    data?.queue_status_breakdown.reduce((acc, q) => acc + q.count, 0) || 1
  );
  let cumulativePct = 0;
  const radius = 50;
  const circumference = 2 * Math.PI * radius;

  // Calendar grid for December 2026 (Dec 1 = Tuesday -> offset 2)
  const calendarDays = [null, null, ...Array.from({ length: 31 }, (_, i) => i + 1)];

  return (
    <div className="space-y-4">
      <SyntheticBanner message={data?.synthetic_demo_banner} />

      {error && <ErrorBanner message={error} onRetry={loadOverview} />}

      {loading && !data ? (
        <SkeletonGrid count={8} />
      ) : (
        data && (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* LEFT / MAIN 9-COLUMN WORKSPACE */}
            <div className="space-y-5 xl:col-span-9">
              {/* HERO BANNER (Matches Image 1) */}
              <div className="hero-clinical-gradient relative overflow-hidden rounded-3xl border border-blue-100/90 p-6 shadow-2xs">
                <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex-1 space-y-2">
                    <p className="text-xl sm:text-2xl font-bold text-slate-900">
                      Good morning,{' '}
                      <span className="text-blue-600">
                        {user?.full_name || 'Clinician'}!
                      </span>
                    </p>
                    <p className="text-xs sm:text-sm text-slate-600 max-w-md">
                      Here&apos;s what&apos;s happening across your liver hospital units today.
                      Stay aware, stay ahead.
                    </p>
                    <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-blue-600" />
                        <span>
                          <strong className="text-slate-800">09:30 AM</strong> · Dec 09, 2026
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-blue-600" />
                        <span>
                          <strong className="text-slate-800 capitalize">
                            {(user?.department || 'hepatology').replaceAll('_', ' ')} Unit
                          </strong>{' '}
                          · LiverCare Specialised Hospital
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <DoctorHeroIllustration />

                    {/* Embedded AI Clinical Assistant Card */}
                    <div className="w-full sm:w-64 rounded-2xl border border-blue-100 bg-white/95 p-4 shadow-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                          <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                          AI Clinical Assistant
                        </span>
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                          LANGGRAPH
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        6 specialised agents for patient summaries &amp; workflows.
                      </p>
                      <div className="mt-3 flex items-end justify-between gap-2">
                        <div className="space-y-2">
                          <p className="text-[11px] font-semibold text-slate-800 leading-tight">
                            AI Patient 360° Summary
                          </p>
                          <button
                            type="button"
                            onClick={() => navigate('/ai-command-centre')}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-blue-700 transition-colors"
                          >
                            Generate Summary
                          </button>
                        </div>
                        <MiniBotMascot />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 5-CARD HORIZONTAL KPI STRIP */}
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
                {primaryMetrics.map((m) => {
                  const cfg = kpiIcons[m.key] || {
                    icon: Activity,
                    bg: 'bg-blue-50',
                    fg: 'text-blue-600',
                  };
                  const Icon = cfg.icon;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => navigate(m.route)}
                      className="group rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-2xs transition-all hover:border-blue-300 hover:shadow-md"
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${cfg.bg} ${cfg.fg}`}
                        >
                          <Icon className="h-4.5 w-4.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-[11px] font-medium text-slate-500">
                            {m.label}
                          </p>
                          <p className="text-2xl font-bold text-slate-900 tabular-nums leading-tight">
                            {m.value}
                          </p>
                        </div>
                      </div>
                      <p
                        className={`mt-2.5 text-[11px] font-medium ${
                          m.severity === 'critical'
                            ? 'text-red-600'
                            : m.severity === 'warning'
                            ? 'text-amber-700'
                            : 'text-emerald-600'
                        }`}
                      >
                        {m.delta_label} →
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* SECONDARY 3 METRICS COMPACT PILL BAR */}
              <div className="flex flex-wrap items-center gap-2.5">
                {secondaryMetrics.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => navigate(m.route)}
                    className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-2xs hover:border-blue-300 hover:text-blue-700"
                  >
                    <span className="font-bold text-slate-900 tabular-nums">{m.value}</span>
                    <span>{m.label}</span>
                  </button>
                ))}
              </div>

              {/* MIDDLE BENTO ROW: Today's Appointments | Quick Links | Patient Queue Donut */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Today's Appointments */}
                <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs flex flex-col">
                  <div className="flex items-center justify-between pb-3">
                    <h2 className="text-sm font-bold text-slate-900">Today&apos;s Appointments</h2>
                    <button
                      type="button"
                      onClick={() => navigate('/opd-scheduling')}
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  <div className="flex-1 divide-y divide-slate-100">
                    {data.todays_schedule.map((slot) => (
                      <div key={slot.id} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono-clinical text-[11px] font-semibold text-slate-400 shrink-0">
                            {slot.time}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              {slot.patient_name}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">{slot.visit_type}</p>
                          </div>
                        </div>
                        <Badge
                          tone={
                            slot.status === 'checked_in' || slot.status === 'completed'
                              ? 'success'
                              : 'info'
                          }
                        >
                          {slot.status === 'checked_in' ? 'Confirmed' : slot.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/opd-scheduling')}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    View Full Schedule <Calendar className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Quick Links 3x2 + AI Command Centre Pill */}
                <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs flex flex-col justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 mb-3">Quick Links</h2>
                    <div className="grid grid-cols-3 gap-2.5">
                      {[
                        { label: 'Patient 360°', route: '/patient-360', icon: HeartPulse, color: 'bg-blue-50 text-blue-600' },
                        { label: 'OPD Slots', route: '/opd-scheduling', icon: CalendarClock, color: 'bg-sky-50 text-sky-600' },
                        { label: 'Transplant', route: '/transplant', icon: Activity, color: 'bg-emerald-50 text-emerald-600' },
                        { label: 'Biopsy AI', route: '/biopsy', icon: Microscope, color: 'bg-violet-50 text-violet-600' },
                        { label: 'Endoscopy', route: '/endoscopy', icon: Stethoscope, color: 'bg-amber-50 text-amber-600' },
                        { label: 'SOP RAG', route: '/knowledge-base', icon: FileText, color: 'bg-indigo-50 text-indigo-600' },
                      ].map((tile) => {
                        const Icon = tile.icon;
                        return (
                          <button
                            key={tile.label}
                            type="button"
                            onClick={() => navigate(tile.route)}
                            className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-center transition-all hover:border-blue-200 hover:bg-blue-50/40"
                          >
                            <span
                              className={`flex h-9 w-9 items-center justify-center rounded-xl ${tile.color}`}
                            >
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="text-[11px] font-semibold text-slate-700">
                              {tile.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate('/ai-command-centre')}
                    className="mt-4 flex w-full items-center justify-between rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-xs font-semibold text-blue-800 hover:bg-blue-100/70 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Bot className="h-4 w-4 text-blue-700" />
                      AI Command Centre
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Patient Queue Status Donut Chart */}
                <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">Patient Care Cohorts</h2>
                    <button
                      type="button"
                      onClick={() => navigate('/clinical-records')}
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      View all
                    </button>
                  </div>

                  <div className="my-3 flex items-center justify-between gap-3">
                    <div className="relative h-28 w-28 shrink-0">
                      <svg viewBox="0 0 120 120" className="h-28 w-28 -rotate-90">
                        <circle
                          cx="60"
                          cy="60"
                          r={radius}
                          fill="none"
                          stroke="#F1F5F9"
                          strokeWidth="14"
                        />
                        {data.queue_status_breakdown.map((seg) => {
                          const segLen = (seg.count / totalQueue) * circumference;
                          const offset = -(cumulativePct / totalQueue) * circumference;
                          cumulativePct += seg.count;
                          if (seg.count === 0) return null;
                          return (
                            <circle
                              key={seg.label}
                              cx="60"
                              cy="60"
                              r={radius}
                              fill="none"
                              stroke={seg.color}
                              strokeWidth="14"
                              strokeDasharray={`${segLen} ${circumference}`}
                              strokeDashoffset={offset}
                            />
                          );
                        })}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-[10px] text-slate-400">Total</span>
                        <span className="text-lg font-bold text-slate-900 tabular-nums">
                          {totalQueue}
                        </span>
                      </div>
                    </div>

                    <div className="flex-1 space-y-2 text-[11px]">
                      {data.queue_status_breakdown.map((seg) => (
                        <div key={seg.label} className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-slate-600 truncate">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: seg.color }}
                            />
                            {seg.label}
                          </span>
                          <span className="font-mono-clinical font-semibold text-slate-900">
                            {seg.count} ({Math.round((seg.count / totalQueue) * 100)}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-center">
                    <div>
                      <p className="text-[10px] text-slate-400">Active Agents</p>
                      <p className="text-sm font-bold text-slate-900">6 Online</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400">Active Units</p>
                      <p className="text-sm font-bold text-slate-900">8 Liver Units</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* BOTTOM 4-CARD ROW: Upcoming Consultations | Recent Notes | AI Risk Alerts | Smart Reminders */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {/* Upcoming Consultations */}
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-bold text-slate-900">Upcoming Consultations</h3>
                    <button
                      type="button"
                      onClick={() => navigate('/opd-scheduling')}
                      className="text-[11px] font-semibold text-blue-600 hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  <div className="space-y-3">
                    {data.upcoming_consultations.slice(0, 3).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => navigate(`/patient-360?patientId=${c.patient_id}`)}
                        className="flex w-full items-center gap-2.5 text-left rounded-xl p-1.5 hover:bg-slate-50"
                      >
                        <span className="font-mono-clinical text-[11px] font-semibold text-slate-400 w-14 shrink-0">
                          {c.time}
                        </span>
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[10px] font-bold text-blue-700">
                          {c.patient_name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {c.patient_name}
                          </p>
                          <p className="truncate text-[10px] text-slate-500">{c.visit_type}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Recent Patient Notes */}
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs flex flex-col justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 mb-3">Recent Clinical Notes</h3>
                    <div className="space-y-2.5">
                      {data.recent_notes.slice(0, 3).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => navigate(`/patient-360?patientId=${n.patient_id}`)}
                          className="block w-full text-left rounded-xl p-1.5 hover:bg-slate-50"
                        >
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {n.patient_name}
                          </p>
                          <p className="text-[11px] text-slate-600 line-clamp-1">{n.summary}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">{n.date}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/clinical-records')}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
                  >
                    View All Notes <ArrowRight className="h-3 w-3" />
                  </button>
                </div>

                {/* AI Patient Risk Alerts */}
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-bold text-slate-900">AI Patient Risk Alerts</h3>
                    <button
                      type="button"
                      onClick={() => navigate('/patient-360')}
                      className="text-[11px] font-semibold text-blue-600 hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  <div className="space-y-2">
                    {data.risk_alerts.map((alert) => {
                      const high = alert.risk_level === 'High Risk';
                      return (
                        <button
                          key={alert.patient_id}
                          type="button"
                          onClick={() => navigate(`/patient-360?patientId=${alert.patient_id}`)}
                          className={`w-full rounded-xl border p-2.5 text-left transition-colors ${
                            high
                              ? 'border-red-100 bg-red-50/70 hover:bg-red-50'
                              : 'border-amber-100 bg-amber-50/70 hover:bg-amber-50'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <AlertTriangle
                              className={`h-3.5 w-3.5 shrink-0 ${
                                high ? 'text-red-600' : 'text-amber-600'
                              }`}
                            />
                            <span
                              className={`text-[11px] font-bold ${
                                high ? 'text-red-700' : 'text-amber-800'
                              }`}
                            >
                              {alert.risk_level}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs font-semibold text-slate-900 truncate">
                            {alert.patient_name}
                          </p>
                          <p className="text-[10px] text-slate-600 truncate">{alert.reason}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Smart Reminders */}
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                  <h3 className="text-xs font-bold text-slate-900 mb-3">Smart Governance Reminders</h3>
                  <div className="space-y-2.5 text-xs">
                    {[
                      {
                        label: `${data.metrics.find((m) => m.key === 'overdue_followups')?.value || 0} follow-ups overdue / escalated`,
                        action: 'View',
                        route: '/follow-up',
                      },
                      {
                        label: `${data.metrics.find((m) => m.key === 'pending_biopsy')?.value || 0} biopsy reports pending sign-off`,
                        action: 'Review',
                        route: '/biopsy',
                      },
                      {
                        label: `${data.metrics.find((m) => m.key === 'pending_approvals')?.value || 0} AI approvals awaiting clinician`,
                        action: 'Review',
                        route: '/approvals',
                      },
                      {
                        label: `${data.metrics.find((m) => m.key === 'scheduled_endoscopy')?.value || 0} endoscopy slots to verify`,
                        action: 'Confirm',
                        route: '/endoscopy',
                      },
                    ].map((rem) => (
                      <div
                        key={rem.label}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2"
                      >
                        <span className="text-[11px] font-medium text-slate-700 truncate">
                          {rem.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => navigate(rem.route)}
                          className="shrink-0 text-[11px] font-semibold text-blue-600 hover:underline"
                        >
                          {rem.action}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT RAIL (3 COLUMNS): Calendar, Today's Schedule, Notifications, Mini AI Assistant */}
            <div className="space-y-4 xl:col-span-3">
              {/* Interactive Mini Calendar */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-bold text-slate-900">December 2026</h2>
                  <div className="flex items-center gap-1 text-slate-400">
                    <ChevronLeft className="h-4 w-4" />
                    <ChevronRight className="h-4 w-4" />
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-slate-400 mb-1.5">
                  {['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((d) => (
                    <span key={d}>{d}</span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-xs">
                  {calendarDays.map((day, idx) =>
                    day === null ? (
                      <span key={`empty-${idx}`} />
                    ) : (
                      <button
                        key={day}
                        type="button"
                        onClick={() => setSelectedDay(day)}
                        className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-medium transition-colors ${
                          selectedDay === day
                            ? 'bg-blue-600 font-bold text-white shadow-xs'
                            : 'text-slate-700 hover:bg-blue-50'
                        }`}
                      >
                        {day}
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Right Rail Today's Schedule */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                <h2 className="text-sm font-bold text-slate-900 mb-2.5">Today&apos;s Schedule</h2>
                <div className="divide-y divide-slate-100">
                  {data.todays_schedule.slice(0, 4).map((slot) => (
                    <div key={slot.id} className="flex items-center justify-between gap-2 py-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {slot.time} · {slot.patient_name}
                        </p>
                        <p className="text-[10px] text-slate-500 truncate">{slot.department}</p>
                      </div>
                      <Badge tone={slot.status === 'checked_in' ? 'success' : 'warning'}>
                        {slot.status === 'checked_in' ? 'Confirmed' : slot.status}
                      </Badge>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/opd-scheduling')}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
                >
                  View Full Calendar <ArrowRight className="h-3 w-3" />
                </button>
              </div>

              {/* Right Rail Notifications */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                <div className="flex items-center justify-between mb-2.5">
                  <h2 className="text-sm font-bold text-slate-900">Notifications</h2>
                  <button
                    type="button"
                    onClick={() => navigate('/follow-up')}
                    className="text-[11px] font-semibold text-blue-600 hover:underline"
                  >
                    View all
                  </button>
                </div>
                <div className="space-y-2.5">
                  {notifications.slice(0, 3).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => navigate(n.link_path)}
                      className="flex w-full items-start gap-2.5 rounded-xl p-1.5 text-left hover:bg-slate-50"
                    >
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                          n.severity === 'critical'
                            ? 'bg-red-50 text-red-600'
                            : 'bg-blue-50 text-blue-600'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-800 line-clamp-1">{n.title}</p>
                        <p className="text-[10px] text-slate-500 line-clamp-1">{n.message}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Embedded AI Assistant Mini Chat Widget */}
              <div className="rounded-2xl border border-blue-100 bg-white p-4 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-white">
                      <Bot className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-xs font-bold text-slate-900">AI Assistant</p>
                      <p className="text-[10px] text-emerald-600 font-medium">● Online (LangGraph)</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/ai-command-centre')}
                    className="text-[11px] font-semibold text-blue-600 hover:underline"
                  >
                    Expand
                  </button>
                </div>

                <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                  {miniReply ? (
                    <p className="whitespace-pre-wrap leading-relaxed">{miniReply}</p>
                  ) : (
                    <p>Hello {user?.full_name || 'Doctor'}! How can I assist your liver unit today?</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Check pending biopsy reports',
                    'Check transplant missing docs',
                    'Overdue follow-up escalations',
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleMiniAsk(chip)}
                      className="rounded-full border border-blue-200 bg-blue-50/70 px-2.5 py-1 text-[10px] font-medium text-blue-800 hover:bg-blue-100"
                    >
                      {chip}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleMiniAsk();
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    value={miniPrompt}
                    onChange={(e) => setMiniPrompt(e.target.value)}
                    placeholder="Ask me anything..."
                    aria-label="Ask AI Assistant"
                    className="h-9 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={miniBusy || !miniPrompt.trim()}
                    aria-label="Send question to AI Assistant"
                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
}
