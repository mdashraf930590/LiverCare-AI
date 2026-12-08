import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, ShieldAlert } from 'lucide-react';
import { ApiError, workflowsApi } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ErrorBanner, SkeletonGrid } from '../components/ui/FeedbackStates';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function TransplantPage() {
  const { hasPermission } = useAuth();
  const { addToast } = useToast();
  const [phase, setPhase] = useState('all');
  const [guardrail, setGuardrail] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(() => {
    setLoading(true);
    setError('');
    workflowsApi
      .transplantList(phase)
      .then((res) => {
        setGuardrail(res.guardrail_notice);
        setItems(res.items);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load transplant workflows.'))
      .finally(() => setLoading(false));
  }, [phase]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleTask = async (ev: any, idx: number) => {
    const updatedTasks = ev.coordinator_tasks.map((t: any, i: number) =>
      i === idx ? { ...t, done: !t.done } : t
    );
    try {
      await workflowsApi.transplantUpdate(ev.id, { coordinator_tasks: updatedTasks });
      addToast('Coordinator task updated', 'success');
      loadData();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Update failed', 'error');
    }
  };

  const canWrite = hasPermission('transplant:write');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Liver Transplant Management</h1>
          <p className="mt-1 text-sm text-slate-500">
            Workup checklists, specialist clearances, MDT review tracking, and post-transplant coordination.
          </p>
        </div>
        <select
          aria-label="Filter transplant phase"
          value={phase}
          onChange={(e) => setPhase(e.target.value)}
          className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="all">All Phases</option>
          <option value="workup">Workup</option>
          <option value="mdt_review">MDT Review</option>
          <option value="waitlist_coordination">Waitlist Coordination</option>
          <option value="post_transplant">Post-Transplant</option>
        </select>
      </div>

      {guardrail && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-950">
          <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" />
          <span>{guardrail}</span>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={loadData} />}
      {loading ? (
        <SkeletonGrid count={3} />
      ) : (
        <div className="space-y-4">
          {items.map((ev) => (
            <Card key={ev.id}>
              <CardHeader
                title={`${ev.evaluation_code} — ${ev.patient?.name || 'Patient'} (${ev.patient?.mrn || ''})`}
                subtitle={`Pathway: ${ev.donor_pathway.replaceAll('_', ' ')} · Coordinator: ${ev.coordinator_name}`}
                action={
                  <div className="flex items-center gap-2">
                    <Badge tone={ev.meld_na_at_eval >= 22 ? 'critical' : 'info'}>
                      MELD-Na {ev.meld_na_at_eval}
                    </Badge>
                    <Badge tone="warning">{ev.mdt_review_status.replaceAll('_', ' ')}</Badge>
                  </div>
                }
              />
              <div className="grid grid-cols-1 gap-5 p-5 lg:grid-cols-3 text-xs">
                <div className="space-y-2">
                  <p className="font-semibold text-slate-800 uppercase tracking-wider">
                    Workup Investigations
                  </p>
                  {ev.investigations_checklist.map((inv: any, idx: number) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                    >
                      <span className="text-slate-700">{inv.item}</span>
                      <Badge tone={inv.status === 'completed' ? 'success' : 'warning'}>
                        {inv.status}
                      </Badge>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <p className="font-semibold text-slate-800 uppercase tracking-wider">
                    Clearances &amp; Missing Documents
                  </p>
                  {ev.specialist_clearances.map((cl: any, idx: number) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                    >
                      <span>{cl.specialty}</span>
                      <Badge tone={cl.status === 'cleared' ? 'success' : 'info'}>{cl.status}</Badge>
                    </div>
                  ))}
                  {ev.missing_documents.length > 0 && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">
                      <p className="font-semibold mb-1">Missing Documents:</p>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {ev.missing_documents.map((doc: string, idx: number) => (
                          <li key={idx}>{doc}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="font-semibold text-slate-800 uppercase tracking-wider">
                    Coordinator Tasks
                  </p>
                  {ev.coordinator_tasks.map((t: any, idx: number) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5"
                    >
                      <div className={t.done ? 'line-through text-slate-400' : 'text-slate-800'}>
                        <p className="font-medium">{t.task}</p>
                        <p className="text-[11px] text-slate-500">Due {t.due}</p>
                      </div>
                      {canWrite ? (
                        <Button size="sm" variant="secondary" onClick={() => toggleTask(ev, idx)}>
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          {t.done ? 'Reopen' : 'Done'}
                        </Button>
                      ) : (
                        t.done && <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
