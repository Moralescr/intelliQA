import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity, isCopybook, stripInlineComment, maskStrings } from '../helpers';

interface RequiredParam {
  key: string;
  pattern: RegExp;
  presentPattern: RegExp;
  label: string;
}

// Required CTL-OPT parameters for programs
const REQUIRED_PARAMS: RequiredParam[] = [
  { key: 'dftactgrp', pattern: /\bdftactgrp\s*\(\s*\*no\s*\)/i, presentPattern: /\bdftactgrp\s*\(/i, label: 'DFTACTGRP(*NO)' },
  { key: 'alwnull', pattern: /\balwnull\s*\(\s*\*usrctl\s*\)/i, presentPattern: /\balwnull\s*\(/i, label: 'ALWNULL(*USRCTL)' },
  { key: 'srcstmt', pattern: /\boption\s*\(\s*\*srcstmt\s*\)/i, presentPattern: /\boption\s*\(/i, label: 'OPTION(*SRCSTMT)' },
  { key: 'datfmt', pattern: /\bdatfmt\s*\(\s*\*iso\s*\)/i, presentPattern: /\bdatfmt\s*\(/i, label: 'DATFMT(*ISO)' },
  { key: 'actgrp', pattern: /\bactgrp\s*\(\s*\*(caller|new)\s*\)/i, presentPattern: /\bactgrp\s*\(/i, label: 'ACTGRP(*CALLER) o ACTGRP(*NEW)' },
  { key: 'copyright', pattern: /\bcopyright\s*\(\s*'(?:EVERYCARD|PAYTESTER|AZ7|RECONPRIME|CRYPTGRID)\s*-\s*Copyright\s+CLAI\s+Payments\s+Technologies\.\(C\)\s+Since\s+1993\.'\s*\)/i, presentPattern: /\bcopyright\s*\(/i, label: "COPYRIGHT (Revisar formato)" },
];

function parseOptionTokens(ctlOptContent: string): { hasSrcStmt: boolean; disallowedOptions: string[] } {
  const tokens: string[] = [];
  const seen = new Set<string>();
  const optionRegex = /\boption\s*\(([^)]*)\)/gi;
  let match: RegExpExecArray | null;

  while ((match = optionRegex.exec(ctlOptContent)) !== null) {
    const parts = match[1].split(':');
    for (const part of parts) {
      const tok = part.trim().toUpperCase();
      if (tok && !seen.has(tok)) {
        seen.add(tok);
        tokens.push(tok);
      }
    }
  }

  return {
    hasSrcStmt: tokens.includes('*SRCSTMT'),
    disallowedOptions: tokens.filter(t => t !== '*SRCSTMT')
  };
}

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
      lowerFn.endsWith('.txt') ||
      isCopybook(filename)
    ) {
      return results;
    }

    const severity = getSeverity(config.get<string>('severity.ctlOptAz', 'error'));

    const baseName = filename.split(/[/\\]/).pop() || filename;
    const isAmProgram = /^am/i.test(baseName);
    const isSqlRpgle = lowerFn.endsWith('.sqlrpgle');

    // Collect all CTL-OPT blocks across the file: start at CTL-OPT and accumulate
    // until each statement-terminating semicolon (outside strings/comments).
    const ctlOptLines: LineMetadata[] = [];
    let inCtlOpt = false;
    let ctlOptContent = '';

    for (const line of lines) {
      if (line.isComment) continue;

      const codePart = stripInlineComment(line.text);
      if (!inCtlOpt && /\bCTL-OPT\b/i.test(maskStrings(codePart))) {
        inCtlOpt = true;
      }

      if (inCtlOpt) {
        ctlOptLines.push(line);
        ctlOptContent += ' ' + codePart;
        if (maskStrings(codePart).includes(';')) {
          inCtlOpt = false;
        }
      }
    }

    const isNoMain = /\bNOMAIN\b/i.test(maskStrings(ctlOptContent));
    const requiredParams = REQUIRED_PARAMS.filter(p => {
      if (p.key === 'datfmt') {
        return isSqlRpgle;
      }
      if ((p.key === 'actgrp' || p.key === 'dftactgrp') && (isAmProgram || isNoMain)) {
        return false;
      }
      return true;
    });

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

    // Check each required parameter, distinguishing missing parameters from invalid/disallowed values
    const { hasSrcStmt, disallowedOptions } = parseOptionTokens(ctlOptContent);
    const missing: RequiredParam[] = [];
    const invalid: RequiredParam[] = [];

    for (const p of requiredParams) {
      const isValid = p.key === 'srcstmt'
        ? hasSrcStmt && disallowedOptions.length === 0
        : p.pattern.test(ctlOptContent);

      if (!isValid) {
        if (p.presentPattern.test(ctlOptContent)) {
          invalid.push(p);
        } else {
          missing.push(p);
        }
      }
    }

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

    if (invalid.length > 0) {
      const targetLine = invalid.length === 1
        ? (ctlOptLines.find(l => invalid[0].presentPattern.test(stripInlineComment(l.text))) || ctlOptLines[0])
        : ctlOptLines[0];

      let message: string;
      if (invalid.length === 1 && invalid[0].key === 'srcstmt' && disallowedOptions.length > 0) {
        const badOpts = disallowedOptions.join(', ');
        message = hasSrcStmt
          ? `REGLA CTL-001: En el programa "${filename}", el parámetro OPTION contiene opciones no permitidas (${badOpts}). Elimínelas y utilice únicamente OPTION(*SRCSTMT).`
          : `REGLA CTL-001: En el programa "${filename}", el parámetro OPTION contiene opciones no permitidas (${badOpts}). Reemplácelo por OPTION(*SRCSTMT).`;
      } else {
        const invalidLabels = invalid.map(p =>
          p.key === 'srcstmt' && disallowedOptions.length > 0
            ? `OPTION(*SRCSTMT) [elimine: ${disallowedOptions.join(', ')}]`
            : p.label
        ).join(', ');
        message = `REGLA CTL-001: En el programa "${filename}", los siguientes parámetros de CTL-OPT tienen valores o formato incorrecto (revise o elimine opciones no permitidas): ${invalidLabels}.`;
      }

      results.push({
        line: targetLine.index,
        column: 0,
        endColumn: targetLine.text.length,
        message,
        rule: 'CTL-001',
        severity
      });
    }

    return results;
  }
};
