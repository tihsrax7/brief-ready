import type { ReadinessState, RiskSeverity, Status } from '@/lib/types';

type StatusBadgeProps = {
  status: Status;
  /** The client pushed this to a later phase: settled for now, but not in the current scope. */
  later?: boolean;
};

const STYLES: Record<
  Status,
  {
    bg: string;
    label: string;
  }
> = {
  CONFIRMED: {
    bg: 'border-emerald-300 bg-emerald-50 text-emerald-950',
    label: 'CONFIRMED',
  },
  UNCLEAR: {
    bg: 'border-amber-300 bg-amber-50 text-amber-950',
    label: 'UNCLEAR',
  },
  MISSING: {
    bg: 'border-rose-300 bg-rose-50 text-rose-950',
    label: 'MISSING',
  },
};

function StatusIcon({ status }: { status: Status }) {
  if (status === 'CONFIRMED') {
    return (
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-3.5 w-3.5 shrink-0">
        <path
          d="M13.25 4.75L6 12L2.75 8.75"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (status === 'UNCLEAR') {
    return (
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-3.5 w-3.5 shrink-0">
        <path
          d="M8 2.25L14.25 13.25H1.75L8 2.25Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M8 6.25V9.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="8" cy="11.25" r="0.75" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-3.5 w-3.5 shrink-0">
      <circle cx="8" cy="8" r="5.75" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.25 8H10.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function StatusBadge({ status, later = false }: StatusBadgeProps) {
  if (later && status !== 'MISSING') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold tracking-wide text-slate-800">
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-3.5 w-3.5 shrink-0">
          <circle cx="8" cy="8" r="5.75" stroke="currentColor" strokeWidth="1.5" />
          <path d="M8 4.75V8L10.25 9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <span>LATER</span>
      </span>
    );
  }
  const style = STYLES[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${style.bg}`}
    >
      <StatusIcon status={status} />
      <span>{style.label}</span>
    </span>
  );
}

const READINESS_STYLES: Record<ReadinessState, { cls: string; text: string }> = {
  NOT_READY: {
    cls: 'border-rose-300 bg-rose-50 text-rose-950',
    text: 'NOT READY',
  },
  NEEDS_CLARIFICATION: {
    cls: 'border-amber-300 bg-amber-50 text-amber-950',
    text: 'NEEDS CLARIFICATION',
  },
  READY_FOR_REVIEW: {
    cls: 'border-sky-300 bg-sky-50 text-sky-950',
    text: 'READY FOR REVIEW',
  },
  READY_FOR_APPROVAL: {
    cls: 'border-emerald-300 bg-emerald-50 text-emerald-950',
    text: 'READY FOR APPROVAL',
  },
};

export function ReadinessBadge({ state }: { state: ReadinessState }) {
  const cfg = READINESS_STYLES[state];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-semibold tracking-wide ${cfg.cls}`}
    >
      <span aria-hidden="true" className="h-2 w-2 rounded-full bg-current" />
      <span>{cfg.text}</span>
    </span>
  );
}

const RISK_STYLES: Record<RiskSeverity, string> = {
  CRITICAL: 'border-rose-400 bg-rose-50 text-rose-950',
  HIGH: 'border-amber-400 bg-amber-50 text-amber-950',
  MEDIUM: 'border-sky-300 bg-sky-50 text-sky-950',
  LOW: 'border-slate-300 bg-slate-100 text-slate-900',
};

export function SeverityBadge({ severity }: { severity: RiskSeverity }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold tracking-wide ${RISK_STYLES[severity]}`}
    >
      {severity}
    </span>
  );
}
