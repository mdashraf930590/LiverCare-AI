import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, Edit3, XCircle } from 'lucide-react';
import { ApiError, approvalsApi } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { EmptyState, ErrorBanner, SkeletonGrid } from '../components/ui/FeedbackStates';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function ApprovalCentrePage() {
  const { hasPermission } = useAuth();
  const { addToast } = useToast();
  const [statusFilter, setStatusFilter] = useState('all');
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Review / Edit dialog state
  const [reviewItem, setReviewItem] = useState<any>(null);
  const [editedJson, setEditedJson] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (reviewItem && !el.open) el.showModal();
    else if (!reviewItem && el.open) el.close();
  }, [reviewItem]);

  const loadApprovals = useCallback(() => {
    setLoading(true);
    setError('');
    approvalsApi
      .list(statusFilter)
      .then((res) => setItems(res.items))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load approval requests.'))
      .finally(() => setLoading(false));
  }, [statusFilter]);

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  const openReview = (item: any) => {
    setReviewItem(item);
    setEditedJson(JSON.stringify(item.generated_output, null, 2));
    setNotes('');
  };

  const submitDecision = async (decision: 'approve' | 'reject') => {
    if (!reviewItem) return;
    setSubmitting(true);
    try {
      let modified: Record<string, unknown> | undefined;
      if (decision === 'approve') {
        try {
          const parsed = JSON.parse(editedJson);
          if (JSON.stringify(parsed) !== JSON.stringify(reviewItem.generated_output)) {
            modified = parsed;
          }
        } catch {
          addToast('Modified JSON payload is invalid', 'error');
          setSubmitting(false);
          return;
        }
      }
      await approvalsApi.decide(reviewItem.id, {
        decision,
        modified_output: modified,
        reviewer_notes: notes,
      });
      addToast(
        decision === 'approve'
          ? 'Approved & executed with audit record'
          : 'Request rejected with audit record',
        decision === 'approve' ? 'success' : 'warning'
      );
      setReviewItem(null);
      loadApprovals();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Decision failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const canDecide = hasPermission('approvals:decide');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Human Approval &amp; Governance Centre</h1>
          <p className="mt-1 text-sm text-slate-500">
            Mandatory clinician sign-off gate for AI clinical summaries, discharge guidance, and bilingual communications.
          </p>
        </div>
        <select
          aria-label="Filter approval requests by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="all">All Requests</option>
          <option value="pending">Pending Review</option>
          <option value="executed">Approved &amp; Executed</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadApprovals} />}
      {loading ? (
        <SkeletonGrid count={3} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No approval requests"
          description="AI-generated clinical drafts requiring sign-off will appear here."
        />
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <Card key={item.id}>
              <CardHeader
                title={item.title}
                subtitle={`Agent: ${item.agent_name} · Category: ${item.category.replaceAll('_', ' ')}${
                  item.patient_mrn ? ` · Patient: ${item.patient_mrn}` : ''
                }`}
                action={
                  <Badge
                    tone={
                      item.status === 'executed' || item.status === 'approved'
                        ? 'success'
                        : item.status === 'rejected'
                        ? 'critical'
                        : 'warning'
                    }
                  >
                    {item.status}
                  </Badge>
                }
              />
              <div className="p-5 space-y-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-700">Original Request</p>
                  <p className="mt-0.5 text-slate-600">{item.original_request}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="font-semibold text-slate-800 mb-1">Generated AI Output</p>
                  <pre className="whitespace-pre-wrap font-mono-clinical text-[11px] text-slate-700">
                    {JSON.stringify(item.modified_output || item.generated_output, null, 2)}
                  </pre>
                </div>
                {item.reviewer_notes && (
                  <p className="text-slate-600">
                    <strong>Reviewer Notes:</strong> {item.reviewer_notes}
                  </p>
                )}
                {item.status === 'pending' && canDecide && (
                  <div className="flex justify-end">
                    <Button size="sm" onClick={() => openReview(item)}>
                      <Edit3 className="h-3.5 w-3.5" />
                      Review / Edit / Decide
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onCancel={(e) => {
          e.preventDefault();
          setReviewItem(null);
        }}
      >
        <div className="p-6 space-y-4">
          <h1 id={titleId} className="text-lg font-bold text-slate-900">
            Clinician Review &amp; Approval
          </h1>
          <p className="text-xs text-slate-600">{reviewItem?.title}</p>
          <div>
            <label htmlFor="ap-json" className="block text-xs font-medium text-slate-700">
              Review / Edit Structured Output (JSON)
            </label>
            <textarea
              id="ap-json"
              rows={8}
              value={editedJson}
              onChange={(e) => setEditedJson(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono-clinical text-xs"
            />
          </div>
          <div>
            <label htmlFor="ap-notes" className="block text-xs font-medium text-slate-700">
              Clinician Reviewer Notes
            </label>
            <input
              id="ap-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional clinical sign-off note or rejection reason"
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setReviewItem(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={submitting}
              onClick={() => submitDecision('reject')}
            >
              <XCircle className="h-4 w-4" />
              Reject
            </Button>
            <Button loading={submitting} onClick={() => submitDecision('approve')}>
              <CheckCircle2 className="h-4 w-4" />
              Approve &amp; Execute
            </Button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
