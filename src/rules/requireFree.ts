import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';

export const requireFreeRule: Rule = {
  name: 'FMT-001',
  configKey: 'rules.requireFree',
  checkLine(line: LineMetadata, _config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    
    // Solo aplica a la primera línea
    if (line.index !== 0) return results;

    const firstLine = line.text.trim().toUpperCase();
    if (!firstLine.startsWith('**FREE')) {
      results.push({
        line: 0,
        column: 0,
        endColumn: line.text.length,
        message: `⚠️ REGLA FMT-001: El archivo debe comenzar con **FREE para usar formato libre. El código en formato fijo es considerado obsoleto.`,
        rule: 'FMT-001',
        severity: vscode.DiagnosticSeverity.Warning
      });
    }

    return results;
  }
};
