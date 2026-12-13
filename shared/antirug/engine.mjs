/**
 * Transparent, evidence-based Anti-Rug Assessment Engine.
 * Produces TWO SEPARATE scores:
 *   A. Anti-Rug Protection Score (0-100): verified protections implemented.
 *   B. Remaining Rug Risk Assessment: Low | Moderate | High | Critical | Insufficient Data.
 *
 * Never computes risk as (100 - lockedPercent).
 * Never claims a token is 100% rug-proof.
 */

export function computeAntiRugAssessment({ scanReport = null, lockSummary = null }) {
  const checks = [];
  let protectionScore = 0;
  let verifiedChecks = 0;
  let totalChecks = 5;

  // 1. Founder / Supply Lock Coverage (max 30 pts)
  const pctLocked = lockSummary?.percentSupplyLocked ?? 0;
  if (lockSummary && lockSummary.lockCount > 0) {
    verifiedChecks += 1;
    let pts = 0;
    if (pctLocked >= 50) pts = 30;
    else if (pctLocked >= 20) pts = 22;
    else if (pctLocked >= 5) pts = 12;
    else if (pctLocked > 0) pts = 5;
    protectionScore += pts;
    checks.push({
      id: 'founder-supply-lock',
      group: 'Founder Protection',
      status: pts > 0 ? 'pass' : 'risk',
      points: pts,
      maxPoints: 30,
      title: `${pctLocked.toFixed(2)}% of Total Supply Verified Locked`,
      detail: `${lockSummary.activeCount} active lock(s) (${lockSummary.permanentCount} permanent) verified on-chain.`,
    });
  } else {
    checks.push({
      id: 'founder-supply-lock',
      group: 'Founder Protection',
      status: 'unavailable',
      points: 0,
      maxPoints: 30,
      title: 'No Verified Founder Token Locks Found',
      detail: 'No verified TokenVault lock records were found for this token.',
    });
  }

  // 2. Lock Duration & Permanence (max 20 pts)
  if (lockSummary && lockSummary.activeCount > 0) {
    verifiedChecks += 1;
    let pts = 0;
    if (lockSummary.hasPermanentLock) pts = 20;
    else if (lockSummary.maxDurationDays >= 365) pts = 16;
    else if (lockSummary.maxDurationDays >= 180) pts = 12;
    else if (lockSummary.maxDurationDays >= 30) pts = 6;
    protectionScore += pts;
    checks.push({
      id: 'lock-duration',
      group: 'Founder Protection',
      status: pts >= 12 ? 'pass' : 'risk',
      points: pts,
      maxPoints: 20,
      title: lockSummary.hasPermanentLock
        ? 'Immutable Permanent Lock Active'
        : `Max Active Lock Duration: ${lockSummary.maxDurationDays} days`,
      detail: lockSummary.hasPermanentLock
        ? 'Permanent lock has no withdrawal function or admin override.'
        : 'Time-locked tokens remain inaccessible until unlock timestamp.',
    });
  } else {
    checks.push({
      id: 'lock-duration',
      group: 'Founder Protection',
      status: 'unavailable',
      points: 0,
      maxPoints: 20,
      title: 'Lock Duration Unverified',
      detail: 'No active on-chain lock duration to evaluate.',
    });
  }

  // 3. Liquidity Lock / Depth (max 20 pts)
  const liqFinding = scanReport?.findings?.find((f) => f.category === 'liquidity');
  const lockedLp = scanReport?.liquidity?.lockedPct;
  if (liqFinding && liqFinding.status !== 'unavailable' && liqFinding.status !== 'failed') {
    verifiedChecks += 1;
    let pts = 0;
    if (typeof lockedLp === 'number' && lockedLp >= 80) pts = 20;
    else if (typeof lockedLp === 'number' && lockedLp >= 50) pts = 14;
    else if (liqFinding.status === 'pass') pts = 10;
    protectionScore += pts;
    checks.push({
      id: 'liquidity-protection',
      group: 'Liquidity Risks',
      status: pts >= 10 ? 'pass' : 'risk',
      points: pts,
      maxPoints: 20,
      title: liqFinding.title,
      detail: liqFinding.description,
    });
  } else {
    checks.push({
      id: 'liquidity-protection',
      group: 'Liquidity Risks',
      status: 'unavailable',
      points: 0,
      maxPoints: 20,
      title: 'Liquidity Lock Status Unavailable',
      detail: 'Could not verify LP lock percentage from security providers.',
    });
  }

  // 4. Contract Permissions & Anti-Exploit Safety (max 20 pts)
  const securityFindings = (scanReport?.findings || []).filter((f) =>
    ['honeypot', 'permissions', 'ownership', 'contract_security', 'tax_restrictions'].includes(f.category)
  );
  const completedSec = securityFindings.filter((f) => f.status === 'pass' || f.status === 'risk');
  const riskFindings = completedSec.filter((f) => f.status === 'risk');

  if (completedSec.length > 0) {
    verifiedChecks += 1;
    const hasCriticalOrHigh = riskFindings.some((f) => ['critical', 'high'].includes(f.severity));
    const pts = hasCriticalOrHigh ? 4 : riskFindings.length > 0 ? 12 : 20;
    protectionScore += pts;
    checks.push({
      id: 'contract-permissions',
      group: 'Contract Risks',
      status: riskFindings.length === 0 ? 'pass' : 'risk',
      points: pts,
      maxPoints: 20,
      title:
        riskFindings.length === 0
          ? 'No Contract Permission Risks Flagged'
          : `${riskFindings.length} Contract / Permission Risk(s) Detected`,
      detail:
        riskFindings.length === 0
          ? `Passed ${completedSec.length} contract security checks.`
          : riskFindings.map((r) => r.title).slice(0, 3).join(', '),
    });
  } else {
    checks.push({
      id: 'contract-permissions',
      group: 'Contract Risks',
      status: 'unavailable',
      points: 0,
      maxPoints: 20,
      title: 'Contract Security Scan Required',
      detail: 'Run a security scan to evaluate minting, ownership, proxy, and tax risks.',
    });
  }

  // 5. Holder Concentration (max 10 pts)
  const holderFinding = scanReport?.findings?.find((f) => f.category === 'holders');
  if (holderFinding && (holderFinding.status === 'pass' || holderFinding.status === 'risk')) {
    verifiedChecks += 1;
    const pts = holderFinding.status === 'pass' ? 10 : 2;
    protectionScore += pts;
    checks.push({
      id: 'holder-distribution',
      group: 'Holder Risks',
      status: holderFinding.status,
      points: pts,
      maxPoints: 10,
      title: holderFinding.title,
      detail: holderFinding.description,
    });
  } else {
    checks.push({
      id: 'holder-distribution',
      group: 'Holder Risks',
      status: 'unavailable',
      points: 0,
      maxPoints: 10,
      title: 'Holder Concentration Unavailable',
      detail: 'Top-holder distribution data was not returned.',
    });
  }

  // Separate Remaining Rug Risk Assessment (independent of 100 - locked%)
  let rugRiskRating = 'Insufficient Data';
  let rugRiskReason = 'Run a full security scan and verify token locks to assess remaining rug risk.';

  if (scanReport?.assessment) {
    const v = scanReport.assessment.verdict;
    if (v === 'CRITICAL_RISK') {
      rugRiskRating = 'Critical';
      rugRiskReason = 'Critical contract exploit or honeypot vulnerability remains active regardless of locked supply.';
    } else if (v === 'HIGH_RISK') {
      rugRiskRating = 'High';
      rugRiskReason = 'High-severity contract permissions (e.g. minting, low liquidity, or concentration) remain.';
    } else if (v === 'MODERATE_RISK') {
      rugRiskRating = 'Moderate';
      rugRiskReason = 'Moderate privileges (e.g. upgradeable proxy or moderate taxes) remain.';
    } else if (v === 'LOW_RISK' || v === 'PARTIAL_PASS') {
      rugRiskRating = lockSummary?.activeCount > 0 ? 'Low' : 'Moderate';
      rugRiskReason =
        lockSummary?.activeCount > 0
          ? 'No high-severity contract risks flagged and verified token locks are active. (Note: no token is 100% rug-proof.)'
          : 'No high-severity contract risks flagged, but no verified founder token locks were found.';
    }
  }

  const confidence =
    verifiedChecks >= 4 ? 'High' : verifiedChecks >= 2 ? 'Medium' : 'Low';

  return {
    protectionScore: Math.min(100, protectionScore),
    rugRiskRating,
    rugRiskReason,
    confidence,
    verifiedChecks,
    totalChecks,
    disclaimer:
      'TokenVault never claims any token is completely rug-proof. Missing or unavailable data is never treated as safe.',
    checks,
  };
}
