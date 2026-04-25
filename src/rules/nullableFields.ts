import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

export const nullableFieldsRule: Rule = {
  name: 'NULL-001',
  configKey: 'rules.nullableFields',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    const severity = getSeverity(config.get<string>('severity.nullableFields', 'warning'));

    let hasNullableFields  = false;
    let hasNullIndicators  = false;

    for (const line of lines) {
      if (/ALWNULL/i.test(line.text))            hasNullableFields = true;
      if (/%NULLIND|SQL_NULL/i.test(line.text))  hasNullIndicators = true;
      
      if (hasNullableFields && hasNullIndicators) break; // Optimization
    }

    if (hasNullableFields && !hasNullIndicators) {
      results.push({
        line: 0,
        column: 0,
        endColumn: 0,
        message: `⚠️ REGLA NULL-001: El programa usa campos con ALWNULL pero no parece manejar indicadores nulos (%NULLIND). Verifique el manejo de valores nulos en SQL embebido.`,
        rule: 'NULL-001',
        severity
      });
    }

    return results;
  }
};
