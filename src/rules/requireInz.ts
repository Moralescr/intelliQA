import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

export const requireInzRule: Rule = {
  name: 'VAR-001',
  configKey: 'rules.requireInz',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    const severity = getSeverity(config.get<string>('severity.requireInz', 'warning'));

    let inPrOrPi = false;

    for (const line of lines) {
      if (line.isComment) continue;
      const upperText = line.upperText.trim();
      if (!upperText) continue;

      // Track Procedure Interfaces or Prototypes (params don't need INZ)
      if (/\bDCL-PR\b|\bDCL-PI\b/i.test(upperText)) {
        inPrOrPi = true;
      }
      if (/\bEND-PR\b|\bEND-PI\b/i.test(upperText)) {
        inPrOrPi = false;
        continue;
      }
      if (inPrOrPi) continue;

      // Standalone variables (DCL-S)
      if (/\bDCL-S\b/i.test(upperText)) {
        if (!upperText.includes('INZ') &&
          !upperText.includes('TEMPLATE') &&
          !upperText.includes('IMPORT') &&
          !upperText.includes('EXPORT') &&
          !upperText.includes('BASED(') &&
          !upperText.includes('CTDATA') &&
          !/LIKE\s*\(/.test(upperText)) {

          const col = Math.max(0, line.text.search(/DCL-S/i));
          results.push({
            line: line.index,
            column: col,
            endColumn: line.text.length,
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
