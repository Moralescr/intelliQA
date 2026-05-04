import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

export const noKdsRule: Rule = {
  name: 'OPC-002',
  configKey: 'rules.noKds',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    const upperLine = line.upperText;

    // Check if it's a search operation (CHAIN, SETLL, SETGT, READE, READPE)
    // and if it contains %KDS
    const searchOpPattern = /\b(CHAIN|SETLL|SETGT|READE|READPE)\s+.*%KDS\s*\(/i;

    if (searchOpPattern.test(upperLine)) {
      const severity = getSeverity(config.get<string>('severity.noKds', 'warning'));

      const match = line.text.match(/%KDS\s*\([^)]*\)/i) || line.text.match(/%KDS/i);
      const column = match ? line.text.indexOf(match[0]) : 0;
      const endColumn = column + (match ? match[0].length : 5);

      results.push({
        line: line.index,
        column: column,
        endColumn: endColumn,
        message: 'No se permite el uso de %KDS en operaciones de búsqueda. Especifique las llaves directamente.',
        severity: severity,
        rule: 'OPC-002'
      });
    }

    return results;
  }
};
