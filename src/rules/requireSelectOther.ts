import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, isCopybook, maskStrings } from '../helpers';

interface SelectBlock {
  selectLine: number;
  hasOther: boolean;
  otherLine: number;
  hasOtherLogic: boolean;
}

const STMT_PREFIX = '^\\s*(?:(?:CL\\d{2,4}|\\d{1,6})\\s+)?';
const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;
const RE_SCOPE_BOUNDARY = new RegExp(`${STMT_PREFIX}(?:BEGSR|ENDSR|DCL-PROC|END-PROC|END-DCL)\\b`, 'i');
const RE_SELECT_STMT = new RegExp(`${STMT_PREFIX}SELECT(?:\\s+[^;]+)?\\s*;`, 'i');
const RE_WHEN_STMT = new RegExp(`${STMT_PREFIX}WHEN(?:-(?:IS|IN))?(?:\\s+|\\s*\\()`, 'i');
const RE_OTHER_STMT = new RegExp(`${STMT_PREFIX}OTHER\\s*;`, 'i');
const RE_ENDSL_STMT = new RegExp(`${STMT_PREFIX}(?:ENDSL|END-SL)\\s*;`, 'i');

export const requireSelectOtherRule: Rule = {
  name: 'SEL-001',
  configKey: 'rules.requireSelectOther',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = '', cachedStatements?: Statement[]): LintResult[] {
    const results: LintResult[] = [];

    if (isCopybook(filename)) {
      return [];
    }

    const severity = getSeverity(config.get<string>('severity.requireSelectOther', 'warning'));
    const statements = cachedStatements || parseStatements(lines);

    const stack: SelectBlock[] = [];

    for (const stmt of statements) {
      const text = maskStrings(stmt.text);

      // Fast skip for SQL statements
      if (RE_EXEC_SQL.test(text)) {
        continue;
      }

      // Isolate scopes across subroutine and procedure boundaries
      if (RE_SCOPE_BOUNDARY.test(text)) {
        stack.length = 0;
        continue;
      }

      // Detect SELECT; or SELECT expr; (excluding SQL SELECT statements)
      if (RE_SELECT_STMT.test(text)) {
        // If there's an active parent block that has OTHER, mark that parent OTHER as having logic
        if (stack.length > 0) {
          const top = stack[stack.length - 1];
          if (top.hasOther) {
            top.hasOtherLogic = true;
          }
        }

        stack.push({
          selectLine: stmt.startLine,
          hasOther: false,
          otherLine: -1,
          hasOtherLogic: false
        });
        continue;
      }

      // Detect OTHER;
      if (RE_OTHER_STMT.test(text)) {
        if (stack.length > 0) {
          const top = stack[stack.length - 1];
          top.hasOther = true;
          top.otherLine = stmt.startLine;
        }
        continue;
      }

      // Detect ENDSL; or END-SL;
      if (RE_ENDSL_STMT.test(text)) {
        if (stack.length > 0) {
          const top = stack.pop()!;
          if (!top.hasOther) {
            const col = Math.max(0, stmt.startLineText.search(/\b(ENDSL|END-SL)\b/i));
            results.push({
              line: stmt.startLine,
              column: col,
              endColumn: stmt.startLineText.length,
              message: 'REGLA SEL-001: La estructura SELECT debe incluir una cláusula OTHER con lógica.',
              rule: 'SEL-001',
              severity
            });
          } else if (!top.hasOtherLogic) {
            const col = Math.max(0, stmt.startLineText.search(/\b(ENDSL|END-SL)\b/i));
            results.push({
              line: top.otherLine >= 0 ? top.otherLine : stmt.startLine,
              column: col,
              endColumn: stmt.startLineText.length,
              message: 'REGLA SEL-001: La cláusula OTHER en la estructura SELECT debe contener lógica, instrucciones de control o al menos un SND-MSG',
              rule: 'SEL-001',
              severity
            });
          }
        }
        continue;
      }

      // Any other non-WHEN statement inside a SELECT block
      if (stack.length > 0) {
        const top = stack[stack.length - 1];
        if (top.hasOther && !RE_WHEN_STMT.test(text)) {
          top.hasOtherLogic = true;
        }
      }
    }

    return results;
  }
};
