import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

export const requireFreeRule: Rule = {
  name: 'FMT-001',
  configKey: 'rules.requireFree',
  fileScope: true,
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration, filename: string = ''): LintResult[] {
    const results: LintResult[] = [];

    // Only applies to the first line
    if (line.index !== 0) return results;

    if (filename) {
      const lower = filename.toLowerCase();
      if (
        lower.endsWith('.dspf') ||
        lower.endsWith('.clle') ||
        lower.endsWith('.prtf') ||
        lower.endsWith('.pf') ||
        lower.endsWith('.lf') ||
        lower.endsWith('.txt')
      ) {
        return results;
      }
    }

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
