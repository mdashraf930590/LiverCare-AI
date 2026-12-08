import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { HeartPulse, Plus, Search, ShieldAlert } from 'lucide-react';
import { ApiError, patientsApi } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import { EmptyState, ErrorBanner, SkeletonGrid, SyntheticBanner } from '../components/ui/FeedbackStates';
import { useAuth } from '../context/AuthContext';
import { HOSPITAL_DEPARTMENTS, useDepartment } from '../context/DepartmentContext';
import { useToast } from '../context/ToastContext';
import type { PatientSummary } from '../types';

export function ClinicalRecordsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { department } = useDepartment();
  const { hasPermission } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [search, setSearch] = useState(searchParams.get('q') || '');
  const [careStatus, setCareStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [meta, setMeta] = useState({ page: 1, total_pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Modal state for new patient registration
  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    mrn: 'LC-SYN-1009',
    full_name: '',
    date_of_birth: '1975-06-15',
    gender: 'Male',
    blood_group: 'O+',
    primary_department: 'hepatology',
    primary_diagnosis: '',
    etiology: '',
    meld_na_score: '14',
    child_pugh_class: 'B',
  });
  const dialogRef = useRef<HTMLDialogElement>(null);
  const modalTitleId = useId();

  useEffect(() => {
    const qParam = searchParams.get('q');
    if (qParam !== null && qParam !== search) {
      setSearch(qParam);
    }
  }, [searchParams]);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (createOpen && !el.open) el.showModal();
    else if (!createOpen && el.open) el.close();
  }, [createOpen]);

  const loadPatients = useCallback(() => {
    setLoading(true);
    setError('');
    patientsApi
      .list({ search, department, care_status: careStatus, page, page_size: 10 })
      .then((res) => {
        setPatients(res.items);
        setMeta(res.meta);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to fetch records.'))
      .finally(() => setLoading(false));
  }, [search, department, careStatus, page]);

  useEffect(() => {
    loadPatients();
  }, [loadPatients]);

  const handleCreatePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await patientsApi.create({
        ...form,
        meld_na_score: form.meld_na_score ? Number(form.meld_na_score) : null,
      });
      addToast('Synthetic patient registered', 'success');
      setCreateOpen(false);
      loadPatients();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Registration failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const isDeid = patients.some((p) => p.is_deidentified_view);

  const columns: ColumnDef<PatientSummary>[] = [
    {
      key: 'mrn',
      header: 'MRN / Code',
      render: (p) => (
        <span className="font-mono-clinical text-xs font-semibold text-blue-700">{p.mrn}</span>
      ),
    },
    {
      key: 'name',
      header: 'Patient',
      render: (p) => (
        <div>
          <p className="font-semibold text-slate-900">{p.full_name}</p>
          <p className="text-xs text-slate-500">
            {p.gender} · Blood {p.blood_group} · Lang {p.preferred_language.toUpperCase()}
          </p>
        </div>
      ),
    },
    {
      key: 'diagnosis',
      header: 'Primary Diagnosis',
      render: (p) => (
        <div className="max-w-xs">
          <p className="text-xs font-medium text-slate-800">{p.primary_diagnosis}</p>
          <p className="text-[11px] text-slate-500">{p.etiology}</p>
        </div>
      ),
    },
    {
      key: 'scores',
      header: 'MELD-Na / CTP',
      render: (p) => (
        <div className="flex items-center gap-1.5">
          <Badge tone={(p.meld_na_score || 0) >= 20 ? 'critical' : 'info'}>
            MELD {p.meld_na_score ?? 'N/A'}
          </Badge>
          {p.child_pugh_class && <Badge tone="neutral">CTP {p.child_pugh_class}</Badge>}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Care Status',
      render: (p) => (
        <Badge
          tone={
            p.care_status === 'icu_inpatient'
              ? 'critical'
              : p.care_status === 'transplant_evaluation'
              ? 'warning'
              : 'success'
          }
        >
          {p.care_status.replaceAll('_', ' ')}
        </Badge>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (p) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/patient-360?patientId=${p.id}`);
          }}
        >
          <HeartPulse className="h-3.5 w-3.5 text-blue-700" />
          Patient 360°
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Clinical Records Registry</h1>
          <p className="mt-1 text-sm text-slate-500">
            Searchable hepatology, transplant, surgical, and post-transplant synthetic cohort.
          </p>
        </div>
        {hasPermission('patients:write') && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Register Synthetic Patient
          </Button>
        )}
      </div>

      <SyntheticBanner />

      {isDeid && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
          <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" />
          <span>
            <strong>Researcher Least-Privilege Mode Active:</strong> Direct patient identifiers are
            masked (<span className="font-mono-clinical">Subject DEID-*</span>) and only
            research-consented cohorts are visible.
          </span>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <search className="flex-1 min-w-60">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setPage(1);
                setSearchParams(search ? { q: search } : {});
                loadPatients();
              }}
              className="relative"
            >
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Filter by MRN, patient name, diagnosis, or etiology..."
                aria-label="Filter patient records"
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-4 text-sm focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </form>
          </search>

          <div>
            <label htmlFor="care-status-filter" className="sr-only">
              Care status filter
            </label>
            <select
              id="care-status-filter"
              value={careStatus}
              onChange={(e) => {
                setCareStatus(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700"
            >
              <option value="all">All Care Statuses</option>
              <option value="outpatient">Outpatient</option>
              <option value="transplant_evaluation">Transplant Evaluation</option>
              <option value="post_transplant">Post-Transplant</option>
              <option value="icu_inpatient">ICU Inpatient</option>
              <option value="surgical_workup">Surgical Workup</option>
              <option value="daycare_procedure">Daycare Procedure</option>
            </select>
          </div>
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadPatients} />}

      {loading ? (
        <SkeletonGrid count={4} />
      ) : patients.length === 0 ? (
        <EmptyState
          title="No matching patient records"
          description="Adjust your search query, department selector, or care status filter."
        />
      ) : (
        <Card>
          <DataTable
            caption="Synthetic liver hospital patient records"
            columns={columns}
            rows={patients}
            rowKey={(p) => p.id}
            page={meta.page}
            totalPages={meta.total_pages}
            totalItems={meta.total}
            onPageChange={setPage}
            onRowClick={(p) => navigate(`/patient-360?patientId=${p.id}`)}
          />
        </Card>
      )}

      {/* Native Accessible Registration Dialog */}
      <dialog
        ref={dialogRef}
        aria-labelledby={modalTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setCreateOpen(false);
        }}
      >
        <form onSubmit={handleCreatePatient} className="p-6 space-y-4">
          <h1 id={modalTitleId} className="text-lg font-bold text-slate-900">
            Register Synthetic Patient Record
          </h1>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="p-mrn" className="block text-xs font-medium text-slate-700">
                Synthetic MRN
              </label>
              <input
                id="p-mrn"
                required
                value={form.mrn}
                onChange={(e) => setForm({ ...form, mrn: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="p-name" className="block text-xs font-medium text-slate-700">
                Full Name (Fictional)
              </label>
              <input
                id="p-name"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="e.g. Mohan Lal (Synthetic)"
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="p-dob" className="block text-xs font-medium text-slate-700">
                Date of Birth
              </label>
              <input
                id="p-dob"
                type="date"
                required
                value={form.date_of_birth}
                onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="p-dept" className="block text-xs font-medium text-slate-700">
                Primary Department
              </label>
              <select
                id="p-dept"
                value={form.primary_department}
                onChange={(e) => setForm({ ...form, primary_department: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              >
                {HOSPITAL_DEPARTMENTS.filter((d) => d.value !== 'all').map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="p-dx" className="block text-xs font-medium text-slate-700">
              Primary Liver Diagnosis
            </label>
            <input
              id="p-dx"
              required
              value={form.primary_diagnosis}
              onChange={(e) => setForm({ ...form, primary_diagnosis: e.target.value })}
              placeholder="e.g. Compensated MASLD Cirrhosis"
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Save Synthetic Patient
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
