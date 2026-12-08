import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowUpRight,
  Bot,
  Calendar,
  FileText,
  Filter,
  FlaskConical,
  HeartPulse,
  LayoutGrid,
  Microscope,
  Pill,
  Plus,
  Search,
  Stethoscope,
} from 'lucide-react';
import { ApiError, patientsApi } from '../api/client';
import { LabTrendChart } from '../components/clinical/LabTrendChart';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ErrorBanner, SkeletonGrid, SyntheticBanner } from '../components/ui/FeedbackStates';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { LabParameterTrend, Patient360Response, PatientSummary, TimelineEventItem } from '../types';

type ViewMode = 'canvas' | 'labs' | 'structured';
type CategoryFilter =
  | 'all'
  | 'documents'
  | 'labs'
  | 'imaging'
  | 'biopsy'
  | 'endoscopy'
  | 'transplant'
  | 'visits'
  | 'followup';

const FILTER_PILLS: Array<{ key: CategoryFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'documents', label: 'Docs' },
  { key: 'labs', label: 'Labs' },
  { key: 'imaging', label: 'Imaging' },
  { key: 'biopsy', label: 'Biopsy' },
  { key: 'endoscopy', label: 'Endoscopy' },
  { key: 'transplant', label: 'Transplant' },
  { key: 'visits', label: 'Visits' },
  { key: 'followup', label: 'Follow-up' },
];

function MiniSparkline({ points, abnormal }: { points: number[]; abnormal: boolean }) {
  if (points.length === 0) return null;
  const w = 110;
  const h = 32;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = Math.max(0.1, max - min);
  const pts = points
    .map((v, i) => {
      const x = points.length === 1 ? w / 2 : 4 + (i / (points.length - 1)) * (w - 8);
      const y = h - 5 - ((v - min) / span) * (h - 10);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-8 w-28 overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={abnormal ? '#2563EB' : '#10B981'}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
      {points.map((v, i) => {
        const x = points.length === 1 ? w / 2 : 4 + (i / (points.length - 1)) * (w - 8);
        const y = h - 5 - ((v - min) / span) * (h - 10);
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r="2.5"
            fill={abnormal ? '#1D4ED8' : '#059669'}
          />
        );
      })}
    </svg>
  );
}

export function Patient360Page() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const { addToast } = useToast();

  const [patientsList, setPatientsList] = useState<PatientSummary[]>([]);
  const [selectedId, setSelectedId] = useState(searchParams.get('patientId') || '');
  const [data, setData] = useState<Patient360Response | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('canvas');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [canvasSearch, setCanvasSearch] = useState('');
  const [selectedLabCode, setSelectedLabCode] = useState('BILIRUBIN');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Inspector modal for clicking any canvas node
  const [inspectItem, setInspectItem] = useState<{
    title: string;
    badge: string;
    subtitle: string;
    details: Record<string, unknown>;
  } | null>(null);
  const inspectRef = useRef<HTMLDialogElement>(null);
  const inspectTitleId = useId();

  // Add lab modal
  const [labModalOpen, setLabModalOpen] = useState(false);
  const [labParam, setLabParam] = useState('BILIRUBIN');
  const [labValue, setLabValue] = useState('');
  const [savingLab, setSavingLab] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (labModalOpen && !el.open) el.showModal();
    else if (!labModalOpen && el.open) el.close();
  }, [labModalOpen]);

  useEffect(() => {
    const el = inspectRef.current;
    if (!el) return;
    if (inspectItem && !el.open) el.showModal();
    else if (!inspectItem && el.open) el.close();
  }, [inspectItem]);

  useEffect(() => {
    patientsApi
      .list({ page: 1, page_size: 50 })
      .then((res) => {
        setPatientsList(res.items);
        if (!selectedId && res.items.length > 0) {
          setSelectedId(res.items[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const load360 = useCallback(() => {
    if (!selectedId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    patientsApi
      .get360(selectedId)
      .then((res) => {
        setData(res);
        if (res.lab_trends.length > 0 && !res.lab_trends.some((t) => t.parameter_code === selectedLabCode)) {
          setSelectedLabCode(res.lab_trends[0].parameter_code);
        }
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load Patient 360°'))
      .finally(() => setLoading(false));
  }, [selectedId]);

  useEffect(() => {
    load360();
  }, [load360]);

  const handleSelectPatient = (id: string) => {
    setSelectedId(id);
    setSearchParams({ patientId: id });
  };

  const handleAddLab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !labValue) return;
    setSavingLab(true);
    try {
      await patientsApi.addLab(selectedId, {
        parameter_code: labParam,
        value_numeric: Number(labValue),
      });
      addToast(`Recorded ${labParam} lab result`, 'success');
      setLabModalOpen(false);
      setLabValue('');
      load360();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Failed to add lab result', 'error');
    } finally {
      setSavingLab(false);
    }
  };

  const matchesSearch = (text: string) =>
    !canvasSearch.trim() || text.toLowerCase().includes(canvasSearch.trim().toLowerCase());

  const showCategory = (cat: CategoryFilter) =>
    categoryFilter === 'all' || categoryFilter === cat;

  const activeTrend: LabParameterTrend | undefined =
    data?.lab_trends.find((t) => t.parameter_code === selectedLabCode) || data?.lab_trends[0];

  const keyLabNodes = (data?.lab_trends || [])
    .filter((t) => ['BILIRUBIN', 'INR', 'ALT', 'SODIUM', 'ALBUMIN', 'PLATELETS'].includes(t.parameter_code))
    .filter((t) => matchesSearch(`${t.parameter_code} ${t.parameter_name}`))
    .slice(0, 4);

  const filteredTimeline: TimelineEventItem[] = (data?.timeline || []).filter((ev) => {
    if (!matchesSearch(`${ev.title} ${ev.subtitle} ${ev.department}`)) return false;
    if (categoryFilter === 'all') return true;
    if (categoryFilter === 'labs') return ev.event_type === 'lab_panel';
    if (categoryFilter === 'visits') return ev.event_type === 'encounter';
    if (categoryFilter === 'documents') return ev.event_type === 'document';
    return ev.event_type === categoryFilter;
  });

  return (
    <div className="space-y-4">
      {/* Top EHR Header + Patient Switcher + View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Ehr. <span className="text-base font-medium text-slate-400">Patient 360°</span>
          </h1>
          <select
            aria-label="Select Patient"
            value={selectedId}
            onChange={(e) => handleSelectPatient(e.target.value)}
            className="h-9 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 shadow-2xs"
          >
            {patientsList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.mrn} — {p.full_name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-slate-200 bg-white p-1 shadow-2xs">
            {[
              { key: 'canvas', label: 'Visual Canvas' },
              { key: 'labs', label: '11-Lab Charts' },
              { key: 'structured', label: 'Structured Records' },
            ].map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setViewMode(m.key as ViewMode)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  viewMode === m.key
                    ? 'bg-zinc-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          {hasPermission('agents:invoke') && selectedId && (
            <Button
              size="sm"
              onClick={() => navigate(`/ai-command-centre?patientId=${selectedId}`)}
            >
              <Bot className="h-4 w-4" />
              Query AI 360°
            </Button>
          )}
        </div>
      </div>

      <SyntheticBanner />

      {error && <ErrorBanner message={error} onRetry={load360} />}

      {loading ? (
        <SkeletonGrid count={4} />
      ) : (
        data && (
          <>
            {/* VISUAL CANVAS VIEW (Matches Image 2) */}
            {viewMode === 'canvas' && (
              <div className="rounded-[28px] border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
                {/* Image 2 Top Filter Pill Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="relative mr-1">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="search"
                        value={canvasSearch}
                        onChange={(e) => setCanvasSearch(e.target.value)}
                        placeholder="Search"
                        aria-label="Search Patient 360 canvas"
                        className="h-8 w-36 rounded-full border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs focus:w-48 focus:border-blue-500 focus:bg-white focus:outline-none transition-all"
                      />
                    </div>
                    {FILTER_PILLS.map((pill) => {
                      const active = categoryFilter === pill.key;
                      return (
                        <button
                          key={pill.key}
                          type="button"
                          onClick={() => setCategoryFilter(pill.key)}
                          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                            active
                              ? 'bg-zinc-900 text-white shadow-2xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                          }`}
                        >
                          {pill.label}
                        </button>
                      );
                    })}
                  </div>
                  <span className="font-mono-clinical text-xs font-semibold text-slate-400">
                    2026
                  </span>
                </div>

                {/* Image 2 Main Workspace: Left Floating Dock + Center Dot-Grid Canvas */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  {/* LEFT FLOATING DOCK */}
                  <div className="space-y-3 lg:col-span-3">
                    {/* Dark Charcoal Condition Card */}
                    <div className="rounded-3xl bg-zinc-800 p-4 text-white shadow-md">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                          {data.patient.mrn} · CTP {data.patient.child_pugh_class || 'N/A'}
                        </span>
                        <span className="rounded-full bg-zinc-700 px-2 py-0.5 text-[10px] font-bold">
                          MELD {data.patient.meld_na_score ?? '—'}
                        </span>
                      </div>
                      <h2 className="mt-2 text-base font-bold leading-snug">
                        {data.patient.primary_diagnosis}
                      </h2>
                      <div className="mt-4 flex items-center justify-between">
                        <span className="text-[11px] text-zinc-400">
                          {data.lab_trends.length} biomarkers · {data.timeline.length} events
                        </span>
                        {hasPermission('labs:write') && (
                          <button
                            type="button"
                            onClick={() => setLabModalOpen(true)}
                            aria-label="Record new lab value"
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-zinc-900 hover:bg-blue-50"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Specialist Care Team List */}
                    <div className="space-y-2">
                      {[
                        {
                          role: 'Hepatologist',
                          name: data.patient.attending_physician || 'Dr. Kavita Rao',
                          count: data.encounters.length,
                          initials: 'KR',
                        },
                        {
                          role: 'Transplant Team',
                          name: 'Dr. Vikram Deshmukh',
                          count: data.transplant_evaluations.length,
                          initials: 'VD',
                        },
                        {
                          role: 'Hepatopathologist',
                          name: 'Dr. Rohan Kulkarni',
                          count: data.biopsy_reports.length,
                          initials: 'RK',
                        },
                      ].map((doc) => (
                        <div
                          key={doc.role}
                          className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-3 py-2.5 shadow-2xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-bold text-blue-700">
                              {doc.initials}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                {doc.role}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">{doc.name}</p>
                            </div>
                          </div>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            {doc.count}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Vibrant Electric Blue Highlight Card ("Doctor's Notes / AI 360") */}
                    <div className="rounded-3xl bg-blue-600 p-4 text-white shadow-lg shadow-blue-600/20">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/20">
                            <FileText className="h-4 w-4" />
                          </span>
                          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15">
                            <FlaskConical className="h-4 w-4" />
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/ai-command-centre?patientId=${data.patient.id}`)
                          }
                          aria-label="Launch AI 360 summary"
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-blue-600 hover:bg-blue-50"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="mt-4 text-sm font-bold">Doctor&apos;s Notes &amp; AI 360°</p>
                      <p className="text-xs text-blue-100">
                        {data.encounters.length + data.imaging_reports.length + data.biopsy_reports.length}{' '}
                        clinical entries
                      </p>
                    </div>
                  </div>

                  {/* CENTER INTERACTIVE DOT-GRID CANVAS */}
                  <div className="ehr-dot-canvas relative rounded-3xl border border-slate-200/90 p-5 lg:col-span-9 min-h-[540px] flex flex-col justify-between overflow-hidden">
                    {/* Right Chronological Month Axis */}
                    <div className="pointer-events-none absolute right-4 top-8 bottom-16 hidden sm:flex flex-col justify-between text-right text-[11px] font-medium text-slate-400">
                      <span>December</span>
                      <span>November</span>
                      <span>October</span>
                      <span>September</span>
                    </div>

                    {/* Curved SVG Connector Backdrop */}
                    <svg
                      viewBox="0 0 800 420"
                      className="pointer-events-none absolute inset-0 h-full w-full opacity-55"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M 80 75 C 210 75, 230 160, 360 160 S 520 75, 680 95"
                        fill="none"
                        stroke="#93C5FD"
                        strokeWidth="2"
                      />
                      <path
                        d="M 110 215 C 240 215, 290 285, 440 275 S 590 210, 690 230"
                        fill="none"
                        stroke="#3B82F6"
                        strokeWidth="2"
                      />
                      <path
                        d="M 160 330 C 310 330, 380 370, 560 340"
                        fill="none"
                        stroke="#CBD5E1"
                        strokeWidth="2"
                        strokeDasharray="5 5"
                      />
                    </svg>

                    {/* Floating Canvas Nodes Grid */}
                    <div className="relative z-10 space-y-5 pr-0 sm:pr-20">
                      {/* Row 1: Consultation & Lab Sparkline Nodes */}
                      <div className="flex flex-wrap items-start gap-4">
                        {showCategory('visits') &&
                          data.encounters.slice(0, 2).map((enc) => (
                            <button
                              key={enc.id}
                              type="button"
                              onClick={() =>
                                setInspectItem({
                                  title: `${enc.encounter_type.toUpperCase()} Consultation`,
                                  badge: enc.department,
                                  subtitle: enc.clinician_name,
                                  details: {
                                    complaint: enc.chief_complaint,
                                    assessment: enc.assessment_summary,
                                    plan: enc.plan_summary,
                                  },
                                })
                              }
                              className="flex items-center gap-3 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-left shadow-sm hover:border-blue-400 hover:shadow-md transition-all"
                            >
                              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-white">
                                <Stethoscope className="h-4 w-4" />
                              </span>
                              <div>
                                <p className="text-xs font-bold text-slate-900">
                                  {enc.department.replaceAll('_', ' ')} Visit
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {enc.clinician_name} ·{' '}
                                  {new Date(enc.encounter_date).toLocaleDateString()}
                                </p>
                              </div>
                            </button>
                          ))}

                        {/* Lab Sparkline Cards (Matching Image 2's Hemoglobin sparkline node) */}
                        {showCategory('labs') &&
                          keyLabNodes.slice(0, 2).map((trend) => (
                            <button
                              key={trend.parameter_code}
                              type="button"
                              onClick={() => {
                                setSelectedLabCode(trend.parameter_code);
                                setViewMode('labs');
                              }}
                              className="rounded-3xl border border-slate-200 bg-white p-4 text-left shadow-sm hover:border-blue-400 hover:shadow-md transition-all min-w-[235px]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-white">
                                    <Activity className="h-3.5 w-3.5" />
                                  </span>
                                  <div>
                                    <p className="text-xs font-bold text-slate-900">
                                      {trend.parameter_code}
                                    </p>
                                    <p className="text-[10px] text-slate-500">
                                      {trend.latest_flag === 'normal' ? 'Within range' : `${trend.latest_flag} level`}
                                    </p>
                                  </div>
                                </div>
                                <span className="font-mono-clinical text-xs font-bold text-slate-900">
                                  {trend.latest_value} {trend.unit}
                                </span>
                              </div>
                              <div className="mt-2">
                                <MiniSparkline
                                  points={trend.points.map((p) => p.value_numeric)}
                                  abnormal={trend.latest_flag !== 'normal'}
                                />
                              </div>
                            </button>
                          ))}
                      </div>

                      {/* Row 2: Featured Vibrant Blue Imaging / Biopsy Card + Endoscopy / Transplant Pills */}
                      <div className="flex flex-wrap items-center gap-4">
                        {(showCategory('imaging') || showCategory('biopsy')) && (
                          <div className="flex flex-wrap items-center gap-3 rounded-3xl bg-blue-600 p-4 text-white shadow-lg shadow-blue-600/25 max-w-xl">
                            <div className="space-y-2 pr-2">
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold">
                                <Microscope className="h-3 w-3" /> Diagnostic Intelligence
                              </span>
                              <h3 className="text-base font-bold">
                                {data.imaging_reports[0]?.modality ||
                                  data.biopsy_reports[0]?.accession_number ||
                                  'Hepatic Diagnostic Scan'}
                              </h3>
                              <p className="text-xs text-blue-100 max-w-xs line-clamp-2">
                                {data.imaging_reports[0]?.impression ||
                                  data.biopsy_reports[0]?.histopathology_summary ||
                                  'Comprehensive liver imaging & histopathology tracking.'}
                              </p>
                            </div>

                            {/* Embedded Dark Contrast Metric Preview Tile (matches Image 2's 47 / 74 scan cards) */}
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setInspectItem({
                                    title:
                                      data.imaging_reports[0]?.study_title ||
                                      data.biopsy_reports[0]?.accession_number ||
                                      'Diagnostic Detail',
                                    badge:
                                      data.imaging_reports[0]?.li_rads_category ||
                                      data.biopsy_reports[0]?.fibrosis_stage ||
                                      'Clinical',
                                    subtitle:
                                      data.imaging_reports[0]?.radiologist ||
                                      data.biopsy_reports[0]?.pathologist ||
                                      'Specialised Dept',
                                    details: {
                                      findings:
                                        data.imaging_reports[0]?.findings ||
                                        data.biopsy_reports[0]?.histopathology_summary,
                                      impression:
                                        data.imaging_reports[0]?.impression ||
                                        data.biopsy_reports[0]?.inflammation_grade,
                                    },
                                  })
                                }
                                className="relative flex h-24 w-28 flex-col justify-between rounded-2xl bg-zinc-900 p-3 text-left text-white hover:bg-zinc-800 transition-colors"
                              >
                                <span className="flex items-center justify-between">
                                  <span className="text-[10px] text-zinc-400">Score</span>
                                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-zinc-900">
                                    <ArrowUpRight className="h-3 w-3" />
                                  </span>
                                </span>
                                <div>
                                  <p className="font-mono-clinical text-lg font-bold text-sky-400">
                                    {data.imaging_reports[0]?.li_rads_category ||
                                      data.biopsy_reports[0]?.fibrosis_stage?.split(' ')[0] ||
                                      `MELD ${data.patient.meld_na_score ?? '—'}`}
                                  </p>
                                  <p className="text-[10px] text-zinc-300 truncate">
                                    {data.imaging_reports[0] ? 'LI-RADS Class' : 'Fibrosis / MELD'}
                                  </p>
                                </div>
                              </button>
                            </div>
                          </div>
                        )}

                        {showCategory('endoscopy') &&
                          data.endoscopy_reports.map((en) => (
                            <button
                              key={en.id}
                              type="button"
                              onClick={() =>
                                setInspectItem({
                                  title: en.procedure_type,
                                  badge: en.status,
                                  subtitle: `${en.procedure_code} · Consent ${
                                    en.consent_signed ? 'Signed' : 'Pending'
                                  }`,
                                  details: {
                                    findings: en.findings,
                                    interventions: en.interventions,
                                    follow_up: en.follow_up_recommendation,
                                  },
                                })
                              }
                              className="flex items-center gap-3 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-left shadow-sm hover:border-blue-400 transition-all"
                            >
                              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-500 text-white">
                                <Pill className="h-4 w-4" />
                              </span>
                              <div>
                                <p className="text-xs font-bold text-slate-900">{en.procedure_code}</p>
                                <p className="text-[11px] text-slate-500 max-w-[180px] truncate">
                                  {en.procedure_type}
                                </p>
                              </div>
                            </button>
                          ))}
                      </div>

                      {/* Row 3: Transplant, Additional Lab Sparklines & Bilingual Follow-up */}
                      <div className="flex flex-wrap items-center gap-3">
                        {showCategory('transplant') &&
                          data.transplant_evaluations.map((tx) => (
                            <button
                              key={tx.id}
                              type="button"
                              onClick={() =>
                                setInspectItem({
                                  title: `Transplant Eval ${tx.evaluation_code}`,
                                  badge: tx.phase,
                                  subtitle: `MDT: ${tx.mdt_review_status}`,
                                  details: {
                                    missing_documents: tx.missing_documents,
                                    notes: tx.notes,
                                  },
                                })
                              }
                              className="flex items-center gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-left shadow-2xs hover:bg-amber-100/70"
                            >
                              <HeartPulse className="h-4 w-4 text-amber-700" />
                              <div>
                                <p className="text-xs font-bold text-slate-900">
                                  {tx.evaluation_code} ({tx.phase.replaceAll('_', ' ')})
                                </p>
                                <p className="text-[11px] text-amber-900">
                                  {tx.missing_documents.length} missing MDT doc(s)
                                </p>
                              </div>
                            </button>
                          ))}

                        {showCategory('followup') &&
                          data.follow_up_tasks.map((fu) => (
                            <button
                              key={fu.id}
                              type="button"
                              onClick={() =>
                                setInspectItem({
                                  title: fu.title,
                                  badge: fu.status,
                                  subtitle: fu.approved_by_clinician
                                    ? 'Clinician Approved'
                                    : 'Pending Clinician Approval',
                                  details: {
                                    english: fu.instructions_en,
                                    hindi: fu.instructions_hi,
                                    warning_symptoms: fu.warning_symptoms_reported,
                                  },
                                })
                              }
                              className="flex items-center gap-2.5 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-left shadow-sm hover:border-blue-400"
                            >
                              <Calendar className="h-4 w-4 text-blue-600" />
                              <div>
                                <p className="text-xs font-bold text-slate-900 max-w-[200px] truncate">
                                  {fu.title}
                                </p>
                                <p className="text-[11px] text-slate-500">{fu.status}</p>
                              </div>
                            </button>
                          ))}

                        {showCategory('labs') &&
                          keyLabNodes.slice(2, 4).map((trend) => (
                            <button
                              key={trend.parameter_code}
                              type="button"
                              onClick={() => {
                                setSelectedLabCode(trend.parameter_code);
                                setViewMode('labs');
                              }}
                              className="flex items-center gap-3 rounded-full border border-slate-200 bg-white px-4 py-2 text-left shadow-sm hover:border-blue-400"
                            >
                              <span className="font-mono-clinical text-xs font-bold text-blue-700">
                                {trend.parameter_code}
                              </span>
                              <span className="font-mono-clinical text-xs font-bold text-slate-900">
                                {trend.latest_value} {trend.unit}
                              </span>
                            </button>
                          ))}
                      </div>
                    </div>

                    {/* Image 2 Bottom Floating Translucent Minimap + Controls */}
                    <div className="relative z-10 mt-6 flex flex-wrap items-end justify-between gap-3">
                      <div className="hidden sm:flex items-center gap-3 rounded-2xl bg-zinc-900/75 px-4 py-3 text-white backdrop-blur-md shadow-lg">
                        <div className="grid grid-cols-4 gap-1.5 w-28 opacity-80">
                          {filteredTimeline.slice(0, 8).map((ev) => (
                            <span
                              key={ev.id}
                              className={`h-2 rounded-full ${
                                ev.event_type === 'imaging' || ev.event_type === 'biopsy'
                                  ? 'bg-blue-400'
                                  : 'bg-zinc-400'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-[11px] font-medium text-zinc-200">
                          Canvas Overview · {filteredTimeline.length} nodes
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setViewMode('labs')}
                          title="Open 11-Lab Charts"
                          className="flex h-10 items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
                        >
                          <HeartPulse className="h-4 w-4 text-blue-600" />
                          11-Lab Charts
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewMode('structured')}
                          title="Open Structured Records"
                          className="flex h-10 items-center gap-1.5 rounded-full bg-blue-600 px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
                        >
                          <LayoutGrid className="h-4 w-4" />
                          Full Timeline
                        </button>
                        {categoryFilter !== 'all' && (
                          <button
                            type="button"
                            onClick={() => setCategoryFilter('all')}
                            aria-label="Reset filter"
                            className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-900 text-white shadow-sm hover:bg-zinc-800"
                          >
                            <Filter className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 11-BIOMARKER LAB TRENDS VIEW */}
            {viewMode === 'labs' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-slate-600">
                    Click any hepatic, renal, or hematologic parameter to inspect its longitudinal trajectory.
                  </p>
                  {hasPermission('labs:write') && (
                    <Button size="sm" onClick={() => setLabModalOpen(true)}>
                      <Plus className="h-3.5 w-3.5" />
                      Record Lab Value
                    </Button>
                  )}
                </div>

                {activeTrend && <LabTrendChart trend={activeTrend} />}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {data.lab_trends.map((trend) => {
                    const selected = trend.parameter_code === activeTrend?.parameter_code;
                    return (
                      <button
                        key={trend.parameter_code}
                        type="button"
                        onClick={() => setSelectedLabCode(trend.parameter_code)}
                        className={`rounded-2xl border p-4 text-left transition-all ${
                          selected
                            ? 'border-blue-600 bg-blue-50/70 shadow-2xs'
                            : 'border-slate-200 bg-white hover:border-blue-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-clinical text-xs font-bold text-slate-700">
                            {trend.parameter_code}
                          </span>
                          <Badge
                            tone={
                              trend.latest_flag === 'normal'
                                ? 'success'
                                : trend.latest_flag === 'high'
                                ? 'critical'
                                : 'warning'
                            }
                          >
                            {trend.latest_flag}
                          </Badge>
                        </div>
                        <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                          {trend.latest_value}{' '}
                          <span className="text-xs font-normal text-slate-500">{trend.unit}</span>
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {trend.delta !== null
                            ? `Delta: ${trend.delta > 0 ? '+' : ''}${trend.delta} vs prior`
                            : 'Single baseline reading'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STRUCTURED TIMELINE & REPORTS VIEW */}
            {viewMode === 'structured' && (
              <div className="space-y-5">
                <Card>
                  <CardHeader
                    title="Unified Chronological Patient 360° Timeline"
                    subtitle={`${data.patient.mrn} — ${data.patient.full_name} (${data.patient.primary_diagnosis})`}
                  />
                  <div className="divide-y divide-slate-100 p-5">
                    {data.timeline.map((ev) => (
                      <div key={ev.id} className="flex flex-wrap items-start justify-between gap-3 py-3.5">
                        <div className="space-y-1 max-w-3xl">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone="info">{ev.event_type.replace('_', ' ')}</Badge>
                            <span className="text-sm font-semibold text-slate-900">{ev.title}</span>
                          </div>
                          <p className="text-xs text-slate-600">{ev.subtitle}</p>
                        </div>
                        <div className="text-right text-xs">
                          <p className="font-mono-clinical text-slate-500">
                            {new Date(ev.occurred_at).toLocaleDateString()}
                          </p>
                          <Badge tone={ev.status === 'escalated' || ev.status === 'flagged' ? 'warning' : 'neutral'}>
                            {ev.status}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            )}
          </>
        )
      )}

      {/* Node Inspector Modal */}
      <dialog
        ref={inspectRef}
        aria-labelledby={inspectTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setInspectItem(null);
        }}
      >
        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 id={inspectTitleId} className="text-lg font-bold text-slate-900">
                {inspectItem?.title}
              </h1>
              <p className="text-xs text-slate-500">{inspectItem?.subtitle}</p>
            </div>
            {inspectItem && <Badge tone="info">{inspectItem.badge}</Badge>}
          </div>
          <pre className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-800 whitespace-pre-wrap font-mono-clinical">
            {JSON.stringify(inspectItem?.details || {}, null, 2)}
          </pre>
          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => setInspectItem(null)}>
              Close
            </Button>
          </div>
        </div>
      </dialog>

      {/* Add Lab Modal */}
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onCancel={(e) => {
          e.preventDefault();
          setLabModalOpen(false);
        }}
      >
        <form onSubmit={handleAddLab} className="p-6 space-y-4">
          <h1 id={titleId} className="text-lg font-bold text-slate-900">
            Record Laboratory Biomarker
          </h1>
          <div className="space-y-3">
            <div>
              <label htmlFor="lab-code" className="block text-xs font-medium text-slate-700">
                Parameter
              </label>
              <select
                id="lab-code"
                value={labParam}
                onChange={(e) => setLabParam(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              >
                {[
                  'BILIRUBIN',
                  'ALT',
                  'AST',
                  'ALP',
                  'GGT',
                  'ALBUMIN',
                  'INR',
                  'CREATININE',
                  'HAEMOGLOBIN',
                  'PLATELETS',
                  'SODIUM',
                ].map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="lab-val" className="block text-xs font-medium text-slate-700">
                Numeric Value
              </label>
              <input
                id="lab-val"
                type="number"
                step="0.01"
                required
                value={labValue}
                onChange={(e) => setLabValue(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setLabModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingLab}>
              Save Lab Result
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
