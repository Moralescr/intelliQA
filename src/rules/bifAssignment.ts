import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity, stripInlineComment } from '../helpers';

const RE_BIF_ASSIGN = /=\s*\(?\s*(NOT\b\s*\(?\s*)?%(FOUND|EQUAL|EOF)\b/i;
const RE_CONDITIONAL_STMT = /^\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?(?:IF|ELSEIF|ELSE\s+IF|WHEN|DOW|DOU)\b/i;

export const bifAssignmentRule: Rule = {
  name: 'BIF-001',
  configKey: 'rules.bifAssignment',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    const codeText = stripInlineComment(line.text);
    if (RE_CONDITIONAL_STMT.test(codeText)) return results;

    // Detect assignment of built-in functions (including negations with NOT)
    const match = codeText.match(RE_BIF_ASSIGN);

    if (match) {
      const severity = getSeverity(config.get<string>('severity.bifAssignment', 'error'));
      const column = match.index || 0;
      const hasNot = Boolean(match[1]);
      const bif = match[2].toUpperCase();
      const prefix = hasNot ? 'not %' : '%';
      results.push({
        line: line.index,
        column: column,
        endColumn: column + match[0].length,
        message: `REGLA BIF-001: Evite asignar ${prefix}${bif} a un indicador o variable. Úselo directamente en la sentencia de control (ej. if ${prefix}${bif}).`,
        rule: 'BIF-001',
        severity
      });
    }

    return results;
  }
};
