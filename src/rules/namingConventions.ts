import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';


export const namingConventionsRule: Rule = {
  name: 'NOM-001',
  configKey: 'rules.namingConvention',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration, filename: string = ''): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    let codeText = line.text.split('//')[0];
    if (filename.toLowerCase().endsWith('.clle')) {
      codeText = codeText.replace(/\/\*.*?\*\//g, '');
    }
    const dclConst = /\bDCL-C\s+([a-z]\w*)\s+/i;
    const constMatch = codeText.match(dclConst);
    if (constMatch && constMatch[1] !== constMatch[1].toUpperCase()) {
      const col = line.text.indexOf(constMatch[1]);
      results.push({
        line: line.index,
        column: col,
        endColumn: col + constMatch[1].length,
        message: `REGLA NOM-001: La constante "${constMatch[1]}" debe estar en MAYÚSCULAS (ej: ${constMatch[1].toUpperCase()}).`,
        rule: 'NOM-001',
        severity: getSeverity(config.get<string>('severity.namingConvention', 'information'))
      });
    }

    return results;
  }
};
