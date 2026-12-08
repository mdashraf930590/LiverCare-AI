import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CalendarPlus, CheckCircle2 } from 'lucide-react';
import { ApiError, patientsApi, workflowsApi } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import { ErrorBanner, SkeletonGrid } from '../components/ui/FeedbackStates';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { PatientSummary } from '../types';

export function EndoscopyPage() {
  const { hasPermission } = useAuth();
  const { addToast } = useToast();
  const [statusFilter, setStatusFilter] = useState('all');
  const [items, setItems] = useState<any[]>([]);
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [procType, setProcType] = useState('Upper GI Endoscopy + EVL Surveillance');
  const [procDate, setProcDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (createOpen && !el.open) el.showModal();
    else if (!createOpen && el.open) el.close();
  }, [createOpen]);

  const loadProcedures = useCallback(() => {
    setLoading(true);
    setError('');
    workflowsApi
      .endoscopyList(statusFilter)
      .then((res) => setItems(res.items))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load endoscopy procedures.'))
      .finally(() => setLoading(false));
  }, [statusFilter]);

  useEffect(() => {
    loadProcedures();
    patientsApi.list({ page: 1, page_size: 50 }).then((res) => {
      setPatients(res.items);
      if (res.items.length > 0) setPatientId(res.items[0].id);
    });
  }, [loadProcedures]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await workflowsApi.endoscopyCreate({
        patient_id: patientId,
        procedure_type: procType,
        procedure_date: new Date(procDate).toISOString(),
        prep_status: 'prep_instructions_sent',
        consent_signed: false,
      });
      addToast('Endoscopy procedure scheduled', 'success');
      setCreateOpen(false);
      loadProcedures();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Failed to schedule', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const markConsent = async (proc: any) => {
    try {
      await workflowsApi.endoscopyUpdate(proc.id, {
        consent_signed: true,
        prep_status: 'npo_verified',
      });
      addToast(`Consent & NPO verified for ${proc.procedure_code}`, 'success');
      loadProcedures();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Update failed', 'error');
    }
  };

  const markCompleted = async (proc: any) => {
    try {
      await workflowsApi.endoscopyUpdate(proc.id, {
        status: 'completed',
        findings: proc.findings || 'Procedure completed cleanly; report verified in Endoscopy Suite.',
      });
      addToast(`Completed ${proc.procedure_code}`, 'success');
      loadProcedures();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Update failed', 'error');
    }
  };

  const canWrite = hasPermission('endoscopy:write');

  const columns: ColumnDef<any>[] = [
    {
      key: 'code',
      header: 'Procedure',
      render: (e) => (
        <div>
          <p className="font-mono-clinical text-xs font-bold text-blue-700">{e.procedure_code}</p>
          <p className="text-xs font-semibold text-slate-900">{e.procedure_type}</p>
        </div>
      ),
    },
    {
      key: 'patient',
      header: 'Patient',
      render: (e) => (
        <div>
          <p className="text-xs font-medium text-slate-800">{e.patient?.name}</p>
          <p className="font-mono-clinical text-[11px] text-slate-500">{e.patient?.mrn}</p>
        </div>
      ),
    },
    {
      key: 'prep',
      header: 'Prep & Consent',
      render: (e) => (
        <div className="flex flex-wrap gap-1.5">
          <Badge tone="info">{e.prep_status}</Badge>
          <Badge tone={e.consent_signed ? 'success' : 'critical'}>
            {e.consent_signed ? 'Consent Signed' : 'Consent Pending'}
          </Badge>
        </div>
      ),
    },
    {
      key: 'findings',
      header: 'Findings / Notes',
      render: (e) => <p className="max-w-xs text-xs text-slate-600 line-clamp-2">{e.findings}</p>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (e) => (
        <Badge tone={e.status === 'completed' ? 'success' : 'warning'}>{e.status}</Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Workflow',
      align: 'right',
      render: (e) =>
        canWrite ? (
          <div className="flex justify-end gap-1.5">
            {!e.consent_signed && (
              <Button size="sm" variant="secondary" onClick={() => markConsent(e)}>
                Verify Consent
              </Button>
            )}
            {e.status === 'scheduled' && (
              <Button size="sm" onClick={() => markCompleted(e)}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Complete
              </Button>
            )}
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Endoscopy Workflow Management</h1>
          <p className="mt-1 text-sm text-slate-500">
            Upper GI, EVL, and ERCP procedure scheduling, NPO preparation, consent tracking, and report capture.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <select
            aria-label="Filter endoscopy status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="all">All Procedures</option>
            <option value="scheduled">Scheduled</option>
            <option value="completed">Completed</option>
          </select>
          {canWrite && (
            <Button onClick={() => setCreateOpen(true)}>
              <CalendarPlus className="h-4 w-4" />
              Schedule Endoscopy
            </Button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadProcedures} />}
      {loading ? (
        <SkeletonGrid count={3} />
      ) : (
        <Card>
          <DataTable
            caption="Endoscopy procedures and consent status"
            columns={columns}
            rows={items}
            rowKey={(e) => e.id}
          />
        </Card>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onCancel={(e) => {
          e.preventDefault();
          setCreateOpen(false);
        }}
      >
        <form onSubmit={handleSchedule} className="p-6 space-y-4">
          <h1 id={titleId} className="text-lg font-bold text-slate-900">
            Schedule Endoscopy Procedure
          </h1>
          <div className="space-y-3">
            <div>
              <label htmlFor="en-pt" className="block text-xs font-medium text-slate-700">
                Patient
              </label>
              <select
                id="en-pt"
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
            <div>
              <label htmlFor="en-type" className="block text-xs font-medium text-slate-700">
                Procedure Type
              </label>
              <input
                id="en-type"
                required
                value={procType}
                onChange={(e) => setProcType(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="en-dt" className="block text-xs font-medium text-slate-700">
                Scheduled Date &amp; Time
              </label>
              <input
                id="en-dt"
                type="datetime-local"
                required
                value={procDate}
                onChange={(e) => setProcDate(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Confirm Slot
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
