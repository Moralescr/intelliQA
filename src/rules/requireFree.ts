import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

export const requireFreeRule: Rule = {
  name: 'FMT-001',
  configKey: 'rules.requireFree',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];

    // Only applies to the first line
    if (line.index !== 0) return results;

    const firstLine = line.text.trim().toUpperCase();
    if (!firstLine.startsWith('**FREE')) {
      const severity = getSeverity(config.get<string>('severity.requireFree', 'warning'));
      results.push({
        line: 0,
        column: 0,
        endColumn: line.text.length,
        message: `REGLA FMT-001: El archivo debe comenzar con **FREE para usar formato libre. El código en formato fijo es considerado obsoleto.`,
        rule: 'FMT-001',
        severity
      });
    }

    return results;
  }
};
