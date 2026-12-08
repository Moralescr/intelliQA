import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, isCopybook, maskStrings } from '../helpers';

const RE_DCL_PR_PI = /^\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?DCL-(?:PR|PI)\b/i;
const RE_END_PR_PI = /\bEND-(?:PR|PI)\b/i;
const RE_DCL_S = /^\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?DCL-S\s+([A-Z0-9_@#$]+)([\s\S]*)/i;
const RE_EXEMPT_OR_INZ = /(?<![A-Z0-9_@#$])(?:INZ|VARCHAR|VARYING|TEMPLATE|IMPORT|EXPORT|POINTER|DIM|CTDATA|FROMFILE|OBJECT)(?![A-Z0-9_@#$])|(?<![A-Z0-9_@#$])(?:BASED|LIKE)\s*\(/i;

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
      const maskedText = maskStrings(stmt.text);

      // Track Procedure Interfaces or Prototypes (params don't need INZ)
      if (RE_DCL_PR_PI.test(maskedText)) {
        if (!RE_END_PR_PI.test(maskedText)) {
          inPrOrPi = true;
        }
        continue;
      }

      if (inPrOrPi) {
        if (RE_END_PR_PI.test(maskedText)) {
          inPrOrPi = false;
        }
        continue;
      }

      // Standalone variables (DCL-S)
      const dclMatch = maskedText.match(RE_DCL_S);
      if (dclMatch) {
        const restOfDecl = dclMatch[2];
        if (!RE_EXEMPT_OR_INZ.test(restOfDecl)) {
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
