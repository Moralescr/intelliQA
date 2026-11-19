import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, isCopybook } from '../helpers';

// Pre-compiled regex patterns
const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;
const RE_SET_OPTION_DATFMT_ISO = /\bEXEC\s+SQL\s+SET\s+OPTION\b[\s\S]*?\bDATFMT\s*=\s*\*ISO\b/i;

// Date/Time special registers and functions in DB2 SQL
const RE_SQL_DATE_REGISTERS = /\bCURRENT[_\s]+(?:DATE|TIMESTAMP|TIME)\b/i;
const RE_SQL_DATE_FUNCTIONS = /\b(?:DATE|TIME|TIMESTAMP|DAYS|DAY|MONTH|YEAR|HOUR|MINUTE|SECOND|DAYOFWEEK|DAYOFYEAR|ADD_DAYS|ADD_MONTHS|ADD_YEARS|LAST_DAY)\s*\(/i;
const RE_SQL_DATE_LITERAL = /'\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?)?'/;

// RPG Date/Timestamp variable declarations (Full Free & Fixed format)
const RE_DCL_DATE_VAR = /\bdcl-s\s+([a-zA-Z0-9_#$@]+)\s+(?:date|timestamp|time)\b/i;
const RE_FIXED_DATE_VAR = /^.{5}[D]\s+([a-zA-Z0-9_#$@]+)\s+S\s+\d*\s*([DZ])/i;

/**
 * Returns true only for files with a .sqlrpgle extension (case-insensitive).
 */
function isSqlRpgle(filename: string): boolean {
  return filename.toLowerCase().endsWith('.sqlrpgle');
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

    // 1. Check if EXEC SQL SET OPTION ... DATFMT = *ISO exists anywhere in the statements or code
    let hasSetOptionDatfmtIso = false;
    for (const stmt of statements) {
      if (RE_SET_OPTION_DATFMT_ISO.test(stmt.text)) {
        hasSetOptionDatfmtIso = true;
        break;
      }
    }

    // Fallback: check full concatenated code text in case SET OPTION is formatted across multiple statements
    if (!hasSetOptionDatfmtIso) {
      const fullCode = lines.filter(l => !l.isComment).map(l => l.text).join(' ');
      if (RE_SET_OPTION_DATFMT_ISO.test(fullCode)) {
        hasSetOptionDatfmtIso = true;
      }
    }

    if (hasSetOptionDatfmtIso) {
      return [];
    }

    // 2. Identify RPG variables declared as DATE or TIMESTAMP
    const dateVariableNames = new Set<string>();
    for (const line of lines) {
      if (line.isComment) continue;

      const freeMatch = line.text.match(RE_DCL_DATE_VAR);
      if (freeMatch && freeMatch[1]) {
        dateVariableNames.add(freeMatch[1].toUpperCase());
      }

      const fixedMatch = line.text.match(RE_FIXED_DATE_VAR);
      if (fixedMatch && fixedMatch[1]) {
        dateVariableNames.add(fixedMatch[1].trim().toUpperCase());
      }
    }

    // 3. Pre-compile combined host variable regex once (instead of per-statement per-variable)
    const hostVarRegex = dateVariableNames.size > 0
      ? new RegExp(
          ':\\s*(?:' +
            [...dateVariableNames]
              .map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
              .join('|') +
            ')\\b',
          'i'
        )
      : null;

    // 4. Inspect each EXEC SQL block for date usage
    for (const stmt of statements) {
      if (!RE_EXEC_SQL.test(stmt.text)) {
        continue;
      }

      let usesDate = false;

      // Check special registers (CURRENT DATE, CURRENT TIMESTAMP, etc.)
      if (RE_SQL_DATE_REGISTERS.test(stmt.text)) {
        usesDate = true;
      }

      // Check DB2 date functions (DATE(), DAYS(), YEAR(), etc.)
      if (!usesDate && RE_SQL_DATE_FUNCTIONS.test(stmt.text)) {
        usesDate = true;
      }

      // Check ISO date literals ('YYYY-MM-DD')
      if (!usesDate && RE_SQL_DATE_LITERAL.test(stmt.rawText)) {
        usesDate = true;
      }

      // Check if any date host variables (:varName) are used in this SQL statement
      if (!usesDate && hostVarRegex && hostVarRegex.test(stmt.text)) {
        usesDate = true;
      }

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
