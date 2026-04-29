import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

export const selectAsteriskRule: Rule = {
  name: 'SQL-002',
  configKey: 'rules.selectAsterisk',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    const severity = getSeverity(config.get<string>('severity.selectAsterisk', 'warning'));

    // Search for SELECT followed by at least one space and an asterisk.
    const regex = /\bSELECT\s+\*/;
    const match = line.upperText.match(regex);

    if (match) {
      const column = match.index || 0;
      results.push({
        line: line.index,
        column: column,
        endColumn: column + match[0].length,
        message: 'REGLA SQL-002: En sentencias SQL, evite usar "SELECT *". Defina explícitamente las columnas deseadas.',
        rule: 'SQL-002',
        severity
      });
    }

    return results;
  }
};
