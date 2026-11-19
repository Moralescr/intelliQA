import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, isCopybook } from '../helpers';

export const requireInzRule: Rule = {
  name: 'VAR-001',
  configKey: 'rules.requireInz',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = '', cachedStatements?: Statement[]): LintResult[] {
    const results: LintResult[] = [];

    if (isCopybook(filename)) {
      return [];
    }

    const severity = getSeverity(config.get<string>('severity.requireInz', 'warning'));

    // Use cached statements if available, otherwise parse
    const statements = cachedStatements || parseStatements(lines);

    let inPrOrPi = false;

    for (const stmt of statements) {
      const upperText = stmt.text;

      // Track Procedure Interfaces or Prototypes (params don't need INZ)
      if (/\bDCL-PR\b|\bDCL-PI\b/i.test(upperText)) {
        inPrOrPi = true;
      }

      if (inPrOrPi) {
        if (/\bEND-PR\b|\bEND-PI\b/i.test(upperText)) {
          inPrOrPi = false;
        }
        continue;
      }

      // Standalone variables (DCL-S)
      if (/\bDCL-S\b/i.test(upperText)) {
        if (!/\bINZ\b/i.test(upperText) &&
          !/\b(?:VARCHAR|VARYING)\b/i.test(upperText) &&
          !/\bTEMPLATE\b/i.test(upperText) &&
          !/\bIMPORT\b/i.test(upperText) &&
          !/\bEXPORT\b/i.test(upperText) &&
          !/\bBASED\s*\(/i.test(upperText) &&
          !/\bPOINTER\b/i.test(upperText) &&
          !/\bDIM\b/i.test(upperText) &&
          !/\bLIKE\s*\(/i.test(upperText)) {

          const col = Math.max(0, stmt.startLineText.search(/DCL-S/i));
          results.push({
            line: stmt.startLine,
            column: col,
            endColumn: stmt.startLineText.length,
            message: 'REGLA VAR-001: Todas las variables definidas deben inicializarse explícitamente con INZ.',
            rule: 'VAR-001',
            severity
          });
        }
      }
    }

    return results;
  }
};
