import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, Plus, ShieldAlert } from 'lucide-react';
import { ApiError, patientsApi, workflowsApi } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ErrorBanner, SkeletonGrid } from '../components/ui/FeedbackStates';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { PatientSummary } from '../types';

export function FollowUpPage() {
  const { hasPermission } = useAuth();
  const { addToast } = useToast();
  const [statusFilter, setStatusFilter] = useState('all');
  const [guardrail, setGuardrail] = useState('');
  const [tasks, setTasks] = useState<any[]>([]);
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create bilingual task dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [title, setTitle] = useState('');
  const [instructionsEn, setInstructionsEn] = useState('');
  const [instructionsHi, setInstructionsHi] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const createRef = useRef<HTMLDialogElement>(null);
  const createTitleId = useId();

  // Escalation dialog
  const [escalateTask, setEscalateTask] = useState<any>(null);
  const [symptom, setSymptom] = useState('');
  const escRef = useRef<HTMLDialogElement>(null);
  const escTitleId = useId();

  useEffect(() => {
    const el = createRef.current;
    if (!el) return;
    if (createOpen && !el.open) el.showModal();
    else if (!createOpen && el.open) el.close();
  }, [createOpen]);

  useEffect(() => {
    const el = escRef.current;
    if (!el) return;
    if (escalateTask && !el.open) el.showModal();
    else if (!escalateTask && el.open) el.close();
  }, [escalateTask]);

  const loadTasks = useCallback(() => {
    setLoading(true);
    setError('');
    workflowsApi
      .followupList(statusFilter)
      .then((res) => {
        setGuardrail(res.guardrail_notice);
        setTasks(res.items);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load follow-up tasks.'))
      .finally(() => setLoading(false));
  }, [statusFilter]);

  useEffect(() => {
    loadTasks();
    patientsApi.list({ page: 1, page_size: 50 }).then((res) => {
      setPatients(res.items);
      if (res.items.length > 0) setPatientId(res.items[0].id);
    });
  }, [loadTasks]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await workflowsApi.followupCreate({
        patient_id: patientId,
        title,
        due_at: new Date(Date.now() + 86400000 * 3).toISOString(),
        priority: 'high',
        preferred_language: 'hi',
        instructions_en: instructionsEn,
        instructions_hi: instructionsHi,
      });
      addToast('Follow-up drafted & queued for clinician approval', 'warning');
      setCreateOpen(false);
      setTitle('');
      setInstructionsEn('');
      setInstructionsHi('');
      loadTasks();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Creation failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEscalate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!escalateTask || !symptom.trim()) return;
    setSubmitting(true);
    try {
      await workflowsApi.followupEscalate(escalateTask.id, {
        warning_symptoms: [symptom.trim()],
        escalate_to: 'Dr. Kavita Rao',
      });
      addToast('Warning symptom escalated to duty hepatologist', 'warning');
      setEscalateTask(null);
      setSymptom('');
      loadTasks();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Escalation failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const canWrite = hasPermission('followup:write');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Patient Follow-up &amp; Bilingual Care</h1>
          <p className="mt-1 text-sm text-slate-500">
            Clinician-approved English &amp; Hindi instructions, pending investigation tracking, and symptom escalation.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <select
            aria-label="Filter follow-up status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="all">All Follow-ups</option>
            <option value="escalated">Escalated</option>
            <option value="overdue">Overdue</option>
            <option value="pending">Pending</option>
          </select>
          {canWrite && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Draft Bilingual Follow-up
            </Button>
          )}
        </div>
      </div>

      {guardrail && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-950">
          <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" />
          <span>{guardrail}</span>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={loadTasks} />}
      {loading ? (
        <SkeletonGrid count={3} />
      ) : (
        <div className="space-y-4">
          {tasks.map((t) => (
            <Card key={t.id}>
              <CardHeader
                title={`${t.title} — ${t.patient?.name || ''} (${t.patient?.mrn || ''})`}
                subtitle={`Due: ${new Date(t.due_at).toLocaleDateString()} · Preferred Lang: ${t.preferred_language.toUpperCase()}`}
                action={
                  <div className="flex items-center gap-2">
                    <Badge tone={t.approved_by_clinician ? 'success' : 'warning'}>
                      {t.approved_by_clinician ? 'Clinician Approved' : 'Awaiting Approval'}
                    </Badge>
                    <Badge
                      tone={
                        t.status === 'escalated'
                          ? 'critical'
                          : t.status === 'overdue'
                          ? 'warning'
                          : 'info'
                      }
                    >
                      {t.status}
                    </Badge>
                  </div>
                }
              />
              <div className="p-5 space-y-3 text-xs">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <p className="font-semibold text-slate-800 mb-1">English Instructions</p>
                    <p className="text-slate-700 leading-relaxed">{t.instructions_en}</p>
                  </div>
                  <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3.5">
                    <p className="font-semibold text-blue-900 mb-1">Hindi Instructions (हिन्दी निर्देश)</p>
                    <p className="text-slate-800 leading-relaxed">{t.instructions_hi}</p>
                  </div>
                </div>

                {t.warning_symptoms_reported.length > 0 && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-900">
                    <span className="flex items-center gap-2 font-medium">
                      <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
                      Warning Symptoms: {t.warning_symptoms_reported.join(', ')} (Escalated to:{' '}
                      {t.escalated_to || 'Duty Physician'})
                    </span>
                  </div>
                )}

                {canWrite && (
                  <div className="flex justify-end">
                    <Button size="sm" variant="danger" onClick={() => setEscalateTask(t)}>
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Log &amp; Escalate Warning Symptom
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <dialog
        ref={createRef}
        aria-labelledby={createTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setCreateOpen(false);
        }}
      >
        <form onSubmit={handleCreate} className="p-6 space-y-4">
          <h1 id={createTitleId} className="text-lg font-bold text-slate-900">
            Draft Bilingual Follow-up (Queued for Clinician Approval)
          </h1>
          <div className="space-y-3">
            <div>
              <label htmlFor="fu-pt" className="block text-xs font-medium text-slate-700">
                Patient
              </label>
              <select
                id="fu-pt"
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
              <label htmlFor="fu-title" className="block text-xs font-medium text-slate-700">
                Follow-up Title
              </label>
              <input
                id="fu-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="fu-en" className="block text-xs font-medium text-slate-700">
                English Guidance
              </label>
              <textarea
                id="fu-en"
                rows={2}
                required
                value={instructionsEn}
                onChange={(e) => setInstructionsEn(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="fu-hi" className="block text-xs font-medium text-slate-700">
                Hindi Guidance (optional — auto-drafted safety default if left blank)
              </label>
              <textarea
                id="fu-hi"
                rows={2}
                value={instructionsHi}
                onChange={(e) => setInstructionsHi(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Submit for Approval
            </Button>
          </div>
        </form>
      </dialog>

      <dialog
        ref={escRef}
        aria-labelledby={escTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setEscalateTask(null);
        }}
      >
        <form onSubmit={handleEscalate} className="p-6 space-y-4">
          <h1 id={escTitleId} className="text-lg font-bold text-slate-900">
            Escalate Patient Warning Symptom
          </h1>
          <p className="text-xs text-slate-600">
            Immediate alert will be dispatched to the attending hepatologist without modifying medications.
          </p>
          <div>
            <label htmlFor="esc-symp" className="block text-xs font-medium text-slate-700">
              Reported Red-Flag Symptom
            </label>
            <input
              id="esc-symp"
              required
              value={symptom}
              onChange={(e) => setSymptom(e.target.value)}
              placeholder="e.g. Melena / Fever 101.2°F / Confusion"
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEscalateTask(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={submitting}>
              Escalate to Doctor
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
