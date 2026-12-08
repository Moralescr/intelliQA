import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, stripInlineComment, maskStrings } from '../helpers';

const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;
const RE_EXECUTE_IMMEDIATE = /\bEXEC\s+SQL\s+EXECUTE\s+IMMEDIATE\b/i;
const RE_EXECUTE_IMMEDIATE_INLINE = /\bEXECUTE\s+IMMEDIATE\b/i;
const RE_STRING_LITERAL = /'(?:[^']|'')*'/g;
const RE_LINE_PREFIX = /^\s*(?:CL\d{2,4}|\d{1,6})(?=\s)/i;

// Real SQL clause/statement structures to avoid false positives in UI/log text (e.g. 'Error en UPDATE cliente')
const RE_SQL_SELECT_FROM = /\bSELECT\b[\s\S]+\bFROM\b/i;
const RE_SQL_INSERT_INTO = /\bINSERT\s+INTO\b/i;
const RE_SQL_UPDATE_SET = /\bUPDATE\s+[A-Za-z0-9_@#$./*]+\s+SET\b/i;
const RE_SQL_DELETE_FROM = /\bDELETE\s+FROM\b/i;
const RE_SQL_WHERE_COND = /\bWHERE\s+[A-Za-z0-9_@#$().]+\s*(?:=|<|>|<=|>=|<>|!=|\bLIKE\b|\bIN\b|\bBETWEEN\b|\bIS\s+(?:NOT\s+)?NULL\b)/i;
const RE_SQL_LEADING_COND = /^\s*(?:WHERE|AND|OR)\s+[A-Za-z0-9_@#$().]+\s*(?:=|<|>|<=|>=|<>|!=|\bLIKE\b|\bIN\b|\bBETWEEN\b|\bIS\s+(?:NOT\s+)?NULL\b)/i;
const RE_SQL_HINT_LITERAL = /'(?:[^']|'')*\b(?:SELECT|UPDATE|INSERT|DELETE|WHERE|FROM)\b(?:[^']|'')*'/i;

/**
 * Strips SQL end-of-line comments (-- ...) while respecting RPG single-quoted string literals.
 */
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

/**
 * Splits an RPG expression by ':' outside single-quoted string literals
 * so arithmetic '+' in an unrelated call argument doesn't mix with a SQL literal argument.
 */
function splitOutsideStringsByColon(text: string): string[] {
  const parts: string[] = [];
  let inString = false;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'") {
      if (inString && text[i + 1] === "'") {
        i++;
        continue;
      }
      inString = !inString;
    } else if (!inString && ch === ':') {
      parts.push(text.substring(start, i));
      start = i + 1;
    }
  }
  parts.push(text.substring(start));
  return parts;
}

function isSqlText(sqlText: string): boolean {
  return (
    RE_SQL_SELECT_FROM.test(sqlText) ||
    RE_SQL_INSERT_INTO.test(sqlText) ||
    RE_SQL_UPDATE_SET.test(sqlText) ||
    RE_SQL_DELETE_FROM.test(sqlText) ||
    RE_SQL_WHERE_COND.test(sqlText) ||
    RE_SQL_LEADING_COND.test(sqlText)
  );
}

/**
 * Checks whether string literals inside a segment form a real SQL statement or clause
 * (individually or when concatenated across the segment).
 */
function hasSqlClauseStructure(segment: string): boolean {
  const literals: string[] = [];
  RE_STRING_LITERAL.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = RE_STRING_LITERAL.exec(segment)) !== null) {
    const inner = m[0].slice(1, -1).replace(/''/g, "'");
    if (isSqlText(inner)) {
      return true;
    }
    literals.push(inner);
  }
  if (literals.length > 1) {
    return isSqlText(literals.join(' '));
  }
  return false;
}

function findAssignmentRhs(text: string): string | null {
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'") {
      if (inString && text[i + 1] === "'") {
        i++;
        continue;
      }
      inString = !inString;
    } else if (!inString) {
      if (ch === '+' && text[i + 1] === '=') {
        return text.substring(i + 2);
      }
      if (ch === '=' && text[i - 1] !== '<' && text[i - 1] !== '>') {
        return text.substring(i + 1);
      }
    }
  }
  return null;
}

function hasDynamicSqlConcat(expr: string): boolean {
  const tokenized = expr.replace(RE_STRING_LITERAL, ' __STR__ ');
  if (!tokenized.includes('+')) {
    return false;
  }

  const parts = tokenized.split('+');
  for (let i = 0; i < parts.length - 1; i++) {
    const leftIsLiteral = /__STR__\s*\)*\s*$/.test(parts[i]);
    const rightIsLiteral = /^\s*\(*\s*__STR__/.test(parts[i + 1]);
    if (!leftIsLiteral || !rightIsLiteral) {
      return true;
    }
  }
  return false;
}

function findPatternLocation(
  lines: LineMetadata[],
  stmt: Statement,
  pattern: RegExp,
  maskLiteralsAndSqlComments: boolean = false
): { line: number; column: number; endColumn: number } {
  for (let l = stmt.startLine; l <= stmt.endLine && l < lines.length; l++) {
    const lineObj = lines[l];
    if (!lineObj || lineObj.isComment) continue;
    let codeText = stripInlineComment(lineObj.text);
    if (maskLiteralsAndSqlComments) {
      codeText = maskStrings(stripSqlLineComment(codeText));
    }
    const match = codeText.match(pattern);
    if (match && match.index !== undefined) {
      return {
        line: l,
        column: match.index,
        endColumn: match.index + match[0].length
      };
    }
  }
  return {
    line: stmt.startLine,
    column: 0,
    endColumn: stmt.startLineText.length
  };
}

export const sqlInjectionRule: Rule = {
  name: 'SQL-001',
  configKey: 'rules.sqlInjection',
  checkDocument(
    lines: LineMetadata[],
    config: vscode.WorkspaceConfiguration,
    _filename: string = '',
    cachedStatements?: Statement[]
  ): LintResult[] {
    const results: LintResult[] = [];
    const statements = cachedStatements || parseStatements(lines);
    let severity: vscode.DiagnosticSeverity | undefined;

    const getRuleSeverity = (): vscode.DiagnosticSeverity => {
      if (severity === undefined) {
        severity = getSeverity(config.get<string>('severity.sqlInjection', 'warning'));
      }
      return severity;
    };

    for (const stmt of statements) {
      if (RE_EXECUTE_IMMEDIATE.test(stmt.text)) {
        const sqlParts: string[] = [];
        for (let l = stmt.startLine; l <= stmt.endLine && l < lines.length; l++) {
          const lineObj = lines[l];
          if (!lineObj || lineObj.isComment) continue;
          sqlParts.push(maskStrings(stripSqlLineComment(stripInlineComment(lineObj.text))));
        }
        const cleanSql = sqlParts.join(' ');
        if (RE_EXECUTE_IMMEDIATE.test(cleanSql)) {
          const loc = findPatternLocation(lines, stmt, RE_EXECUTE_IMMEDIATE_INLINE, true);
          results.push({
            line: loc.line,
            column: loc.column,
            endColumn: loc.endColumn,
            message: `REGLA SQL-001: Posible inyección SQL. El uso de EXECUTE IMMEDIATE impide el uso seguro de parámetros y dificulta la optimización. Utilice SQL estático embebido con variables host (:variable).`,
            rule: 'SQL-001',
            severity: getRuleSeverity()
          });
        }
        continue;
      }

      if (RE_EXEC_SQL.test(stmt.text)) {
        continue;
      }

      // Fast pre-filter: dynamic SQL string concatenation requires both a quote and '+'
      if (!stmt.rawText.includes("'") || !stmt.rawText.includes('+')) {
        continue;
      }

      const cleanParts: string[] = [];
      for (let l = stmt.startLine; l <= stmt.endLine && l < lines.length; l++) {
        const lineObj = lines[l];
        if (!lineObj || lineObj.isComment) continue;
        cleanParts.push(stripInlineComment(lineObj.text).replace(RE_LINE_PREFIX, ''));
      }
      const cleanStmt = cleanParts.join(' ');

      const expr = findAssignmentRhs(cleanStmt) ?? cleanStmt;
      const argSegments = splitOutsideStringsByColon(expr);
      const hasDynamicSql = argSegments.some(seg => hasSqlClauseStructure(seg) && hasDynamicSqlConcat(seg));

      if (hasDynamicSql) {
        const loc = findPatternLocation(lines, stmt, RE_SQL_HINT_LITERAL);
        results.push({
          line: loc.line,
          column: loc.column,
          endColumn: loc.endColumn,
          message: `REGLA SQL-001: Posible inyección SQL. Se detectó concatenación en una cadena SQL. Evite concatenar valores directamente, use marcadores de parámetros (?).`,
          rule: 'SQL-001',
          severity: getRuleSeverity()
        });
      }
    }

    return results;
  }
};
