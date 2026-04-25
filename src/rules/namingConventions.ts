import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

const dclConst = /^\s*DCL-C\s+([a-z]\w*)\s+/i;

export const namingConventionsRule: Rule = {
  name: 'NOM-001',
  configKey: 'rules.namingConvention',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    const constMatch = line.text.match(dclConst);
    if (constMatch && constMatch[1] !== constMatch[1].toUpperCase()) {
      const col = line.text.indexOf(constMatch[1]);
      results.push({
        line: line.index,
        column: col,
        endColumn: col + constMatch[1].length,
        message: `💡 REGLA NOM-001: La constante "${constMatch[1]}" debe estar en MAYÚSCULAS (ej: ${constMatch[1].toUpperCase()}).`,
        rule: 'NOM-001',
        severity: getSeverity(config.get<string>('severity.namingConvention', 'information'))
      });
    }

    return results;
  }
};
