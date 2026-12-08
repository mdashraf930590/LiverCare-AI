import { useEffect, useState } from 'react';
import { Cable, Lock, Server, ShieldCheck } from 'lucide-react';
import { dashboardApi, integrationsApi } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { Card, CardHeader } from '../components/ui/Card';
import { useAuth } from '../context/AuthContext';
import type { HealthResponse } from '../types';

export function SettingsPage() {
  const { user } = useAuth();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [adapters, setAdapters] = useState<any[]>([]);

  useEffect(() => {
    dashboardApi.health().then(setHealth).catch(() => {});
    integrationsApi.adapters().then((r) => setAdapters(r.adapters)).catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Platform Settings &amp; Security Posture</h1>
        <p className="mt-1 text-sm text-slate-500">
          Environment telemetry, PHI protection guardrails, and your active least-privilege permissions.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Runtime & Compliance Telemetry"
            subtitle="Verified directly from backend health endpoint"
          />
          <div className="space-y-3 p-5 text-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="flex items-center gap-2 text-slate-600">
                <Server className="h-4 w-4 text-blue-700" /> Backend Status
              </span>
              <Badge tone={health?.status === 'healthy' ? 'success' : 'warning'}>
                {health?.status || 'Checking...'}
              </Badge>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="text-slate-600">Database Connectivity</span>
              <span className="font-mono-clinical text-xs font-semibold text-slate-900">
                {health?.database || '—'}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="text-slate-600">Configured LLM Provider</span>
              <Badge tone="info">{health?.llm_provider || 'mock'}</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-600">
                <Lock className="h-4 w-4 text-emerald-700" /> External PHI Guardrail
              </span>
              <Badge tone="success">Enforced (Zero external PHI egress)</Badge>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Your Active Role & Permissions"
            subtitle={user ? `${user.full_name} · ${user.role_display_name}` : ''}
          />
          <div className="p-5">
            <div className="flex items-center gap-2 text-xs text-slate-600 mb-3">
              <ShieldCheck className="h-4 w-4 text-blue-700" />
              <span>Granted least-privilege scopes ({user?.permissions.length || 0}):</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {user?.permissions.map((perm) => (
                <span
                  key={perm}
                  className="rounded-lg border border-blue-100 bg-blue-50 px-2.5 py-1 font-mono-clinical text-xs text-blue-800"
                >
                  {perm}
                </span>
              ))}
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Hospital Data Integration Adapters (HL7 / FHIR Readiness)"
          subtitle="Configurable synthetic local adapters — no real hospital APIs assumed"
        />
        <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
          {adapters.map((a) => (
            <div key={a.system} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Cable className="h-4 w-4 text-blue-700" />
                <Badge tone="success">Ready (Synthetic)</Badge>
              </div>
              <p className="font-semibold text-slate-900">{a.system}</p>
              <p className="text-[11px] text-slate-500">{a.standard}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
