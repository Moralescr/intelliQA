import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, isCopybook, stripInlineComment, maskStrings } from '../helpers';

// Pre-compiled regex patterns
const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;
const RE_SET_OPTION = /\bEXEC\s+SQL\s+SET\s+OPTION\b/i;
const RE_SET_OPTION_DATFMT_ISO = /\bEXEC\s+SQL\s+SET\s+OPTION\b[^;]*?\bDATFMT\s*=\s*'?\*ISO'?(?:\s|;|,|$)/i;

// Date/Time special registers and functions in DB2 SQL
const RE_SQL_DATE_REGISTERS = /\bCURRENT[_\s]+(?:DATE|TIMESTAMP|TIME)\b/i;
const RE_SQL_DATE_FUNCTIONS = /\b(?:DATE|TIME|TIMESTAMP|DAYS|DAY|MONTH|YEAR|HOUR|MINUTE|SECOND|DAYOFWEEK|DAYOFYEAR|ADD_DAYS|ADD_MONTHS|ADD_YEARS|LAST_DAY)\s*\(/i;
const RE_SQL_DATE_LITERAL = /'\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?)?'/;

// RPG Date/Timestamp variable declarations (Full Free & Fixed format)
const RE_DCL_DATE_VAR = /^\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?dcl-s\s+([a-zA-Z0-9_#$@]+)\s+(?:date|timestamp|time)\b/i;
const RE_FIXED_DATE_VAR = /^.{5}[D]\s+([a-zA-Z0-9_#$@]+)\s+S\s+\d*\s*([DZ])/i;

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

function buildCleanSqlTexts(lines: LineMetadata[], stmt: Statement): { noComments: string; masked: string } {
  const noCommentParts: string[] = [];
  const maskedParts: string[] = [];
  for (let l = stmt.startLine; l <= stmt.endLine && l < lines.length; l++) {
    const lineObj = lines[l];
    if (!lineObj || lineObj.isComment) continue;
    const clean = stripSqlLineComment(stripInlineComment(lineObj.text));
    noCommentParts.push(clean);
    maskedParts.push(maskStrings(clean));
  }
  return {
    noComments: noCommentParts.join(' '),
    masked: maskedParts.join(' ')
  };
}

export const sqlSetOptionDatfmtRule: Rule = {
  name: 'SQL-005',
  configKey: 'rules.sqlSetOptionDatfmt',
  fileScope: true,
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

    const severity = getSeverity(config.get<string>('severity.sqlSetOptionDatfmt', 'warning'));
    const statements = cachedStatements || parseStatements(lines);

    // 1. Check if EXEC SQL SET OPTION ... DATFMT = *ISO (or '*ISO') exists
    for (const stmt of statements) {
      if (RE_SET_OPTION.test(stmt.text) && RE_SET_OPTION_DATFMT_ISO.test(stmt.text)) {
        const { noComments } = buildCleanSqlTexts(lines, stmt);
        if (RE_SET_OPTION_DATFMT_ISO.test(noComments)) {
          return [];
        }
      }
    }

    // 2. Identify RPG variables declared as DATE or TIMESTAMP (ignoring comments and strings)
    const dateVariableNames = new Set<string>();
    for (const stmt of statements) {
      const freeMatch = maskStrings(stmt.text).match(RE_DCL_DATE_VAR);
      if (freeMatch && freeMatch[1]) {
        dateVariableNames.add(freeMatch[1].toUpperCase());
      }
    }
    for (const line of lines) {
      if (line.isComment) continue;
      const fixedMatch = stripInlineComment(line.text).match(RE_FIXED_DATE_VAR);
      if (fixedMatch && fixedMatch[1]) {
        dateVariableNames.add(fixedMatch[1].trim().toUpperCase());
      }
    }

    // 3. Pre-compile combined host variable regex once with RPG identifier boundary
    const hostVarRegex = dateVariableNames.size > 0
      ? new RegExp(
          ':\\s*(?:' +
            [...dateVariableNames]
              .map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
              .join('|') +
            ')(?![A-Za-z0-9_@#$])',
          'i'
        )
      : null;

    // 4. Inspect each EXEC SQL block for date usage
    for (const stmt of statements) {
      if (!RE_EXEC_SQL.test(stmt.text)) {
        continue;
      }

      // Fast-path precheck on raw statement text before cleaning SQL comments/strings
      const rawMayUseDate =
        RE_SQL_DATE_REGISTERS.test(stmt.text) ||
        RE_SQL_DATE_FUNCTIONS.test(stmt.text) ||
        RE_SQL_DATE_LITERAL.test(stmt.rawText) ||
        (hostVarRegex ? hostVarRegex.test(stmt.text) : false);

      if (!rawMayUseDate) {
        continue;
      }

      const { noComments, masked } = buildCleanSqlTexts(lines, stmt);
      if (!RE_EXEC_SQL.test(masked)) {
        continue;
      }

      const usesDate =
        RE_SQL_DATE_REGISTERS.test(masked) ||
        RE_SQL_DATE_FUNCTIONS.test(masked) ||
        RE_SQL_DATE_LITERAL.test(noComments) ||
        (hostVarRegex ? hostVarRegex.test(masked) : false);

      if (usesDate) {
        // Highlight the EXEC SQL keyword on the statement
        const col = Math.max(0, stmt.startLineText.toUpperCase().indexOf('EXEC'));
        const endCol = stmt.startLineText.length;

        results.push({
          line: stmt.startLine,
          column: col,
          endColumn: endCol,
          message:
            'REGLA SQL-005: El programa SQLRPGLE utiliza operaciones o variables de fecha/hora en sentencias SQL, pero no define "EXEC SQL SET OPTION DATFMT = *ISO". ' +
            'Agregue esta directiva al inicio del programa para evitar errores de conversión en tiempo de ejecución (SQLCODE -181).',
          rule: 'SQL-005',
          severity
        });

        // Report on the first SQL statement with date usage to avoid flooding
        break;
      }
    }

    return results;
  }
};
