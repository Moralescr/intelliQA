import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity, stripInlineComment } from '../helpers';

const RE_SEARCH_KDS = /\b(CHAIN|SETLL|SETGT|READE|READPE)(?:\s*\([a-z]{1,3}\))?\s+.*%KDS\s*\(/i;

export const noKdsRule: Rule = {
  name: 'OPC-002',
  configKey: 'rules.noKds',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    const codeText = stripInlineComment(line.text);
    const upperCode = codeText.toUpperCase();

    if (RE_SEARCH_KDS.test(upperCode)) {
      const severity = getSeverity(config.get<string>('severity.noKds', 'warning'));

      const match = codeText.match(/%KDS\s*\([^)]*\)/i) || codeText.match(/%KDS/i);
      const column = match ? codeText.indexOf(match[0]) : 0;
      const endColumn = column + (match ? match[0].length : 5);

      results.push({
        line: line.index,
        column: column,
        endColumn: endColumn,
        message: 'REGLA OPC-002: No se permite el uso de %KDS en operaciones de búsqueda. Especifique las llaves directamente.',
        severity: severity,
        rule: 'OPC-002'
      });
    }

    return results;
  }
};
