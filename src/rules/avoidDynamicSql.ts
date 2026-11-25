import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, isCopybook, stripInlineComment, maskStrings } from '../helpers';

// Pre-compiled regex patterns for detecting dynamic SQL execution in embedded SQL
const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;
const RE_PREPARE_FROM = /\bPREPARE\s+[A-Z0-9_@#$]+\s+FROM\b/i;
const RE_EXECUTE_IMMEDIATE = /\bEXECUTE\s+IMMEDIATE\b/i;
const RE_PREPARE_WORD = /\bPREPARE\b/i;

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
    const statements = cachedStatements || parseStatements(lines);

    for (const stmt of statements) {
      // Only inspect EXEC SQL blocks
      if (!RE_EXEC_SQL.test(stmt.text)) {
        continue;
      }

      // Fast-path skip unless raw statement mentions PREPARE ... FROM or EXECUTE IMMEDIATE
      if (!RE_PREPARE_FROM.test(stmt.text) && !RE_EXECUTE_IMMEDIATE.test(stmt.text)) {
        continue;
      }

      // Re-verify excluding SQL '--' comments and string literals
      const cleanSql = buildCleanSqlText(lines, stmt);
      if (!RE_EXEC_SQL.test(cleanSql)) {
        continue;
      }

      const isPrepare = RE_PREPARE_FROM.test(cleanSql);
      const isExecImmediate = RE_EXECUTE_IMMEDIATE.test(cleanSql);

      if (isPrepare || isExecImmediate) {
        // Find the line and column where the dynamic SQL keyword is located
        let targetLine = stmt.startLine;
        let col = 0;
        let endCol = lines[targetLine]?.text.length || 0;

        for (let l = stmt.startLine; l <= stmt.endLine; l++) {
          const lineObj = lines[l];
          if (!lineObj || lineObj.isComment) continue;

          const cleanLine = maskStrings(stripSqlLineComment(stripInlineComment(lineObj.text)));
          const match = isPrepare
            ? cleanLine.match(RE_PREPARE_WORD)
            : cleanLine.match(RE_EXECUTE_IMMEDIATE);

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
