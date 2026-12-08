import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { ApiError, patientsApi, workflowsApi } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import { ErrorBanner, SkeletonGrid } from '../components/ui/FeedbackStates';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { PatientSummary } from '../types';

const OPD_DEPTS = [
  { value: 'all', label: 'All 5 Liver OPDs' },
  { value: 'hepatology', label: 'Hepatology OPD' },
  { value: 'gastroenterology', label: 'Gastroenterology OPD' },
  { value: 'liver_transplant', label: 'Transplant OPD' },
  { value: 'liver_surgery', label: 'Surgical / HPB OPD' },
  { value: 'post_transplant', label: 'Post-Transplant OPD' },
];

export function OpdSchedulingPage() {
  const { hasPermission } = useAuth();
  const { addToast } = useToast();
  const [dept, setDept] = useState('all');
  const [items, setItems] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [bookOpen, setBookOpen] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [bookDept, setBookDept] = useState('hepatology');
  const [doctor, setDoctor] = useState('Dr. Kavita Rao');
  const [scheduledAt, setScheduledAt] = useState(() =>
    new Date(Date.now() + 86400000).toISOString().slice(0, 16)
  );
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (bookOpen && !el.open) el.showModal();
    else if (!bookOpen && el.open) el.close();
  }, [bookOpen]);

  const loadOpd = useCallback(() => {
    setLoading(true);
    setError('');
    workflowsApi
      .opdList(dept, 'all')
      .then((res) => {
        setItems(res.items);
        setAnalytics(res.analytics);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load OPD schedule.'))
      .finally(() => setLoading(false));
  }, [dept]);

  useEffect(() => {
    loadOpd();
    patientsApi.list({ page: 1, page_size: 50 }).then((res) => {
      setPatients(res.items);
      if (res.items.length > 0) setPatientId(res.items[0].id);
    });
  }, [loadOpd]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await workflowsApi.opdCreate({
        patient_id: patientId,
        department: bookDept,
        doctor_name: doctor,
        scheduled_at: new Date(scheduledAt).toISOString(),
        duration_minutes: 20,
        slot_room: `${bookDept.slice(0, 3).toUpperCase()}-OPD-1`,
      });
      addToast('OPD appointment booked', 'success');
      setBookOpen(false);
      loadOpd();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Booking failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const updateStatus = async (appt: any, status: string) => {
    try {
      await workflowsApi.opdUpdate(appt.id, { status });
      addToast(`Appointment ${appt.appointment_code} -> ${status}`, 'success');
      loadOpd();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Update failed', 'error');
    }
  };

  const canWrite = hasPermission('opd:write');

  const columns: ColumnDef<any>[] = [
    {
      key: 'code',
      header: 'Slot',
      render: (a) => (
        <div>
          <p className="font-mono-clinical text-xs font-bold text-blue-700">{a.appointment_code}</p>
          <p className="text-[11px] text-slate-500">{a.slot_room}</p>
        </div>
      ),
    },
    {
      key: 'patient',
      header: 'Patient',
      render: (a) => (
        <div>
          <p className="text-xs font-semibold text-slate-900">{a.patient?.name}</p>
          <p className="font-mono-clinical text-[11px] text-slate-500">{a.patient?.mrn}</p>
        </div>
      ),
    },
    {
      key: 'dept',
      header: 'OPD & Doctor',
      render: (a) => (
        <div>
          <p className="text-xs font-medium capitalize text-slate-800">
            {a.department.replaceAll('_', ' ')}
          </p>
          <p className="text-[11px] text-slate-500">{a.doctor_name}</p>
        </div>
      ),
    },
    {
      key: 'time',
      header: 'Scheduled Time',
      render: (a) => (
        <span className="font-mono-clinical text-xs text-slate-700">
          {new Date(a.scheduled_at).toLocaleString()}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (a) => (
        <Badge
          tone={
            a.status === 'checked_in' || a.status === 'completed'
              ? 'success'
              : a.status === 'cancelled'
              ? 'critical'
              : 'info'
          }
        >
          {a.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (a) =>
        canWrite && a.status === 'scheduled' ? (
          <div className="flex justify-end gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => updateStatus(a, 'checked_in')}>
              Check-in
            </Button>
            <Button size="sm" variant="ghost" onClick={() => updateStatus(a, 'cancelled')}>
              Cancel
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">OPD Scheduling &amp; Slot Analytics</h1>
          <p className="mt-1 text-sm text-slate-500">
            Conflict-checked booking across Hepatology, GI, Transplant, Surgical, and Post-Transplant OPDs.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <select
            aria-label="Filter OPD department"
            value={dept}
            onChange={(e) => setDept(e.target.value)}
            className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm"
          >
            {OPD_DEPTS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
          {canWrite && (
            <Button onClick={() => setBookOpen(true)}>
              <CalendarPlus className="h-4 w-4" />
              Book OPD Slot
            </Button>
          )}
        </div>
      </div>

      {analytics && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs text-slate-500">Total Appointments</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{analytics.total}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Scheduled</p>
            <p className="mt-1 text-2xl font-bold text-blue-700">
              {analytics.by_status?.scheduled || 0}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Checked-in</p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {analytics.by_status?.checked_in || 0}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Cancelled</p>
            <p className="mt-1 text-2xl font-bold text-slate-700">
              {analytics.by_status?.cancelled || 0}
            </p>
          </Card>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={loadOpd} />}
      {loading ? (
        <SkeletonGrid count={3} />
      ) : (
        <Card>
          <DataTable
            caption="OPD appointments across specialised liver clinics"
            columns={columns}
            rows={items}
            rowKey={(a) => a.id}
          />
        </Card>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onCancel={(e) => {
          e.preventDefault();
          setBookOpen(false);
        }}
      >
        <form onSubmit={handleBook} className="p-6 space-y-4">
          <h1 id={titleId} className="text-lg font-bold text-slate-900">
            Book OPD Appointment (Conflict-Checked)
          </h1>
          <div className="space-y-3">
            <div>
              <label htmlFor="opd-pt" className="block text-xs font-medium text-slate-700">
                Patient
              </label>
              <select
                id="opd-pt"
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.mrn} — {p.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="opd-dept" className="block text-xs font-medium text-slate-700">
                  OPD Unit
                </label>
                <select
                  id="opd-dept"
                  value={bookDept}
                  onChange={(e) => setBookDept(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                >
                  {OPD_DEPTS.filter((d) => d.value !== 'all').map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="opd-doc" className="block text-xs font-medium text-slate-700">
                  Doctor
                </label>
                <select
                  id="opd-doc"
                  value={doctor}
                  onChange={(e) => setDoctor(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                >
                  <option value="Dr. Kavita Rao">Dr. Kavita Rao</option>
                  <option value="Dr. Vikram Deshmukh">Dr. Vikram Deshmukh</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="opd-dt" className="block text-xs font-medium text-slate-700">
                Appointment Time
              </label>
              <input
                id="opd-dt"
                type="datetime-local"
                required
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setBookOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Book Appointment
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
