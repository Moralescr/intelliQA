import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, isCopybook, maskStrings } from '../helpers';

type BlockType = 'IF' | 'DOW' | 'DOU' | 'FOR';

interface NestingBlock {
  type: BlockType;
  line: number;
}

// Pre-compiled regexes for maximum execution speed
const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;
const RE_IF_WORD = /\bIF\b/i;
const RE_ELSEIF_WORD = /\bELSE\s*IF\b/i;
const RE_IF_STMT = /\bIF\s+.+;/i;
const RE_DOW_STMT = /\bDOW\s+/i;
const RE_DOU_STMT = /\bDOU\s+/i;
const RE_FOR_STMT = /\bFOR\s+/i;

const RE_ENDIF_STMT = /\b(ENDIF|END-IF)\s*;/i;
const RE_ENDDO_STMT = /\b(ENDDO|END-DO)\s*;/i;
const RE_ENDFOR_STMT = /\b(ENDFOR|END-FOR)\s*;/i;
const RE_BLOCK_WORD = /\b(IF|DOW|DOU|FOR)\b/i;
const RE_SCOPE_BOUNDARY = /\b(BEGSR|ENDSR|DCL-PROC|END-PROC|END-DCL)\b/i;

const LOOP_TYPES: Set<BlockType> = new Set(['DOW', 'DOU', 'FOR']);

export const nestingDepthRule: Rule = {
  name: 'NES-001',
  configKey: 'rules.nestingDepth',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = '', cachedStatements?: Statement[]): LintResult[] {
    const results: LintResult[] = [];

    if (isCopybook(filename)) {
      return [];
    }

    const severity = getSeverity(config.get<string>('severity.nestingDepth', 'warning'));
    const maxNestingDepth = config.get<number>('maxNestingDepth', 4);
    const maxLoopNesting = config.get<number>('maxLoopNesting', 3);
    const statements = cachedStatements || parseStatements(lines);

    const stack: NestingBlock[] = [];
    const reportedLines = new Set<number>();

    for (const stmt of statements) {
      const text = maskStrings(stmt.text);

      // Skip SQL statements entirely
      if (RE_EXEC_SQL.test(text)) {
        continue;
      }

      // Scope boundaries: Subroutine and Procedure boundaries isolate local nesting
      if (RE_SCOPE_BOUNDARY.test(text)) {
        stack.length = 0;
        continue;
      }

      // Detect opening structures 

      // IF
      if (RE_IF_WORD.test(text)
        && !RE_ELSEIF_WORD.test(text)
        && RE_IF_STMT.test(text)) {

        stack.push({ type: 'IF', line: stmt.startLine });
        checkAndReport(stack, maxNestingDepth, maxLoopNesting, stmt, severity, results, reportedLines);
        continue;
      }

      // DOW
      if (RE_DOW_STMT.test(text)) {
        stack.push({ type: 'DOW', line: stmt.startLine });
        checkAndReport(stack, maxNestingDepth, maxLoopNesting, stmt, severity, results, reportedLines);
        continue;
      }

      // DOU
      if (RE_DOU_STMT.test(text)) {
        stack.push({ type: 'DOU', line: stmt.startLine });
        checkAndReport(stack, maxNestingDepth, maxLoopNesting, stmt, severity, results, reportedLines);
        continue;
      }

      // FOR
      if (RE_FOR_STMT.test(text)) {
        stack.push({ type: 'FOR', line: stmt.startLine });
        checkAndReport(stack, maxNestingDepth, maxLoopNesting, stmt, severity, results, reportedLines);
        continue;
      }

      // Detect closing structures

      // ENDIF or END-IF
      if (RE_ENDIF_STMT.test(text)) {
        popFromStack(stack, 'IF');
        continue;
      }

      // ENDDO or END-DO
      if (RE_ENDDO_STMT.test(text)) {
        popFromStack(stack, 'DOW', 'DOU');
        continue;
      }

      // ENDFOR or END-FOR
      if (RE_ENDFOR_STMT.test(text)) {
        popFromStack(stack, 'FOR');
        continue;
      }
    }

    return results;
  }
};

/**
 * Checks the current stack depth after pushing a new block, and reports
 * diagnostics if either the total nesting depth or loop nesting depth
 * exceeds the configured maximums.
 */
function checkAndReport(
  stack: NestingBlock[],
  maxNestingDepth: number,
  maxLoopNesting: number,
  stmt: Statement,
  severity: vscode.DiagnosticSeverity,
  results: LintResult[],
  reportedLines: Set<number>
): void {
  const currentBlock = stack[stack.length - 1];
  const line = stmt.startLine;

  if (reportedLines.has(line)) {
    return;
  }

  // Total combined nesting depth
  const totalDepth = stack.length;
  if (totalDepth > maxNestingDepth) {
    const col = Math.max(0, stmt.startLineText.search(RE_BLOCK_WORD));
    results.push({
      line,
      column: col,
      endColumn: stmt.startLineText.length,
      message: `REGLA NES-001: Exceso de anidamiento de estructuras de control. Nivel actual: ${totalDepth} (Máximo permitido: ${maxNestingDepth}). Considere refactorizar usando Subrutinas, procedimientos auxiliares o simplificación de condiciones.`,
      rule: 'NES-001',
      severity
    });
    reportedLines.add(line);
    return;
  }

  // Loop-specific nesting depth (iterative count, zero memory allocations)
  if (LOOP_TYPES.has(currentBlock.type)) {
    let loopDepth = 0;
    for (let i = 0; i < stack.length; i++) {
      if (LOOP_TYPES.has(stack[i].type)) {
        loopDepth++;
      }
    }

    if (loopDepth > maxLoopNesting) {
      const col = Math.max(0, stmt.startLineText.search(RE_BLOCK_WORD));
      results.push({
        line,
        column: col,
        endColumn: stmt.startLineText.length,
        message: `REGLA NES-001: Exceso de bucles anidados entre sí. Nivel actual: ${loopDepth} bucles (Máximo permitido: ${maxLoopNesting}). El anidamiento excesivo de bucles genera complejidad O(N^${loopDepth}) y afecta significativamente el rendimiento.`,
        rule: 'NES-001',
        severity
      });
      reportedLines.add(line);
    }
  }
}

/**
 * Pops the most recent matching block type from the stack.
 */
function popFromStack(stack: NestingBlock[], ...types: BlockType[]): void {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (types.includes(stack[i].type)) {
      stack.splice(i, 1);
      return;
    }
  }
}
