import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

const sqlCharOnDate = /CHAR\s*\(\s*(\w*(?:fecha|fec|date|dt)\w*)\s*[,)]/gi;
const inSQLStart    = /^\s*(EXEC\s+SQL|\/SQL\s+EXEC)/i;
const inSQLEnd      = /END-EXEC|ENDEXEC/i;

export const sqlDateFunctionsRule: Rule = {
  name: 'DATE-003',
  configKey: 'rules.sqlDateFunctions',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    const severity = getSeverity(config.get<string>('severity.sqlDateFunctions', 'error'));
    
    let inSQLBlock = false;

    for (const line of lines) {
      if (inSQLStart.test(line.text)) inSQLBlock = true;
      if (inSQLEnd.test(line.text)) inSQLBlock = false;

      if (inSQLBlock && !line.isComment) {
        let match;
        sqlCharOnDate.lastIndex = 0;
        while ((match = sqlCharOnDate.exec(line.text)) !== null) {
          results.push({
            line: line.index,
            column: match.index,
            endColumn: match.index + match[0].length,
            message: `⚠️ REGLA DATE-003: Evite convertir campos de fecha a CHAR en SQL. Use funciones como DATE(), TIMESTAMP_FORMAT() o parámetros con tipo DATE directamente.`,
            rule: 'DATE-003',
            severity
          });
        }
      }
    }

    return results;
  }
};
