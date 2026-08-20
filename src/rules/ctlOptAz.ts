import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

// Required CTL-OPT parameters for programs
const REQUIRED_PARAMS: { key: string; pattern: RegExp; label: string }[] = [
  { key: 'dftactgrp', pattern: /dftactgrp\s*\(\s*\*no\s*\)/i, label: 'DFTACTGRP(*NO)' },
  { key: 'alwnull', pattern: /alwnull\s*\(\s*\*usrctl\s*\)/i, label: 'ALWNULL(*USRCTL)' },
  { key: 'nodebugio', pattern: /option\s*\([^)]*\*nodebugio[^)]*\)/i, label: 'OPTION(*NODEBUGIO:*SRCSTMT)' },
  { key: 'datfmt', pattern: /datfmt\s*\(\s*\*iso\s*\)/i, label: 'DATFMT(*ISO)' },
  { key: 'actgrp', pattern: /actgrp\s*\(\s*\*(caller|new)\s*\)/i, label: 'ACTGRP(*CALLER) o ACTGRP(*NEW)' },
  { key: 'copyright', pattern: /copyright\s*\(\s*'(?:EVERYCARD|PAYTESTER|AZ7|RECONPRIME|CRYPTGRID)\s*-\s*Copyright\s+CLAI\s+Payments\s+Technologies\.\(C\)\s+Since\s+1993\.'\s*\)/i, label: "COPYRIGHT (Revisar formato)" },
];

export const ctlOptAzRule: Rule = {
  name: 'CTL-001',
  configKey: 'rules.ctlOptAz',
  fileScope: true,
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = ''): LintResult[] {
    const results: LintResult[] = [];

    // Applies to all programs except .clle, .pf, .lf, .prtf, .dspf, and .txt
    if (!filename) {
      return results;
    }

    const lowerFn = filename.toLowerCase();
    if (
      lowerFn.endsWith('.clle') ||
      lowerFn.endsWith('.pf') ||
      lowerFn.endsWith('.lf') ||
      lowerFn.endsWith('.prtf') ||
      lowerFn.endsWith('.dspf') ||
      lowerFn.endsWith('.txt')
    ) {
      return results;
    }

    const severity = getSeverity(config.get<string>('severity.ctlOptAz', 'error'));

    const baseName = filename.split(/[/\\]/).pop() || filename;
    const isAmProgram = /^am/i.test(baseName);

    const isSqlRpgle = lowerFn.endsWith('.sqlrpgle');
    const requiredParams = REQUIRED_PARAMS.filter(p => {
      if (p.key === 'datfmt') {
        return isSqlRpgle;
      }
      if ((p.key === 'actgrp' || p.key === 'dftactgrp') && isAmProgram) {
        return false;
      }
      return true;
    });

    // Collect the CTL-OPT block: start at the line containing CTL-OPT
    // and accumulate lines until the statement-terminating semicolon is found.
    const ctlOptLines: LineMetadata[] = [];
    let inCtlOpt = false;
    let ctlOptContent = '';

    for (const line of lines) {
      if (line.isComment) continue;

      if (!inCtlOpt && /CTL-OPT/i.test(line.text)) {
        inCtlOpt = true;
      }

      if (inCtlOpt) {
        ctlOptLines.push(line);
        ctlOptContent += ' ' + line.text;
        // Stop once we hit the closing semicolon
        if (line.text.includes(';')) {
          break;
        }
      }
    }

    // If there is no CTL-OPT at all, report on line 0
    if (ctlOptLines.length === 0) {
      const allLabels = requiredParams.map(p => p.label).join(', ');
      results.push({
        line: 0,
        column: 0,
        endColumn: lines[0]?.text.length ?? 0,
        message: `REGLA CTL-001: El programa "${filename}" no tiene declaración CTL-OPT. Se requieren: ${allLabels}.`,
        rule: 'CTL-001',
        severity
      });
      return results;
    }

    // Check each required parameter
    const missing = requiredParams.filter(p => !p.pattern.test(ctlOptContent));

    if (missing.length > 0) {
      const reportLine = ctlOptLines[0].index;
      const missingLabels = missing.map(p => p.label).join(', ');
      results.push({
        line: reportLine,
        column: 0,
        endColumn: ctlOptLines[0].text.length,
        message: `REGLA CTL-001: Al programa "${filename}" le faltan parámetros de compilación en CTL-OPT: ${missingLabels}.`,
        rule: 'CTL-001',
        severity
      });
    }

    return results;
  }
};
