import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

const tsPatterns  = ['timestamp', 'ts', 'tstmp', 'timest', 'hora', 'time', 'hms'];
const dclPattern  = /^\s*DCL-S\s+(\w+)\s+(CHAR|VARCHAR)\s*\(\s*(\d+)\s*\)/i;

export const timestampAsCharRule: Rule = {
  name: 'DATE-002',
  configKey: 'rules.timestampAsChar',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    const match = line.text.match(dclPattern);
    if (!match) return results;

    const severity = getSeverity(config.get<string>('severity.timestampAsChar', 'error'));

    const varName  = match[1].toLowerCase();
    const charLen  = parseInt(match[3]);
    const isTimestampName   = tsPatterns.some(p => varName.includes(p));
    const isTimestampLength = [19, 20, 26].includes(charLen);

    if (isTimestampName && isTimestampLength) {
      const col = line.upperText.indexOf(match[2].toUpperCase());
      results.push({
        line: line.index,
        column: col,
        endColumn: col + match[2].length,
        message: `⚠️ REGLA DATE-002: La variable "${match[1]}" parece ser un TIMESTAMP pero está declarada como ${match[2]}(${charLen}). Use TIMESTAMP en su lugar.`,
        rule: 'DATE-002',
        severity
      });
    }
    return results;
  }
};
