import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

const magicPattern = /(?<![:(,]\s*)\b\d{3,}\b/g;
const allowedContexts = [/DCL-S|DCL-C|DCL-DS/i, /\*\*FREE/i, /COPYRIGHT/i];

function isAdjacentToOperator(text: string, startIndex: number, length: number): boolean {
  // Look backwards for the first non-whitespace sequence (up to 2 chars)
  let beforeStr = '';
  for (let i = startIndex - 1; i >= 0; i--) {
    if (!/\s/.test(text[i])) {
      if (i > 0 && !/\s/.test(text[i - 1])) {
        beforeStr = text[i - 1] + text[i];
      } else {
        beforeStr = text[i];
      }
      break;
    }
  }

  // Look forwards for the first non-whitespace sequence (up to 2 chars)
  let afterStr = '';
  for (let i = startIndex + length; i < text.length; i++) {
    if (!/\s/.test(text[i])) {
      if (i + 1 < text.length && !/\s/.test(text[i + 1])) {
        afterStr = text[i] + text[i + 1];
      } else {
        afterStr = text[i];
      }
      break;
    }
  }

  const ignoredOperators = ['+', '-', '*', '/', '<', '>', '<=', '>=', '+=', '-=', '*=', '/='];

  return (
    ignoredOperators.some(op => beforeStr.endsWith(op) || beforeStr === op) ||
    ignoredOperators.some(op => afterStr.startsWith(op) || afterStr === op)
  );
}

export const magicNumbersRule: Rule = {
  name: 'NUM-001',
  configKey: 'rules.magicNumbers',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration, filename: string = ''): LintResult[] {
    const results: LintResult[] = [];
    if (filename) {
      const lower = filename.toLowerCase();
      if (lower.endsWith('.dspf') || lower.endsWith('.prtf') || lower.endsWith('.clle')) {
        return results;
      }
    }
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
      if (isAdjacentToOperator(codeText, match.index, match[0].length)) {
        continue;
      }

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
