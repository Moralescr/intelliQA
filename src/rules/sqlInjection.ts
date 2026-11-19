import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, stripInlineComment } from '../helpers';

const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;
const RE_EXECUTE_IMMEDIATE = /\bEXEC\s+SQL\s+EXECUTE\s+IMMEDIATE\b/i;
const RE_EXECUTE_IMMEDIATE_INLINE = /\bEXECUTE\s+IMMEDIATE\b/i;
const RE_SQL_STRING = /'(?:[^']|'')*\b(?:SELECT|UPDATE|INSERT|DELETE|WHERE)\b(?:[^']|'')*'/i;
const RE_STRING_LITERAL = /'(?:[^']|'')*'/g;
const RE_LINE_PREFIX = /^\s*(?:CL\d{2,4}|\d{1,6})(?=\s)/i;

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
  pattern: RegExp
): { line: number; column: number; endColumn: number } {
  for (let l = stmt.startLine; l <= stmt.endLine && l < lines.length; l++) {
    const lineObj = lines[l];
    if (!lineObj || lineObj.isComment) continue;
    const codeText = stripInlineComment(lineObj.text);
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
        const loc = findPatternLocation(lines, stmt, RE_EXECUTE_IMMEDIATE_INLINE);
        results.push({
          line: loc.line,
          column: loc.column,
          endColumn: loc.endColumn,
          message: `REGLA SQL-001: Posible inyección SQL. El uso de EXECUTE IMMEDIATE impide el uso seguro de parámetros y dificulta la optimización. Utilice SQL estático embebido con variables host (:variable).`,
          rule: 'SQL-001',
          severity: getRuleSeverity()
        });
        continue;
      }

      if (RE_EXEC_SQL.test(stmt.text)) {
        continue;
      }

      const cleanParts: string[] = [];
      for (let l = stmt.startLine; l <= stmt.endLine && l < lines.length; l++) {
        const lineObj = lines[l];
        if (!lineObj || lineObj.isComment) continue;
        cleanParts.push(stripInlineComment(lineObj.text).replace(RE_LINE_PREFIX, ''));
      }
      const cleanStmt = cleanParts.join(' ');

      if (!RE_SQL_STRING.test(cleanStmt)) {
        continue;
      }

      const expr = findAssignmentRhs(cleanStmt) ?? cleanStmt;
      if (hasDynamicSqlConcat(expr)) {
        const loc = findPatternLocation(lines, stmt, RE_SQL_STRING);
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
