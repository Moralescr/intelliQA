import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

// Required CTL-OPT parameters for programs
const REQUIRED_PARAMS: { key: string; pattern: RegExp; label: string }[] = [
  { key: 'dftactgrp', pattern: /dftactgrp\s*\(\s*\*no\s*\)/i, label: 'DFTACTGRP(*NO)' },
  { key: 'alwnull', pattern: /alwnull\s*\(\s*\*usrctl\s*\)/i, label: 'ALWNULL(*USRCTL)' },
  { key: 'nodebugio', pattern: /option\s*\([^)]*\*nodebugio[^)]*\)/i, label: 'OPTION(*NODEBUGIO:*SRCSTMT)' },
  { key: 'datfmt', pattern: /datfmt\s*\(\s*\*iso\s*\)/i, label: 'DATFMT(*ISO)' },
  { key: 'actgrp', pattern: /actgrp\s*\(\s*\*caller\s*\)/i, label: 'ACTGRP(*CALLER)' },
  { key: 'copyright', pattern: /copyright\s*\(\s*'(?:EVERYCARD|PAYTESTER|AZ7|RECONPRIME|CRYPTGRID)\s*-\s*Copyright\s+CLAI\s+Payments\s+Technologies\.\(C\)\s+Since\s+1993\.'\s*\)/i, label: "COPYRIGHT (Revisar formato)" },
];

export const ctlOptAzRule: Rule = {
  name: 'CTL-001',
  configKey: 'rules.ctlOptAz',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename?: string): LintResult[] {
    const results: LintResult[] = [];

    // Applies to all programs except .clle
    if (!filename || filename.toLowerCase().endsWith('.clle')) {
      return results;
    }

    const severity = getSeverity(config.get<string>('severity.ctlOptAz', 'error'));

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
      const allLabels = REQUIRED_PARAMS.map(p => p.label).join(', ');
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
    const missing = REQUIRED_PARAMS.filter(p => !p.pattern.test(ctlOptContent));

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

    // Validate copyright comment block
    let copyrightCommentLine: LineMetadata | undefined;
    let copyrightCommentContent = '';
    const copyrightCommentRegex = /^\s*(?:\d+)?\s*(?:\/\/|\*|\/\*)\s*(.*copyright.*)$/i;

    for (const line of lines) {
      const match = line.text.match(copyrightCommentRegex);
      if (match) {
        copyrightCommentLine = line;
        copyrightCommentContent = match[1].trim();
        break;
      }
    }

    if (!copyrightCommentLine) {
      results.push({
        line: ctlOptLines[0] ? ctlOptLines[0].index : 0,
        column: 0,
        endColumn: ctlOptLines[0] ? ctlOptLines[0].text.length : 10,
        message: `REGLA CTL-001: El programa debe incluir un bloque de comentarios de copyright válido.`,
        rule: 'CTL-001',
        severity
      });
    } else {
      // Remove trailing delimiters
      const cleanContent = copyrightCommentContent.replace(/(?:\*|\/\/|\*\/)\s*$/, '').trim();
      const productPattern = /^(EVERYCARD|PAYTESTER|AZ7|RECONPRIME|CRYPTGRID)\b/i;
      if (!productPattern.test(cleanContent)) {
        results.push({
          line: copyrightCommentLine.index,
          column: copyrightCommentLine.text.indexOf(copyrightCommentContent),
          endColumn: copyrightCommentLine.text.length,
          message: `REGLA CTL-001: El comentario de copyright debe iniciar con un producto válido (EVERYCARD, PAYTESTER, AZ7, RECONPRIME o CRYPTGRID).`,
          rule: 'CTL-001',
          severity
        });
      } else if (!/CLAI\s+Payments\s+Technologies/i.test(cleanContent)) {
        results.push({
          line: copyrightCommentLine.index,
          column: copyrightCommentLine.text.indexOf(copyrightCommentContent),
          endColumn: copyrightCommentLine.text.length,
          message: `REGLA CTL-001: Al comentario de copyright le falta especificar la denominación completa "CLAI Payments Technologies".`,
          rule: 'CTL-001',
          severity
        });
      }
    }

    return results;
  }
};
