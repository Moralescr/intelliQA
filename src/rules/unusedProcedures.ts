import * as vscode from 'vscode';
import * as path from 'path';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, stripInlineComment, maskStrings, isCopybook } from '../helpers';

const RE_DCL_PROC = /^\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?DCL-PROC\s+([a-zA-Z0-9_@#$]+)/i;
const RE_EXPORT = /(?<![A-Z0-9_@#$])EXPORT(?![A-Z0-9_@#$])/i;
const RE_IDENT_TOKENS = /[A-Z0-9_@#$]+/g;

function escapeRegExp(string: string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const unusedProceduresRule: Rule = {
  name: 'PRC-001',
  configKey: 'rules.unusedProcedures',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = '', cachedStatements?: Statement[]): LintResult[] {
    const results: LintResult[] = [];
    if (filename.toLowerCase().endsWith('.txt') || isCopybook(filename)) {
      return results;
    }

    const severity = getSeverity(config.get<string>('severity.unusedProcedures', 'information'));

    interface ProcInfo {
      name: string;
      rawName: string;
      line: number;
      startLine: number;
      endLine: number;
      column: number;
      hasExport: boolean;
      isUsed: boolean;
      declRegex: RegExp;
      nonCallRegex: RegExp;
    }

    const procedures = new Map<string, ProcInfo>();

    // Determine if the member/file name starts with AM or AW (case-insensitive)
    const baseName = filename ? path.basename(filename).toUpperCase() : '';
    const isExportableModuleFile = baseName.startsWith('AM') || baseName.startsWith('AW');

    const statements = cachedStatements || parseStatements(lines);
    for (const stmt of statements) {
      const match = maskStrings(stmt.rawText).match(RE_DCL_PROC);
      if (match) {
        const rawName = match[1];
        const name = rawName.toUpperCase();
        const column = stmt.startLineText.toUpperCase().indexOf(name);
        const hasExport = RE_EXPORT.test(maskStrings(stmt.text));
        const escapedName = escapeRegExp(name);

        procedures.set(name, {
          name,
          rawName,
          line: stmt.startLine,
          startLine: stmt.startLine,
          endLine: stmt.endLine,
          column: column !== -1 ? column : 0,
          hasExport,
          isUsed: isExportableModuleFile && hasExport,
          declRegex: new RegExp(`\\bDCL-PROC\\s+${escapedName}(?:[^A-Z0-9_@#$]|$)`, 'i'),
          nonCallRegex: new RegExp(
            `\\b(?:END-PROC|END-DCL|DCL-PI|END-PI|DCL-PR|END-PR)\\s+${escapedName}(?:[^A-Z0-9_@#$]|$)`,
            'gi'
          )
        });
      }
    }

    if (procedures.size === 0) return results;

    // Scan for procedure usages across the document in O(lines) via token lookup
    for (const line of lines) {
      if (line.isComment) continue;

      const upperText = maskStrings(stripInlineComment(line.text)).toUpperCase();
      const tokens = upperText.match(RE_IDENT_TOKENS);
      if (!tokens) continue;

      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        const info = procedures.get(tok);
        if (!info || info.isUsed) continue;

        if (line.index >= info.startLine && line.index <= info.endLine) {
          const textWithoutDecl = upperText.replace(info.declRegex, '');
          const remaining = textWithoutDecl.match(RE_IDENT_TOKENS);
          if (remaining && remaining.includes(tok)) {
            info.isUsed = true;
          }
        } else {
          const textWithoutDecls = upperText.replace(info.nonCallRegex, '');
          const remaining = textWithoutDecls.match(RE_IDENT_TOKENS);
          if (remaining && remaining.includes(tok)) {
            info.isUsed = true;
          }
        }
      }
    }

    // Report unused procedures
    for (const [_name, info] of procedures) {
      if (!info.isUsed) {
        results.push({
          line: info.line,
          column: info.column,
          endColumn: info.column + info.rawName.length,
          message: `REGLA PRC-001: El procedimiento "${info.rawName}" está definido pero no se usa en el programa.`,
          rule: 'PRC-001',
          severity
        });
      }
    }

    return results;
  }
};
