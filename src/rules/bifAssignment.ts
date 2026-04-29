import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

export const bifAssignmentRule: Rule = {
  name: 'BIF-001',
  configKey: 'rules.bifAssignment',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    const severity = getSeverity(config.get<string>('severity.bifAssignment', 'error'));

    // Detect asignation of the built-in functions
    const regex = /=\s*%(FOUND|EQUAL|EOF)\b/i;
    const match = line.text.match(regex);

    if (match) {
      const column = match.index || 0;
      const bif = match[1].toUpperCase();
      results.push({
        line: line.index,
        column: column,
        endColumn: column + match[0].length,
        message: `REGLA BIF-001: Evite asignar %${bif} a un indicador o variable. Úselo directamente en la sentencia de control (ej. if %${bif};).`,
        rule: 'BIF-001',
        severity
      });
    }

    return results;
  }
};
