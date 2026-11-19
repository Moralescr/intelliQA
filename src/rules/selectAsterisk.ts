import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity, stripInlineComment } from '../helpers';

const RE_SELECT_STAR = /\bSELECT\s+(?:[A-Z0-9_@#$]+\.)?\*/;

export const selectAsteriskRule: Rule = {
  name: 'SQL-002',
  configKey: 'rules.selectAsterisk',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    // Search for SELECT followed by * or alias.* (outside inline comments)
    const upperCode = stripInlineComment(line.text).toUpperCase();
    const match = upperCode.match(RE_SELECT_STAR);

    if (match) {
      const severity = getSeverity(config.get<string>('severity.selectAsterisk', 'warning'));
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
