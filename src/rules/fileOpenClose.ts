import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, maskStrings } from '../helpers';
import { escapeRegExp } from '../dsParser';

const RE_DCL_F = /^\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?DCL-F\s+([\w$#@]+)/i;
const RE_SKIP_FILE = /\b(?:PRINTER|WORKSTN|TEMPLATE)\b/i;
const RE_USROPN = /\bUSROPN\b/i;
const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;
const RE_DCL_SKIP = /^\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?DCL-/i;
const RE_OPEN_STMT = /(?:^|;)\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?OPEN(?:\s*\([a-z]{1,3}\))?\s+/i;
const RE_CLOSE_STMT = /(?:^|;)\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?CLOSE(?:\s*\([a-z]{1,3}\))?\s+/i;
const RE_CLOSE_ALL = /(?:^|;)\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?CLOSE(?:\s*\([a-z]{1,3}\))?\s+\*ALL\b/i;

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
      openFileRegex: RegExp;
      closeFileRegex: RegExp;
    }

    const usropnFiles = new Map<string, UsropnFile>();

    // Use cached statements if available, otherwise parse
    const statements = cachedStatements || parseStatements(lines);

    // Identify DCL-F declarations with USROPN
    for (const stmt of statements) {
      const maskedStmt = maskStrings(stmt.text);
      const dclfMatch = maskedStmt.match(RE_DCL_F);
      if (dclfMatch) {
        // Skip PRINTER, WORKSTN (display), and TEMPLATE files
        if (RE_SKIP_FILE.test(maskedStmt)) {
          continue;
        }

        // Check if USROPN is present
        if (RE_USROPN.test(maskedStmt)) {
          const fileName = dclfMatch[1].toUpperCase();
          const escaped = escapeRegExp(fileName);
          usropnFiles.set(fileName, {
            name: fileName,
            line: stmt.startLine,
            hasOpen: false,
            hasClose: false,
            openFileRegex: new RegExp(
              `(?:^|;)\\s*(?:(?:CL\\d{2,4}|\\d{1,6})\\s+)?OPEN(?:\\s*\\([a-z]{1,3}\\))?\\s+${escaped}(?:[^A-Za-z0-9_@#$]|$)`,
              'i'
            ),
            closeFileRegex: new RegExp(
              `(?:^|;)\\s*(?:(?:CL\\d{2,4}|\\d{1,6})\\s+)?CLOSE(?:\\s*\\([a-z]{1,3}\\))?\\s+${escaped}(?:[^A-Za-z0-9_@#$]|$)`,
              'i'
            )
          });
        }
      }
    }

    if (usropnFiles.size === 0) return results;

    // Scan for OPEN and CLOSE instructions referencing the files
    for (const stmt of statements) {
      const text = maskStrings(stmt.text);

      // Skip declaration and SQL statements
      if (RE_DCL_SKIP.test(text) || RE_EXEC_SQL.test(text)) continue;

      const hasOpenStmt = RE_OPEN_STMT.test(text);
      const hasCloseStmt = RE_CLOSE_STMT.test(text);
      if (!hasOpenStmt && !hasCloseStmt) continue;

      if (hasCloseStmt && RE_CLOSE_ALL.test(text)) {
        for (const [, info] of usropnFiles) {
          info.hasClose = true;
        }
      }

      const upperText = text.toUpperCase();
      for (const [, info] of usropnFiles) {
        if (!upperText.includes(info.name)) continue;

        if (hasOpenStmt && info.openFileRegex.test(text)) {
          info.hasOpen = true;
        }
        if (hasCloseStmt && info.closeFileRegex.test(text)) {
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
