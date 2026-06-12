import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

const magicPattern = /(?<![:(,]\s*)\b\d{3,}\b/g;
const allowedContexts = [/DCL-S|DCL-C|DCL-DS/i, /\*\*FREE/i, /COPYRIGHT/i];

export const magicNumbersRule: Rule = {
  name: 'NUM-001',
  configKey: 'rules.magicNumbers',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration, filename: string = ''): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;
    if (allowedContexts.some(ctx => ctx.test(line.text))) return results;

    const severity = getSeverity(config.get<string>('severity.magicNumbers', 'information'));

    let codeText = line.text.split('//')[0];
    if (filename.toLowerCase().endsWith('.clle')) {
      codeText = codeText.replace(/\/\*.*?\*\//g, '');
    }
    // Strip string literals to avoid matching numbers inside text strings 
    codeText = codeText.replace(/'[^']*'/g, '').replace(/"[^"]*"/g, '');

    let match;
    magicPattern.lastIndex = 0;
    while ((match = magicPattern.exec(codeText)) !== null) {
      results.push({
        line: line.index,
        column: match.index,
        endColumn: match.index + match[0].length,
        message: `REGLA NUM-001: Número constante "${match[0]}" detectado. Defina una constante con DCL-C para mejorar legibilidad y mantenimiento.`,
        rule: 'NUM-001',
        severity
      });
    }

    return results;
  }
};
