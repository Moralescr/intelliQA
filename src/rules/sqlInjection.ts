import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

const sqlStringPattern = /'(?:[^']|'')*\b(?:SELECT|UPDATE|INSERT|DELETE|WHERE)\b(?:[^']|'')*'/i;
const executeImmediatePattern = /EXEC\s+SQL\s+EXECUTE\s+IMMEDIATE\b/i;

export const sqlInjectionRule: Rule = {
  name: 'SQL-001',
  configKey: 'rules.sqlInjection',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    const severity = getSeverity(config.get<string>('severity.sqlInjection', 'warning'));

    const execMatch = line.text.match(executeImmediatePattern);
    if (execMatch) {
      results.push({
        line: line.index,
        column: execMatch.index || 0,
        endColumn: (execMatch.index || 0) + execMatch[0].length,
        message: `⚠️ REGLA SQL-001: Posible inyección SQL. El uso de EXECUTE IMMEDIATE impide usar marcadores de parámetros (?). Considere usar PREPARE y EXECUTE USING.`,
        rule: 'SQL-001',
        severity
      });
      return results;
    }

    const sqlMatch = line.text.match(sqlStringPattern);
    if (sqlMatch) {
      const lineWithoutStrings = line.text.replace(/'(?:[^']|'')*'/g, '');
      
      if (lineWithoutStrings.includes('+')) {
        results.push({
          line: line.index,
          column: sqlMatch.index || 0,
          endColumn: (sqlMatch.index || 0) + sqlMatch[0].length,
          message: `⚠️ REGLA SQL-001: Posible inyección SQL. Se detectó concatenación en una cadena SQL. Evite concatenar valores directamente, use marcadores de parámetros (?).`,
          rule: 'SQL-001',
          severity
        });
      }
    }

    return results;
  }
};
