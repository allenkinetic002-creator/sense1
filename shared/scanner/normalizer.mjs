/**
 * Normalized finding schema and honest risk assessment aggregation.
 * Never interprets failed or unavailable checks as proof of safety.
 */

export const FINDING_STATUS = {
  PASS: 'pass',
  RISK: 'risk',
  FAILED: 'failed',
  UNAVAILABLE: 'unavailable',
};

export const SEVERITY = {
  SAFE: 'safe',
  INFO: 'info',
  MEDIUM: 'medium',
  HIGH: 'high',
  CRITICAL: 'critical',
  UNKNOWN: 'unknown',
};

const SEVERITY_PENALTIES = {
  critical: 35,
  high: 20,
  medium: 10,
  info: 2,
  safe: 0,
  unknown: 0,
};

/**
 * Create a normalized security finding.
 */
export function createFinding({
  id,
  category,
  severity,
  status,
  title,
  description,
  evidence = null,
  provider,
  timestamp = new Date().toISOString(),
}) {
  return {
    id,
    category,
    severity,
    status,
    title,
    description,
    evidence,
    provider,
    timestamp,
  };
}

/**
 * Compute overall assessment and numeric risk score (0-100, where 100 = highest risk, 0 = lowest observed risk).
 * Returns score = null if no security provider succeeded.
 */
export function summarizeAssessment(findings, providerStatuses) {
  const counts = {
    pass: 0,
    risk: 0,
    failed: 0,
    unavailable: 0,
  };

  let penalty = 0;
  let hasCritical = false;
  let hasHigh = false;

  for (const f of findings) {
    if (f.status in counts) counts[f.status] += 1;
    if (f.status === FINDING_STATUS.RISK) {
      penalty += SEVERITY_PENALTIES[f.severity] ?? 5;
      if (f.severity === SEVERITY.CRITICAL) hasCritical = true;
      if (f.severity === SEVERITY.HIGH) hasHigh = true;
    }
  }

  const securityProvidersOk = providerStatuses.some(
    (p) => p.role === 'security' && p.status === 'completed'
  );

  if (!securityProvidersOk) {
    return {
      verdict: 'INCOMPLETE',
      label: 'Scan Incomplete',
      qualityTier: 'INCOMPLETE',
      qualityLabel: 'Incomplete',
      riskScore: null,
      confidence: 'none',
      summary: 'No security provider succeeded. Missing data is not treated as safe.',
      counts,
    };
  }

  const riskScore = Math.min(100, penalty);
  const hasGaps = counts.failed > 0 || counts.unavailable > 0;

  let verdict = 'LOW_RISK';
  let label = 'Low Observed Risk';

  if (hasCritical || riskScore >= 60) {
    verdict = 'CRITICAL_RISK';
    label = 'Critical Risk';
  } else if (hasHigh || riskScore >= 30) {
    verdict = 'HIGH_RISK';
    label = 'High Risk';
  } else if (riskScore >= 10) {
    verdict = 'MODERATE_RISK';
    label = 'Moderate Risk';
  } else if (hasGaps) {
    verdict = 'PARTIAL_PASS';
    label = 'No Risks Found (Partial)';
  }

  let qualityTier = 'EXCELLENT';
  let qualityLabel = 'Excellent';
  if (hasCritical || riskScore >= 70) {
    qualityTier = 'VERY_BAD';
    qualityLabel = 'Very Bad';
  } else if (riskScore >= 45) {
    qualityTier = 'BAD';
    qualityLabel = 'Bad';
  } else if (hasHigh || riskScore >= 25) {
    qualityTier = 'FAIR';
    qualityLabel = 'Fair';
  } else if (riskScore >= 10) {
    qualityTier = 'GOOD';
    qualityLabel = 'Good';
  } else if (riskScore >= 5 || hasGaps) {
    qualityTier = 'VERY_GOOD';
    qualityLabel = 'Very Good';
  }

  return {
    verdict,
    label,
    qualityTier,
    qualityLabel,
    riskScore,
    confidence: counts.failed > 0 ? 'partial' : 'standard',
    summary: hasGaps
      ? `${counts.risk} risk(s) detected, ${counts.pass} check(s) passed, ${counts.failed + counts.unavailable} check(s) failed or unavailable.`
      : `${counts.risk} risk(s) detected across ${counts.pass + counts.risk} completed checks.`,
    counts,
  };
}
