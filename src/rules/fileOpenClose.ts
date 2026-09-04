import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements } from '../helpers';

/**
 * Rule FIL-002: Validates that files declared with USROPN (User Open)
 * have explicit OPEN and CLOSE instructions in the code.
 */
export const fileOpenCloseRule: Rule = {
  name: 'FIL-002',
  configKey: 'rules.fileOpenClose',
  fileScope: true,
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = '', cachedStatements?: Statement[]): LintResult[] {
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, _filename: string = '', cachedStatements?: Statement[]): LintResult[] {
    const results: LintResult[] = [];
    const severity = getSeverity(config.get<string>('severity.fileOpenClose', 'warning'));

    interface UsropnFile {
      name: string;
      line: number;
      hasOpen: boolean;
      hasClose: boolean;
    }

    const usropnFiles = new Map<string, UsropnFile>();

    // Use cached statements if available, otherwise parse
    const statements = cachedStatements || parseStatements(lines);

    // Identify DCL-F declarations with USROPN
    for (const stmt of statements) {
      const dclfMatch = stmt.text.match(/\bDCL-F\s+(\w+)/i);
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
            hasClose: false
          });
        }
      }
    }

    if (usropnFiles.size === 0) return results;

    // Scan for OPEN and CLOSE instructions referencing the files
    const dclSkipRegex = /\bDCL-/;

    for (const stmt of statements) {
      const text = stmt.text;

      // Skip declaration statements
      if (dclSkipRegex.test(text)) continue;

      for (const [fileName, info] of usropnFiles) {
        // Check if the file name appears in this statement
        const fileNameRegex = new RegExp(`\\b${fileName}\\b`, 'i');
        if (!fileNameRegex.test(text)) continue;

        // Check for OPEN instruction
        if (/(?:^|\s|;)\s*OPEN\b/i.test(text)) {
          info.hasOpen = true;
        }

        // Check for CLOSE instruction
        if (/(?:^|\s|;)\s*CLOSE\b/i.test(text)) {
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
