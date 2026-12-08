import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Microscope, Upload } from 'lucide-react';
import { ApiError, patientsApi, workflowsApi } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import { ErrorBanner, SkeletonGrid } from '../components/ui/FeedbackStates';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { PatientSummary } from '../types';

export function BiopsyPage() {
  const { hasPermission } = useAuth();
  const { addToast } = useToast();
  const [statusFilter, setStatusFilter] = useState('all');
  const [reports, setReports] = useState<any[]>([]);
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Ingest modal
  const [ingestOpen, setIngestOpen] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [site, setSite] = useState('Right Lobe Liver Core');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (ingestOpen && !el.open) el.showModal();
    else if (!ingestOpen && el.open) el.close();
  }, [ingestOpen]);

  const loadReports = useCallback(() => {
    setLoading(true);
    setError('');
    workflowsApi
      .biopsyList(statusFilter)
      .then((res) => setReports(res.items))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load biopsy reports.'))
      .finally(() => setLoading(false));
  }, [statusFilter]);

  useEffect(() => {
    loadReports();
    patientsApi.list({ page: 1, page_size: 50 }).then((res) => {
      setPatients(res.items);
      if (res.items.length > 0) setPatientId(res.items[0].id);
    });
  }, [loadReports]);

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !patientId) return;
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('patient_id', patientId);
      fd.append('specimen_site', site);
      fd.append('file', file);
      const created: any = await workflowsApi.biopsyIngest(fd);
      addToast(`Biopsy ${created.accession_number} extracted`, 'success', created.fibrosis_stage);
      setIngestOpen(false);
      setFile(null);
      loadReports();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Biopsy ingestion failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinalize = async (rep: any) => {
    try {
      await workflowsApi.biopsyUpdate(rep.id, {
        fibrosis_stage: rep.fibrosis_stage === 'Pending' ? 'F2 (Verified)' : rep.fibrosis_stage,
        inflammation_grade: rep.inflammation_grade === 'Pending' ? 'A2 (Verified)' : rep.inflammation_grade,
        status: 'final',
      });
      addToast(`Finalized biopsy ${rep.accession_number}`, 'success');
      loadReports();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Failed to finalize', 'error');
    }
  };

  const canWrite = hasPermission('biopsy:write');

  const columns: ColumnDef<any>[] = [
    {
      key: 'acc',
      header: 'Accession',
      render: (r) => (
        <div>
          <p className="font-mono-clinical text-xs font-bold text-blue-700">{r.accession_number}</p>
          <p className="text-[11px] text-slate-500">{new Date(r.biopsy_date).toLocaleDateString()}</p>
        </div>
      ),
    },
    {
      key: 'patient',
      header: 'Patient',
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-slate-900">{r.patient?.name}</p>
          <p className="font-mono-clinical text-[11px] text-slate-500">{r.patient?.mrn}</p>
        </div>
      ),
    },
    {
      key: 'staging',
      header: 'Metavir Staging',
      render: (r) => (
        <div className="space-y-0.5 text-xs">
          <p className="font-semibold text-slate-800">{r.fibrosis_stage}</p>
          <p className="text-slate-500">Activity: {r.inflammation_grade}</p>
        </div>
      ),
    },
    {
      key: 'summary',
      header: 'Histopathology Findings',
      render: (r) => <p className="max-w-sm text-xs text-slate-600 line-clamp-2">{r.histopathology_summary}</p>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <Badge tone={r.status === 'final' ? 'success' : 'warning'}>{r.status}</Badge>
      ),
    },
    {
      key: 'action',
      header: 'Pathology Review',
      align: 'right',
      render: (r) =>
        canWrite && r.status === 'pending' ? (
          <Button size="sm" onClick={() => handleFinalize(r)}>
            <Microscope className="h-3.5 w-3.5" />
            Verify &amp; Finalize
          </Button>
        ) : (
          <span className="text-[11px] text-slate-400">WSI Ready</span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Biopsy Intelligence</h1>
          <p className="mt-1 text-sm text-slate-500">
            PDF/OCR histopathology extraction, Metavir staging, serial comparison, and WSI readiness.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <select
            aria-label="Filter biopsy status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="all">All Reports</option>
            <option value="pending">Pending Sign-off</option>
            <option value="final">Finalized</option>
          </select>
          {canWrite && (
            <Button onClick={() => setIngestOpen(true)}>
              <Upload className="h-4 w-4" />
              Ingest Biopsy PDF / Scan
            </Button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadReports} />}
      {loading ? (
        <SkeletonGrid count={3} />
      ) : (
        <Card>
          <DataTable
            caption="Liver biopsy histopathology reports"
            columns={columns}
            rows={reports}
            rowKey={(r) => r.id}
          />
        </Card>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onCancel={(e) => {
          e.preventDefault();
          setIngestOpen(false);
        }}
      >
        <form onSubmit={handleIngest} className="p-6 space-y-4">
          <h1 id={titleId} className="text-lg font-bold text-slate-900">
            Ingest Liver Biopsy Report (PDF / OCR)
          </h1>
          <div className="space-y-3">
            <div>
              <label htmlFor="bx-pt" className="block text-xs font-medium text-slate-700">
                Patient
              </label>
              <select
                id="bx-pt"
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
              <label htmlFor="bx-site" className="block text-xs font-medium text-slate-700">
                Specimen Site
              </label>
              <input
                id="bx-site"
                value={site}
                onChange={(e) => setSite(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="bx-file" className="block text-xs font-medium text-slate-700">
                Biopsy File (.pdf, .png, .jpg, .txt)
              </label>
              <input
                id="bx-file"
                type="file"
                required
                accept=".pdf,.png,.jpg,.jpeg,.txt"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="mt-1 block w-full text-xs text-slate-600"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setIngestOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Extract &amp; Save Biopsy
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
