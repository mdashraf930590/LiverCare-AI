import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Layers } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { SyntheticBanner } from '../components/ui/FeedbackStates';

export function ModuleScaffoldPage({
  title,
  phaseLabel,
  description,
  capabilities,
}: {
  title: string;
  phaseLabel: string;
  description: string;
  capabilities: string[];
}) {
  const navigate = useNavigate();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
            <Badge tone="info">{phaseLabel}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">{description}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => navigate('/dashboard')}>
          <ArrowLeft className="h-4 w-4" />
          Back to Overview
        </Button>
      </div>

      <SyntheticBanner />

      <Card className="p-6">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <Layers className="h-5 w-5" />
          </div>
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Module Architecture &amp; Scheduled Delivery Scope
            </h2>
            <p className="text-sm text-slate-600">
              Backend database schema and RBAC gates for this module are active. Full interactive
              workflows and AI agent endpoints are scheduled for progressive build-out in{' '}
              <strong>{phaseLabel}</strong>:
            </p>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs text-slate-700">
              {capabilities.map((cap) => (
                <li
                  key={cap}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-medium"
                >
                  {cap}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>
    </div>
  );
}
