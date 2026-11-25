import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, isCopybook, maskStrings } from '../helpers';

/**
 * State tracking interface for an active IF block.
 * Adheres to SRP by containing only state pertinent to IF...ELSEIF...ELSE resolution.
 */
interface IfControlBlock {
  startLine: number;
  startLineText: string;
  hasElseIf: boolean;
  hasElse: boolean;
}

// Pre-compiled regexes for maximum performance and zero re-allocation overhead
const STMT_PREFIX = '^\\s*(?:(?:CL\\d{2,4}|\\d{1,6})\\s+)?';
const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;
const RE_SCOPE_BOUNDARY = new RegExp(`${STMT_PREFIX}(?:BEGSR|ENDSR|DCL-PROC|END-PROC|END-DCL)\\b`, 'i');
const RE_IF_STMT = new RegExp(`${STMT_PREFIX}IF(?:\\s+|\\s*\\().+;`, 'i');
const RE_ELSEIF_STMT = new RegExp(`${STMT_PREFIX}(?:ELSEIF|ELSE\\s*IF)(?:\\s+|\\s*\\()`, 'i');
const RE_ELSE_STMT = new RegExp(`${STMT_PREFIX}ELSE\\s*;`, 'i');
const RE_ENDIF_STMT = new RegExp(`${STMT_PREFIX}(?:ENDIF|END-IF)\\s*;`, 'i');
const RE_IF_WORD_SEARCH = /\bIF\b/i;

export const requireIfElseRule: Rule = {
  name: 'IF-001',
  configKey: 'rules.requireIfElse',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = '', cachedStatements?: Statement[]): LintResult[] {
    const results: LintResult[] = [];

    if (isCopybook(filename)) {
      return [];
    }

    const severity = getSeverity(config.get<string>('severity.requireIfElse', 'warning'));
    const statements = cachedStatements || parseStatements(lines);

    const stack: IfControlBlock[] = [];

    for (const stmt of statements) {
      const text = maskStrings(stmt.text);

      // Fast-path skip for SQL statements
      if (RE_EXEC_SQL.test(text)) {
        continue;
      }

      // Isolate blocks across subroutine and procedure boundaries
      if (RE_SCOPE_BOUNDARY.test(text)) {
        stack.length = 0;
        continue;
      }

      // Detect opening IF (excluding ELSEIF and ELSE IF)
      if (RE_IF_STMT.test(text)) {
        stack.push({
          startLine: stmt.startLine,
          startLineText: stmt.startLineText,
          hasElseIf: false,
          hasElse: false
        });
        continue;
      }

      // Detect ELSEIF / ELSE IF
      if (RE_ELSEIF_STMT.test(text)) {
        if (stack.length > 0) {
          stack[stack.length - 1].hasElseIf = true;
        }
        continue;
      }

      // Detect ELSE
      if (RE_ELSE_STMT.test(text)) {
        if (stack.length > 0) {
          stack[stack.length - 1].hasElse = true;
        }
        continue;
      }

      // Detect ENDIF / END-IF
      if (RE_ENDIF_STMT.test(text)) {
        if (stack.length > 0) {
          const block = stack.pop()!;
          // Violation condition: Block contains ELSEIF but lacks a final ELSE clause
          if (block.hasElseIf && !block.hasElse) {
            const col = Math.max(0, block.startLineText.search(RE_IF_WORD_SEARCH));
            results.push({
              line: block.startLine,
              column: col,
              endColumn: block.startLineText.length,
              message: `REGLA IF-001: La estructura IF...ELSEIF debe incluir una cláusula ELSE final para manejar casos no previstos.`,
              rule: 'IF-001',
              severity
            });
          }
        }
        continue;
      }
    }

    return results;
  }
};
