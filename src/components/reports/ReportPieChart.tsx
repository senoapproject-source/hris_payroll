"use client";

import { useState, useMemo } from "react";
import { Info } from "lucide-react";
import { formatRupiah } from "@/lib/format";

export interface PieChartSlice {
  id: string;
  label: string;
  sublabel?: string;
  value: number;
  color?: string;
  /** Optional extra metric shown when hovering/selecting this slice */
  meta?: string;
}

interface ReportPieChartProps {
  title: string;
  subtitle?: string;
  totalLabel?: string;
  slices: PieChartSlice[];
  /** Maximum individual slices before grouping the remainder into "Lainnya" */
  maxSlices?: number;
  /** Optional analytical takeaway displayed at the bottom of the card */
  insight?: string;
  /** Optional warning/alert note (e.g. negative margin clients excluded from pie) */
  note?: string;
  emptyText?: string;
}

const DEFAULT_PALETTE = [
  "#0f172a", // slate-900
  "#10b981", // emerald-500
  "#3b82f6", // blue-500
  "#f59e0b", // amber-500
  "#8b5cf6", // violet-500
  "#ec4899", // pink-500
  "#06b6d4", // cyan-500
  "#64748b", // slate-500
];

function formatCompactRupiah(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? "-" : "";
  if (abs >= 1_000_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000_000).toLocaleString("id-ID", {
      maximumFractionDigits: 2,
    })} T`;
  }
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toLocaleString("id-ID", {
      maximumFractionDigits: 2,
    })} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toLocaleString("id-ID", {
      maximumFractionDigits: 1,
    })} jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${(abs / 1_000).toLocaleString("id-ID", {
      maximumFractionDigits: 0,
    })} rb`;
  }
  return formatRupiah(val);
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeDonutArc(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const outerStart = polarToCartesian(cx, cy, outerR, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerR, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArcFlag = endAngle - startAngle > 180 ? 1 : 0;

  return [
    `M ${outerStart.x.toFixed(3)} ${outerStart.y.toFixed(3)}`,
    `A ${outerR} ${outerR} 0 ${largeArcFlag} 1 ${outerEnd.x.toFixed(3)} ${outerEnd.y.toFixed(3)}`,
    `L ${innerEnd.x.toFixed(3)} ${innerEnd.y.toFixed(3)}`,
    `A ${innerR} ${innerR} 0 ${largeArcFlag} 0 ${innerStart.x.toFixed(3)} ${innerStart.y.toFixed(3)}`,
    "Z",
  ].join(" ");
}

export function ReportPieChart({
  title,
  subtitle,
  totalLabel = "Total",
  slices,
  maxSlices = 6,
  insight,
  note,
  emptyText = "Belum ada data untuk divisualisasikan.",
}: ReportPieChartProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);

  const activeId = hoveredId ?? pinnedId;

  const { displaySlices, total } = useMemo(() => {
    const positive = slices.filter((s) => s.value > 0);
    const sum = positive.reduce((acc, s) => acc + s.value, 0);

    if (positive.length <= maxSlices) {
      return {
        displaySlices: positive.map((s, i) => ({
          ...s,
          color: s.color ?? DEFAULT_PALETTE[i % DEFAULT_PALETTE.length],
          pct: sum > 0 ? (s.value / sum) * 100 : 0,
        })),
        total: sum,
      };
    }

    const head = positive.slice(0, maxSlices);
    const tail = positive.slice(maxSlices);
    const tailSum = tail.reduce((acc, s) => acc + s.value, 0);

    const grouped = [
      ...head.map((s, i) => ({
        ...s,
        color: s.color ?? DEFAULT_PALETTE[i % DEFAULT_PALETTE.length],
        pct: sum > 0 ? (s.value / sum) * 100 : 0,
      })),
      {
        id: "__others__",
        label: `Lainnya (${tail.length} item)`,
        value: tailSum,
        color: "#94a3b8", // slate-400
        pct: sum > 0 ? (tailSum / sum) * 100 : 0,
      },
    ];

    return { displaySlices: grouped, total: sum };
  }, [slices, maxSlices]);

  const activeSlice = useMemo(
    () => displaySlices.find((s) => s.id === activeId) ?? null,
    [displaySlices, activeId]
  );

  // Compute SVG geometry
  const size = 216;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = 92;
  const activeOuterR = 98;
  const innerR = 58;

  const arcs = useMemo(() => {
    let cursor = 0;
    return displaySlices.map((s) => {
      const sweep = total > 0 ? (s.value / total) * 360 : 0;
      const startAngle = cursor;
      const endAngle = cursor + sweep;
      cursor = endAngle;
      return {
        ...s,
        startAngle,
        endAngle,
        sweep,
      };
    });
  }, [displaySlices, total]);

  const handleTogglePin = (id: string) => {
    setPinnedId((prev) => (prev === id ? null : id));
  };

  return (
    <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900">{title}</h3>
            {subtitle && (
              <p className="mt-0.5 text-xs text-zinc-500">{subtitle}</p>
            )}
          </div>
          {pinnedId && (
            <button
              type="button"
              onClick={() => setPinnedId(null)}
              className="shrink-0 rounded-md border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-600 transition hover:bg-zinc-50"
            >
              Reset
            </button>
          )}
        </div>

        {total <= 0 || displaySlices.length === 0 ? (
          <div className="mt-6 flex flex-col items-center justify-center py-8 text-center">
            <div className="flex h-36 w-36 items-center justify-center rounded-full border-[14px] border-zinc-100 text-xs text-zinc-400">
              Rp 0
            </div>
            <p className="mt-3 text-xs text-zinc-500">{emptyText}</p>
          </div>
        ) : (
          <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row sm:items-center">
            {/* SVG Donut Chart */}
            <div className="relative shrink-0">
              <svg
                width={size}
                height={size}
                viewBox={`0 0 ${size} ${size}`}
                className="overflow-visible select-none"
                role="img"
                aria-label={title}
              >
                {arcs.length === 1 || arcs[0].sweep >= 359.99 ? (
                  <g
                    className="cursor-pointer transition-opacity"
                    onMouseEnter={() => setHoveredId(arcs[0].id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleTogglePin(arcs[0].id)}
                  >
                    <circle
                      cx={cx}
                      cy={cy}
                      r={(outerR + innerR) / 2}
                      fill="none"
                      stroke={arcs[0].color}
                      strokeWidth={
                        activeId === arcs[0].id
                          ? activeOuterR - innerR
                          : outerR - innerR
                      }
                    />
                  </g>
                ) : (
                  arcs.map((arc) => {
                    const isActive = activeId === arc.id;
                    const isDimmed = activeId !== null && !isActive;
                    const rOut = isActive ? activeOuterR : outerR;
                    const path = describeDonutArc(
                      cx,
                      cy,
                      rOut,
                      innerR,
                      arc.startAngle,
                      arc.endAngle
                    );

                    return (
                      <path
                        key={arc.id}
                        d={path}
                        fill={arc.color}
                        stroke="#ffffff"
                        strokeWidth={2}
                        className="cursor-pointer transition-all duration-150"
                        style={{ opacity: isDimmed ? 0.35 : 1 }}
                        onMouseEnter={() => setHoveredId(arc.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        onClick={() => handleTogglePin(arc.id)}
                      />
                    );
                  })
                )}
              </svg>

              {/* Center Readout */}
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                {activeSlice ? (
                  <>
                    <span className="max-w-[104px] truncate text-[10px] font-medium text-zinc-500">
                      {activeSlice.label}
                    </span>
                    <span className="mt-0.5 font-mono text-sm font-bold text-zinc-900">
                      {activeSlice.pct.toFixed(1)}%
                    </span>
                    <span className="mt-0.5 font-mono text-[10px] text-zinc-600">
                      {formatCompactRupiah(activeSlice.value)}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                      {totalLabel}
                    </span>
                    <span className="mt-0.5 font-mono text-sm font-bold text-zinc-900">
                      {formatCompactRupiah(total)}
                    </span>
                    <span className="mt-0.5 text-[10px] text-zinc-400">
                      {displaySlices.length} kategori
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Interactive Legend */}
            <div className="w-full min-w-0 flex-1 space-y-1.5">
              {displaySlices.map((s) => {
                const isActive = activeId === s.id;
                const isDimmed = activeId !== null && !isActive;

                return (
                  <button
                    key={s.id}
                    type="button"
                    onMouseEnter={() => setHoveredId(s.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleTogglePin(s.id)}
                    className={`w-full rounded-lg px-2.5 py-1.5 text-left transition ${
                      isActive
                        ? "bg-zinc-100 ring-1 ring-zinc-300"
                        : "hover:bg-zinc-50"
                    } ${isDimmed ? "opacity-50" : "opacity-100"}`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: s.color }}
                        />
                        <span className="truncate font-medium text-zinc-800">
                          {s.label}
                        </span>
                        {s.sublabel && (
                          <span className="hidden shrink-0 font-mono text-[10px] text-zinc-400 xl:inline">
                            {s.sublabel}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-zinc-900">
                          {formatRupiah(s.value)}
                        </span>
                        <span className="w-11 text-right font-mono text-[11px] text-zinc-500">
                          {s.pct.toFixed(1)}%
                        </span>
                      </div>
                    </div>

                    {/* Mini proportion bar + optional meta */}
                    <div className="mt-1 flex items-center gap-2">
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-100">
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{
                            width: `${Math.max(s.pct, 1.5)}%`,
                            backgroundColor: s.color,
                          }}
                        />
                      </div>
                      {s.meta && (
                        <span className="shrink-0 text-[10px] text-zinc-500">
                          {s.meta}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Insight / Note Footer */}
      {(insight || note) && (
        <div className="mt-4 space-y-1.5 border-t border-zinc-100 pt-3">
          {insight && (
            <div className="flex items-start gap-2 text-xs text-zinc-600">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <span>{insight}</span>
            </div>
          )}
          {note && (
            <p className="text-[11px] text-amber-700">{note}</p>
          )}
        </div>
      )}
    </div>
  );
}
