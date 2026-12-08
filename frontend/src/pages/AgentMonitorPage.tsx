import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { agentsApi, ApiError } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import { ErrorBanner, SkeletonGrid } from '../components/ui/FeedbackStates';
import type { AgentExecutionSummary } from '../types';

export function AgentMonitorPage() {
  const [executions, setExecutions] = useState<AgentExecutionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadExecutions = useCallback(() => {
    setLoading(true);
    setError('');
    agentsApi
      .executions(30)
      .then(setExecutions)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to fetch executions.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadExecutions();
  }, [loadExecutions]);

  const columns: ColumnDef<AgentExecutionSummary>[] = [
    {
      key: 'intent',
      header: 'Intent & Prompt',
      render: (e) => (
        <div className="max-w-sm">
          <p className="font-mono-clinical text-xs font-semibold text-blue-700">{e.detected_intent}</p>
          <p className="mt-0.5 text-xs text-slate-700 line-clamp-2">{e.request_text}</p>
        </div>
      ),
    },
    {
      key: 'agents',
      header: 'Routed Agents',
      render: (e) => (
        <div className="flex flex-wrap gap-1">
          {e.routed_agents.map((a) => (
            <Badge key={a} tone="info">
              {a}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: 'tools',
      header: 'Tool Calls',
      render: (e) => (
        <span className="text-xs text-slate-700">
          {e.tool_invocations.length} call(s) (
          {e.tool_invocations.filter((t) => t.rbac_authorized).length} OK)
        </span>
      ),
    },
    {
      key: 'metrics',
      header: 'Latency / Tokens',
      render: (e) => (
        <span className="font-mono-clinical text-xs text-slate-600">
          {e.latency_ms} ms · {e.token_usage} tok
        </span>
      ),
    },
    {
      key: 'provider',
      header: 'Provider',
      render: (e) => <Badge tone="neutral">{e.llm_provider}</Badge>,
    },
    {
      key: 'time',
      header: 'Timestamp',
      render: (e) => (
        <span className="font-mono-clinical text-xs text-slate-500">
          {new Date(e.created_at).toLocaleString()}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Agent Activity Monitor</h1>
          <p className="mt-1 text-sm text-slate-500">
            LangGraph execution traces, routing telemetry, token usage, and RBAC tool authorization logs.
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={loadExecutions} loading={loading}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadExecutions} />}
      {loading ? (
        <SkeletonGrid count={4} />
      ) : (
        <Card>
          <DataTable
            caption="Recent LangGraph agent executions"
            columns={columns}
            rows={executions}
            rowKey={(e) => e.id}
          />
        </Card>
      )}
    </div>
  );
}
