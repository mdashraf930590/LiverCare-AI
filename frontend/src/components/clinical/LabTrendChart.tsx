import type { LabParameterTrend } from '../../types';
import { Badge } from '../ui/Badge';

export function LabTrendChart({ trend }: { trend: LabParameterTrend }) {
  const width = 560;
  const height = 200;
  const padX = 48;
  const padY = 24;

  const vals = trend.points.map((p) => p.value_numeric);
  const minVal = Math.min(...vals, trend.reference_low ?? Infinity);
  const maxVal = Math.max(...vals, trend.reference_high ?? -Infinity);
  const span = Math.max(0.5, maxVal - minVal);
  const yMin = minVal - span * 0.15;
  const yMax = maxVal + span * 0.15;

  const scaleY = (v: number) => {
    const ratio = (v - yMin) / Math.max(0.001, yMax - yMin);
    return height - padY - ratio * (height - padY * 2);
  };

  const scaleX = (idx: number) => {
    if (trend.points.length <= 1) return width / 2;
    return padX + (idx / (trend.points.length - 1)) * (width - padX * 2);
  };

  const polylinePoints = trend.points
    .map((p, idx) => `${scaleX(idx).toFixed(1)},${scaleY(p.value_numeric).toFixed(1)}`)
    .join(' ');

  const refTop =
    trend.reference_high !== null ? scaleY(trend.reference_high) : null;
  const refBottom =
    trend.reference_low !== null ? scaleY(trend.reference_low) : null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{trend.parameter_name}</h3>
          <p className="text-xs text-slate-500">
            Reference: {trend.reference_low ?? '—'} – {trend.reference_high ?? '—'} {trend.unit}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono-clinical text-lg font-bold text-slate-900">
            {trend.latest_value} {trend.unit}
          </span>
          <Badge
            tone={
              trend.latest_flag === 'normal'
                ? 'success'
                : trend.latest_flag === 'high'
                ? 'critical'
                : 'warning'
            }
          >
            {trend.latest_flag}
          </Badge>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-48 overflow-visible"
        role="img"
        aria-label={`Longitudinal trend for ${trend.parameter_name}`}
      >
        {/* Reference normal band */}
        {refTop !== null && refBottom !== null && (
          <rect
            x={padX}
            y={Math.min(refTop, refBottom)}
            width={width - padX * 2}
            height={Math.abs(refBottom - refTop)}
            fill="#ECFDF5"
            opacity="0.85"
          />
        )}

        {/* Horizontal axis lines */}
        <line x1={padX} y1={padY} x2={padX} y2={height - padY} stroke="#CBD5E1" strokeWidth="1" />
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="#CBD5E1"
          strokeWidth="1"
        />

        {/* Trend line */}
        {trend.points.length > 1 && (
          <polyline
            fill="none"
            stroke="#1D4ED8"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePoints}
          />
        )}

        {/* Data points & labels */}
        {trend.points.map((pt, idx) => {
          const cx = scaleX(idx);
          const cy = scaleY(pt.value_numeric);
          const isNormal = pt.abnormal_flag === 'normal';
          return (
            <g key={pt.collected_at}>
              <circle
                cx={cx}
                cy={cy}
                r="5"
                fill={isNormal ? '#059669' : '#DC2626'}
                stroke="#FFFFFF"
                strokeWidth="2"
              />
              <text
                x={cx}
                y={cy - 10}
                textAnchor="middle"
                className="fill-slate-800 text-[11px] font-semibold"
              >
                {pt.value_numeric}
              </text>
              <text
                x={cx}
                y={height - 6}
                textAnchor="middle"
                className="fill-slate-500 text-[10px]"
              >
                {new Date(pt.collected_at).toLocaleDateString()}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
