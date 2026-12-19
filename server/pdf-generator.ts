import { jsPDF } from 'jspdf';
import { APPREADY_DISCLAIMER } from '../shared/policies.ts';
import type { AssessmentRecord } from '../shared/types.ts';

export function generateAssessmentPdfBuffer(assessment: AssessmentRecord): Buffer {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  let y = 48;

  const ensureSpace = (needed = 60) => {
    if (y + needed > pageHeight - 58) {
      doc.addPage();
      y = 48;
    }
  };

  const writeWrapped = (
    text: string,
    fontSize: number,
    color: [number, number, number],
    maxWidth = contentWidth,
    lineGap = 14,
  ) => {
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text, maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(lineGap + 4);
      doc.text(line, margin, y);
      y += lineGap;
    }
  };

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text('AppReady AI — Readiness Assessment Report', margin, 36);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Application: ${assessment.applicationName}  |  Platform: ${assessment.targetPlatform.toUpperCase()}  |  Framework: ${assessment.detectedFramework}`,
    margin,
    58,
  );
  doc.text(
    `Assessed: ${new Date(assessment.completedAt || assessment.createdAt).toLocaleString()}  |  Rule Engine: v${assessment.ruleEngineVersion}  |  Policy Snapshot: ${assessment.policySnapshotVersion || '2026.1'}`,
    margin,
    73,
  );

  y = 116;

  // Risk summary
  const risk = assessment.riskSummary;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(`Risk Classification: ${risk?.level ?? 'INSUFFICIENT_EVIDENCE'}`, margin, y);
  y += 16;
  writeWrapped(risk?.readinessLabel ?? 'More evidence required', 10, [71, 85, 105]);
  y += 6;

  if (risk) {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentWidth, 44, 'F');
    const colW = contentWidth / 4;
    const stats: Array<[string, number]> = [
      ['PASS', risk.counts.PASS],
      ['FAIL', risk.counts.FAIL],
      ['NEEDS REVIEW', risk.counts.NEEDS_REVIEW],
      ['N/A', risk.counts.NOT_APPLICABLE],
    ];
    stats.forEach(([label, val], idx) => {
      const x = margin + idx * colW + 12;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(label, x, y + 16);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text(String(val), x, y + 34);
    });
    y += 60;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('Classification Rationale', margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    for (const reason of risk.reasons) {
      writeWrapped(`- ${reason}`, 9.5, [51, 65, 85], contentWidth, 13);
    }
    y += 8;
  }

  // AI / Executive summary
  if (assessment.aiExplanation) {
    ensureSpace(80);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(29, 78, 216);
    const isAi =
      assessment.aiExplanation.source === 'groq' ||
      assessment.aiExplanation.source === 'gemini';
    const providerLabel = assessment.aiExplanation.source === 'groq' ? 'Groq' : 'AI';
    doc.text(
      isAi
        ? `${providerLabel}-Assisted Summary (${assessment.aiExplanation.modelUsed || 'server model'} — Prompt v${assessment.aiExplanation.promptVersion || '2026.2.0'})`
        : 'Executive Summary (Deterministic Rule-Engine Report)',
      margin,
      y,
    );
    y += 14;
    doc.setFont('helvetica', 'normal');
    writeWrapped(assessment.aiExplanation.executiveSummary, 9.5, [30, 41, 59], contentWidth, 13);
    if (assessment.aiExplanation.platformAdvice) {
      y += 4;
      writeWrapped(`Platform preparation: ${assessment.aiExplanation.platformAdvice}`, 9, [51, 65, 85], contentWidth, 12.5);
    }
    if (assessment.aiExplanation.conclusion) {
      y += 4;
      writeWrapped(`Conclusion: ${assessment.aiExplanation.conclusion}`, 9, [15, 23, 42], contentWidth, 12.5);
    }
    y += 8;
  }

  // Missing info
  if (assessment.missingInformation.length > 0) {
    ensureSpace(50);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(180, 83, 9);
    doc.text('Missing Information / Uninspected Evidence', margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    for (const item of assessment.missingInformation) {
      writeWrapped(`- ${item}`, 9, [71, 85, 105], contentWidth, 12);
    }
    y += 10;
  }

  // Detailed findings
  ensureSpace(40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('Detailed Policy & Security Findings', margin, y);
  y += 16;

  for (const f of assessment.findings) {
    ensureSpace(96);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, margin + contentWidth, y);
    y += 14;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    const statusColor: [number, number, number] =
      f.status === 'FAIL'
        ? [220, 38, 38]
        : f.status === 'NEEDS_REVIEW'
          ? [180, 83, 9]
          : f.status === 'PASS'
            ? [21, 128, 61]
            : [100, 116, 139];
    doc.setTextColor(...statusColor);
    doc.text(`[${f.status}]`, margin, y);
    doc.setTextColor(15, 23, 42);
    const titleLines = doc.splitTextToSize(`${f.title} (${f.ruleId} v${f.ruleVersion})`, contentWidth - 96) as string[];
    doc.text(titleLines[0] || '', margin + 96, y);
    y += 13;

    doc.setFont('helvetica', 'normal');
    writeWrapped(
      `Kind: ${(f.findingKind || 'store_policy').replace(/_/g, ' ')}  |  Severity: ${f.severity}  |  Confidence: ${f.confidence}  |  Platform: ${f.platform}`,
      8.2,
      [100, 116, 139],
      contentWidth,
      11,
    );
    writeWrapped(`Reason: ${f.reason}`, 9.2, [30, 41, 59], contentWidth, 12.5);
    writeWrapped(`Action: ${f.remediationGuidance}`, 9, [51, 65, 85], contentWidth, 12);
    if (f.evidenceLocations.length > 0) {
      const locs = f.evidenceLocations
        .slice(0, 3)
        .map((loc) => `${loc.filePath || 'declared'}${loc.lineNumber ? `:${loc.lineNumber}` : ''} (${loc.label})`)
        .join('; ');
      writeWrapped(`Evidence: ${locs}`, 8.2, [71, 85, 105], contentWidth, 11);
    }

    ensureSpace(16);
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const refPrefix = `Reference: ${f.policyReference.title} [${f.policyReference.verificationStatus}] — `;
    const refWidth = doc.getTextWidth(refPrefix);
    doc.text(refPrefix, margin, y);
    doc.setTextColor(29, 78, 216);
    if (refWidth + 140 < contentWidth) {
      doc.textWithLink(f.policyReference.officialUrl, margin + refWidth, y, {
        url: f.policyReference.officialUrl,
      });
      y += 12;
    } else {
      y += 11;
      doc.textWithLink(f.policyReference.officialUrl, margin, y, {
        url: f.policyReference.officialUrl,
      });
      y += 12;
    }
    y += 5;
  }

  // Disclaimer block
  ensureSpace(64);
  y += 10;
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, margin + contentWidth, y);
  y += 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Limitations & Store Approval Disclaimer', margin, y);
  y += 12;
  doc.setFont('helvetica', 'normal');
  writeWrapped(APPREADY_DISCLAIMER, 8.2, [100, 116, 139], contentWidth, 11);

  // Page numbering footer across every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `AppReady AI · Assessment ${assessment.id}`,
      margin,
      pageHeight - 24,
    );
    doc.text(
      `Page ${p} of ${totalPages}`,
      pageWidth - margin,
      pageHeight - 24,
      { align: 'right' },
    );
  }

  return Buffer.from(doc.output('arraybuffer'));
}
