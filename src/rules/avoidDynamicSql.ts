import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, isCopybook } from '../helpers';

// Pre-compiled regex patterns for detecting dynamic SQL execution in embedded SQL
const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;
const RE_PREPARE_FROM = /\bPREPARE\s+[\s\S]+?\bFROM\b/i;
const RE_EXECUTE_IMMEDIATE = /\bEXECUTE\s+IMMEDIATE\b/i;

/**
 * Returns true only for files with a .sqlrpgle extension (case-insensitive).
 */
function isSqlRpgle(filename: string): boolean {
  return filename.toLowerCase().endsWith('.sqlrpgle');
}

export const avoidDynamicSqlRule: Rule = {
  name: 'SQL-004',
  configKey: 'rules.avoidDynamicSql',
  checkDocument(
    lines: LineMetadata[],
    config: vscode.WorkspaceConfiguration,
    filename: string = '',
    cachedStatements?: Statement[]
  ): LintResult[] {
    const results: LintResult[] = [];

    // Only applies to .sqlrpgle programs
    if (!isSqlRpgle(filename)) {
      return [];
    }

    // Skip copybooks
    if (isCopybook(filename)) {
      return [];
    }

    const severity = getSeverity(config.get<string>('severity.avoidDynamicSql', 'warning'));
    const statements = cachedStatements || parseStatements(lines, filename);

    for (const stmt of statements) {
      // Only inspect EXEC SQL blocks
      if (!RE_EXEC_SQL.test(stmt.text)) {
        continue;
      }

      // Check if statement contains PREPARE ... FROM or EXECUTE IMMEDIATE
      const isPrepare = RE_PREPARE_FROM.test(stmt.text);
      const isExecImmediate = RE_EXECUTE_IMMEDIATE.test(stmt.text);

      if (isPrepare || isExecImmediate) {
        // Find the line and column where the dynamic SQL keyword is located
        let targetLine = stmt.startLine;
        let col = 0;
        let endCol = lines[targetLine]?.text.length || 0;

        for (let l = stmt.startLine; l <= stmt.endLine; l++) {
          const lineObj = lines[l];
          if (!lineObj || lineObj.isComment) continue;

          const match = isPrepare
            ? lineObj.text.match(/\bPREPARE\b/i)
            : lineObj.text.match(/\bEXECUTE\s+IMMEDIATE\b/i);

          if (match && match.index !== undefined) {
            targetLine = l;
            col = match.index;
            endCol = match.index + match[0].length;
            break;
          }
        }

        const dynamicType = isPrepare ? 'PREPARE' : 'EXECUTE IMMEDIATE';

        results.push({
          line: targetLine,
          column: col,
          endColumn: endCol,
          message:
            `REGLA SQL-004: Evite ejecutar sentencias SQL dinámicas a partir de variables CHAR/VARCHAR o literales (${dynamicType}). ` +
            `Privilegie el uso de SQL estático directo para optimizar el rendimiento de la base de datos y garantizar la trazabilidad de objetos (DSPPGMREF).`,
          rule: 'SQL-004',
          severity
        });
      }
    }

    return results;
  }
};
