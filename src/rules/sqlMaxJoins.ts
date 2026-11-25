import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, isCopybook, stripInlineComment, maskStrings } from '../helpers';

// Pre-compiled regexes for maximum performance and zero re-allocation overhead
const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;

/**
 * Matches any JOIN keyword variant:
 *   JOIN, INNER JOIN, LEFT JOIN, LEFT OUTER JOIN,
 *   RIGHT JOIN, RIGHT OUTER JOIN, FULL JOIN, FULL OUTER JOIN, CROSS JOIN
 * Each match counts as one JOIN clause.
 */
const RE_JOIN = /\b(?:(?:LEFT|RIGHT|FULL)\s+(?:OUTER\s+)?|INNER\s+|CROSS\s+)?JOIN\b/gi;

/**
 * Returns true only for files with a .sqlrpgle extension (case-insensitive).
 */
function isSqlRpgle(filename: string): boolean {
  return filename.toLowerCase().endsWith('.sqlrpgle');
}

function stripSqlLineComment(text: string): string {
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'") {
      if (inString && text[i + 1] === "'") {
        i++;
        continue;
      }
      inString = !inString;
    } else if (!inString && ch === '-' && text[i + 1] === '-') {
      return text.substring(0, i);
    }
  }
  return text;
}

function buildCleanSqlText(lines: LineMetadata[], stmt: Statement): string {
  const parts: string[] = [];
  for (let l = stmt.startLine; l <= stmt.endLine && l < lines.length; l++) {
    const lineObj = lines[l];
    if (!lineObj || lineObj.isComment) continue;
    const noComment = stripSqlLineComment(stripInlineComment(lineObj.text));
    parts.push(maskStrings(noComment));
  }
  return parts.join(' ');
}

export const sqlMaxJoinsRule: Rule = {
  name: 'SQL-003',
  configKey: 'rules.sqlMaxJoins',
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

    const severity = getSeverity(config.get<string>('severity.sqlMaxJoins', 'warning'));
    const maxJoins = config.get<number>('maxSqlJoins', 3);
    const statements = cachedStatements || parseStatements(lines);

    for (const stmt of statements) {
      // Only inspect EXEC SQL blocks
      if (!RE_EXEC_SQL.test(stmt.text)) {
        continue;
      }

      // Fast-path count: skip clean-text reconstruction unless raw JOIN count exceeds maxJoins
      const rawJoinMatches = stmt.text.match(RE_JOIN);
      if (!rawJoinMatches || rawJoinMatches.length <= maxJoins) {
        continue;
      }

      // Re-count excluding SQL '--' comments and string literals
      const cleanSql = buildCleanSqlText(lines, stmt);
      if (!RE_EXEC_SQL.test(cleanSql)) {
        continue;
      }
      const joinMatches = cleanSql.match(RE_JOIN);
      const joinCount = joinMatches ? joinMatches.length : 0;

      if (joinCount > maxJoins) {
        // Highlight the EXEC SQL keyword on the first line of the statement
        const col = Math.max(0, stmt.startLineText.toUpperCase().indexOf('EXEC'));
        const endCol = stmt.startLineText.length;

        results.push({
          line: stmt.startLine,
          column: col,
          endColumn: endCol,
          message:
            `REGLA SQL-003: La sentencia SQL contiene ${joinCount} JOIN(s), superando el límite permitido de ${maxJoins}. ` +
            `Considere dividir la consulta en vistas, subconsultas o múltiples sentencias más simples.`,
          rule: 'SQL-003',
          severity
        });
      }
    }

    return results;
  }
};
