import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, isCopybook } from '../helpers';

export const blankLiteralRule: Rule = {
  name: 'VAR-002',
  configKey: 'rules.blankLiteral',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = '', cachedStatements?: Statement[]): LintResult[] {
    const results: LintResult[] = [];

    if (isCopybook(filename)) {
      return [];
    }

    const severity = getSeverity(config.get<string>('severity.blankLiteral', 'information'));
    const statements = cachedStatements || parseStatements(lines, filename);

    for (const stmt of statements) {
      const text = stmt.text;

      // A) Check INZ('') or INZ(' ') in declarations (DCL-S, DCL-DS, DCL-SUBF)
      if (/\bDCL-S\b|\bDCL-DS\b|\bDCL-SUBF\b/i.test(text)) {
        const inzMatch = text.match(/\bINZ\s*\(\s*'\s*'\s*\)/i);
        if (inzMatch) {
          const col = Math.max(0, stmt.startLineText.search(/\bINZ\b/i));
          results.push({
            line: stmt.startLine,
            column: col,
            endColumn: stmt.startLineText.length,
            message: `REGLA VAR-002: No use INZ('') ni INZ(' ') con comillas vacías o espacios. Use INZ(*BLANKS) o INZ(*BLANK).`,
            rule: 'VAR-002',
            severity
          });
        }
        continue;
      }

      // B) Check Assignments in body: var = '' or var = ' ' or var = '   '
      const assignMatch = text.match(/\b([A-Za-z0-9_#@$]+(?:\.[A-Za-z0-9_#@$]+)?)\s*=\s*'\s*'\s*;/);
      if (assignMatch) {
        const rawVarName = assignMatch[1];
        const col = Math.max(0, stmt.startLineText.search(/=/));
        results.push({
          line: stmt.startLine,
          column: col,
          endColumn: stmt.startLineText.length,
          message: `REGLA VAR-002: No asigne comillas vacías ('') ni espacios (' ') a "${rawVarName}". Use *BLANKS o la instrucción CLEAR.`,
          rule: 'VAR-002',
          severity
        });
      }
    }

    return results;
  }
};
