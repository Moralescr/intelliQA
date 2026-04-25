import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

const dclPattern = /^\s*DCL-S\s+(\w+)\s+(CHAR|VARCHAR|VARYING)\s*\(\s*(\d+)\s*\)/i;

export const dateAsCharRule: Rule = {
  name: 'DATE-001',
  configKey: 'rules.dateAsChar',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    const match = line.text.match(dclPattern);
    if (!match) return results;

    const datePatterns = config.get<string[]>('datePatterns', [
      'fecha', 'date', 'fec', 'dt', 'vto', 'vig', 'vencimiento', 'inicio', 'fin',
      'desde', 'hasta', 'nacimiento', 'alta', 'baja', 'registro', 'creacion', 'modificacion'
    ]);
    const severity = getSeverity(config.get<string>('severity.dateAsChar', 'error'));

    const varName  = match[1].toLowerCase();
    const charLen  = parseInt(match[3]);

    const isDateName   = datePatterns.some(p => varName.includes(p.toLowerCase()));
    const isDateLength = [6, 7, 8, 10].includes(charLen);

    if (isDateName && isDateLength) {
      const col = line.upperText.indexOf(match[2].toUpperCase());
      results.push({
        line: line.index,
        column: col,
        endColumn: col + match[2].length + match[3].length + 3,
        message: `⚠️ REGLA DATE-001: La variable "${match[1]}" parece ser una fecha pero está declarada como ${match[2]}(${charLen}). Use DATE, TIME o TIMESTAMP en su lugar.`,
        rule: 'DATE-001',
        severity,
        fix: {
          label: 'Cambiar a DATE',
          replacement: 'DATE',
          startCol: col,
          endCol: col + match[2].length + match[3].length + 3
        }
      });
    }

    return results;
  }
};
