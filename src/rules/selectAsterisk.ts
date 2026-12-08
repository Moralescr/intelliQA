import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity, stripInlineComment, maskStrings } from '../helpers';

const RE_SELECT_STAR = /\bSELECT\s+(?:(?:DISTINCT|ALL)\s+)?(?:[A-Z0-9_@#$]+\.)?\*(?![A-Z0-9_@#$])/;

function stripSqlLineComment(text: string): string {
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'") {
      if (inString && text[i + 1] === "'") {
        i++;
        continue;
      }
      inString = !inString;
    } else if (!inString && ch === '-' && text[i + 1] === '-') {
      return text.substring(0, i);
    }
  }
  return text;
}

export const selectAsteriskRule: Rule = {
  name: 'SQL-002',
  configKey: 'rules.selectAsterisk',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    // Search for SELECT * / SELECT alias.* / SELECT DISTINCT * outside inline/SQL comments and string literals
    const codeNoComments = stripSqlLineComment(stripInlineComment(line.text));
    const upperCode = maskStrings(codeNoComments).toUpperCase();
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
