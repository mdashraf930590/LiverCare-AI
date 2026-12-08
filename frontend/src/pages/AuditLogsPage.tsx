import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Search, ShieldCheck } from 'lucide-react';
import { ApiError, auditApi } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import { ErrorBanner, SkeletonGrid } from '../components/ui/FeedbackStates';
import { useToast } from '../context/ToastContext';
import type { AuditEventItem } from '../types';

export function AuditLogsPage() {
  const { addToast } = useToast();
  const [events, setEvents] = useState<AuditEventItem[]>([]);
  const [meta, setMeta] = useState({ page: 1, total_pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [chainResult, setChainResult] = useState<{
    valid: boolean;
    checked_count: number;
    broken_at_sequence: number | null;
  } | null>(null);
  const [error, setError] = useState('');

  const loadEvents = useCallback(() => {
    setLoading(true);
    setError('');
    auditApi
      .list({ search, status: statusFilter, page, page_size: 15 })
      .then((res) => {
        setEvents(res.items);
        setMeta(res.meta);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load audit logs.'))
      .finally(() => setLoading(false));
  }, [search, statusFilter, page]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const handleVerifyChain = async () => {
    setVerifying(true);
    try {
      const res = await auditApi.verify();
      setChainResult(res);
      addToast(
        res.valid
          ? `Audit chain verified (${res.checked_count} events intact)`
          : `Integrity break at sequence #${res.broken_at_sequence}`,
        res.valid ? 'success' : 'error'
      );
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Verification failed', 'error');
    } finally {
      setVerifying(false);
    }
  };

  const columns: ColumnDef<AuditEventItem>[] = [
    {
      key: 'seq',
      header: 'Seq',
      render: (e) => <span className="font-mono-clinical text-xs">#{e.sequence_number}</span>,
    },
    {
      key: 'action',
      header: 'Action',
      render: (e) => (
        <div>
          <p className="font-mono-clinical text-xs font-semibold text-slate-900">{e.action}</p>
          <p className="text-[11px] text-slate-500">
            {e.resource_type} {e.resource_id ? `(${e.resource_id.slice(0, 12)})` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (e) => (
        <div>
          <p className="text-xs font-medium text-slate-800">{e.actor_email}</p>
          <p className="text-[11px] text-slate-500">{e.actor_role}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (e) => (
        <Badge tone={e.status === 'success' ? 'success' : 'critical'}>{e.status}</Badge>
      ),
    },
    {
      key: 'hash',
      header: 'Tamper-Evident Hash',
      render: (e) => (
        <span className="font-mono-clinical text-[11px] text-slate-500">
          {e.event_hash.slice(0, 16)}…
        </span>
      ),
    },
    {
      key: 'time',
      header: 'Timestamp (UTC)',
      render: (e) => (
        <span className="font-mono-clinical text-xs text-slate-600">
          {new Date(e.created_at).toLocaleString()}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tamper-Evident Audit Logs</h1>
          <p className="mt-1 text-sm text-slate-500">
            Cryptographically hash-chained clinical access, auth, agent, and approval records.
          </p>
        </div>
        <Button onClick={handleVerifyChain} loading={verifying}>
          <ShieldCheck className="h-4 w-4" />
          Verify Hash Chain Integrity
        </Button>
      </div>

      {chainResult && (
        <div
          className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium ${
            chainResult.valid
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            {chainResult.valid
              ? `SHA-256 chain integrity verified across ${chainResult.checked_count} sequential audit records.`
              : `Tamper detected at sequence #${chainResult.broken_at_sequence}.`}
          </span>
        </div>
      )}

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <search className="flex-1 min-w-60">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setPage(1);
                loadEvents();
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
                placeholder="Search action, actor email, or resource type..."
                aria-label="Filter audit events"
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-4 text-sm focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </form>
          </search>
          <select
            aria-label="Filter by audit status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700"
          >
            <option value="all">All Statuses</option>
            <option value="success">Success</option>
            <option value="denied">Denied</option>
          </select>
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadEvents} />}

      {loading ? (
        <SkeletonGrid count={4} />
      ) : (
        <Card>
          <DataTable
            caption="Hash-chained hospital audit logs"
            columns={columns}
            rows={events}
            rowKey={(e) => e.id}
            page={meta.page}
            totalPages={meta.total_pages}
            totalItems={meta.total}
            onPageChange={setPage}
          />
        </Card>
      )}
    </div>
  );
}
