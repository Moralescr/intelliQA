import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements } from '../helpers';
import { identRegex } from '../dsParser';

const RE_DCL_F = /\bDCL-F\s+([\w$#@]+)/i;
const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;
const RE_CLOSE_ALL = /(?:^|\s|;)\s*CLOSE\s+\*ALL\b/i;

/**
 * Rule FIL-002: Validates that files declared with USROPN (User Open)
 * have explicit OPEN and CLOSE instructions in the code.
 */
export const fileOpenCloseRule: Rule = {
  name: 'FIL-002',
  configKey: 'rules.fileOpenClose',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, _filename: string = '', cachedStatements?: Statement[]): LintResult[] {
    const results: LintResult[] = [];
    const severity = getSeverity(config.get<string>('severity.fileOpenClose', 'warning'));

    interface UsropnFile {
      name: string;
      line: number;
      hasOpen: boolean;
      hasClose: boolean;
      fileNameRegex: RegExp;
    }

    const usropnFiles = new Map<string, UsropnFile>();

    // Use cached statements if available, otherwise parse
    const statements = cachedStatements || parseStatements(lines);

    // Identify DCL-F declarations with USROPN
    for (const stmt of statements) {
      const dclfMatch = stmt.text.match(RE_DCL_F);
      if (dclfMatch) {
        // Skip PRINTER and WORKSTN (display) files
        if (/\b(?:PRINTER|WORKSTN)\b/i.test(stmt.text)) {
          continue;
        }

        // Check if USROPN is present
        if (/\bUSROPN\b/i.test(stmt.text)) {
          const fileName = dclfMatch[1].toUpperCase();
          usropnFiles.set(fileName, {
            name: fileName,
            line: stmt.startLine,
            hasOpen: false,
            hasClose: false,
            fileNameRegex: identRegex(fileName)
          });
        }
      }
    }

    if (usropnFiles.size === 0) return results;

    // Scan for OPEN and CLOSE instructions referencing the files
    const dclSkipRegex = /\bDCL-/;
    const openRegex = /(?:^|\s|;)\s*OPEN\b/i;
    const closeRegex = /(?:^|\s|;)\s*CLOSE\b/i;

    for (const stmt of statements) {
      const text = stmt.text;

      // Skip declaration and SQL statements
      if (dclSkipRegex.test(text) || RE_EXEC_SQL.test(text)) continue;

      const hasOpenStmt = openRegex.test(text);
      const hasCloseStmt = closeRegex.test(text);
      if (!hasOpenStmt && !hasCloseStmt) continue;

      if (hasCloseStmt && RE_CLOSE_ALL.test(text)) {
        for (const [, info] of usropnFiles) {
          info.hasClose = true;
        }
      }

      for (const [, info] of usropnFiles) {
        if (!info.fileNameRegex.test(text)) continue;

        if (hasOpenStmt) {
          info.hasOpen = true;
        }
        if (hasCloseStmt) {
          info.hasClose = true;
        }
      }
    }

    // Report diagnostics
    for (const [fileName, info] of usropnFiles) {
      if (!info.hasOpen) {
        results.push({
          line: info.line,
          column: 0,
          endColumn: info.name.length + 6,
          message: `REGLA FIL-002: El archivo "${fileName}" está declarado con USROPN pero no se encontró una instrucción OPEN en el código.`,
          rule: 'FIL-002',
          severity
        });
      }

      if (!info.hasClose) {
        results.push({
          line: info.line,
          column: 0,
          endColumn: info.name.length + 6,
          message: `REGLA FIL-002: El archivo "${fileName}" está declarado con USROPN pero no se encontró una instrucción CLOSE en el código.`,
          rule: 'FIL-002',
          severity
        });
      }
    }

    return results;
  }
};
