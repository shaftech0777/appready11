import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  MinusCircle,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { ComplianceStatus, RiskLevel, SeverityLevel } from '../../shared/types.ts';

export function ComplianceStatusLabel({ status }: { status: ComplianceStatus }) {
  switch (status) {
    case 'PASS':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          Pass
        </span>
      );
    case 'FAIL':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400 whitespace-nowrap shrink-0">
          <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
          Fail
        </span>
      );
    case 'NEEDS_REVIEW':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
          Needs review
        </span>
      );
    case 'NOT_APPLICABLE':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
          <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
          Not applicable
        </span>
      );
  }
}

export function RiskLevelLabel({ level }: { level: RiskLevel | null | undefined }) {
  if (!level) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
        <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
        Pending
      </span>
    );
  }

  switch (level) {
    case 'LOW':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          Low risk
        </span>
      );
    case 'MODERATE':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
          Moderate risk
        </span>
      );
    case 'HIGH':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-700 dark:text-orange-400 whitespace-nowrap shrink-0">
          <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
          High risk
        </span>
      );
    case 'CRITICAL':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400 whitespace-nowrap shrink-0">
          <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
          Critical risk
        </span>
      );
    case 'INSUFFICIENT_EVIDENCE':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
          <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
          Insufficient evidence
        </span>
      );
  }
}

export function SeverityText({ severity }: { severity: SeverityLevel }) {
  const styles: Record<SeverityLevel, string> = {
    CRITICAL: 'text-red-700 dark:text-red-400 font-semibold',
    HIGH: 'text-orange-700 dark:text-orange-400 font-semibold',
    MEDIUM: 'text-amber-700 dark:text-amber-400 font-medium',
    LOW: 'text-slate-600 dark:text-slate-300 font-medium',
    INFORMATIONAL: 'text-slate-500 dark:text-slate-400',
  };
  const label = severity.charAt(0) + severity.slice(1).toLowerCase();
  return <span className={`text-xs ${styles[severity]}`}>{label}</span>;
}

export function formatPlatform(platform: 'android' | 'ios' | 'both' | 'cross_platform'): string {
  if (platform === 'both') return 'Android & iOS';
  if (platform === 'cross_platform') return 'Cross-platform';
  if (platform === 'ios') return 'iOS';
  return 'Android';
}

export function formatFramework(framework: string): string {
  const map: Record<string, string> = {
    android_native: 'Android Native',
    ios_native: 'iOS Native',
    flutter: 'Flutter',
    react_native: 'React Native',
    multi_platform: 'Multi-platform',
    unknown: 'Unclassified',
  };
  return map[framework] || framework;
}
