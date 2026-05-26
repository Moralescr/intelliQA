import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

const magicPattern = /(?<![:(,\s])\b([2-9]\d{2,}|\d{4,})\b(?!\s*[;:])/g;
const allowedContexts = [/DCL-S|DCL-C|DCL-DS/i, /\*\*FREE/i];

export const magicNumbersRule: Rule = {
  name: 'NUM-001',
  configKey: 'rules.magicNumbers',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration, filename: string = ''): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;
    if (allowedContexts.some(ctx => ctx.test(line.text))) return results;

    const severity = getSeverity(config.get<string>('severity.magicNumbers', 'information'));

    let match;
    magicPattern.lastIndex = 0;
    let codeText = line.text.split('//')[0];
    if (filename.toLowerCase().endsWith('.clle')) {
      codeText = codeText.replace(/\/\*.*?\*\//g, '');
    }
    while ((match = magicPattern.exec(codeText)) !== null) {
      results.push({
        line: line.index,
        column: match.index,
        endColumn: match.index + match[0].length,
        message: `REGLA NUM-001: Número constante "${match[1]}" detectado. Defina una constante con DCL-C para mejorar legibilidad y mantenimiento.`,
        rule: 'NUM-001',
        severity
      });
    }

    return results;
  }
};
