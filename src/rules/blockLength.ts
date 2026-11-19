import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, isCopybook, maskStrings } from '../helpers';

type SectionType = 'IF' | 'ELSEIF' | 'ELSE' | 'DOW' | 'DOU' | 'FOR' | 'SELECT' | 'WHEN' | 'OTHER';

interface BlockSection {
  type: SectionType;
  startLine: number;
  startLineText: string;
}

// Pre-compiled regexes for maximum execution performance
const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;
const RE_IF_WORD = /\bIF\b/i;
const RE_ELSEIF_WORD = /\b(ELSEIF|ELSE\s*IF)\b/i;
const RE_IF_STMT = /\bIF\s+.+;/i;
const RE_ELSE_STMT = /\bELSE\s*;/i;
const RE_DOW_STMT = /\bDOW\s+/i;
const RE_DOU_STMT = /\bDOU\s+/i;
const RE_FOR_STMT = /\bFOR\s+/i;
const RE_SELECT_STMT = /\bSELECT\s*;/i;
const RE_WHEN_STMT = /\bWHEN\s+/i;
const RE_OTHER_STMT = /\bOTHER\s*;/i;

const RE_ENDIF_STMT = /\b(ENDIF|END-IF)\s*;/i;
const RE_ENDDO_STMT = /\b(ENDDO|END-DO)\s*;/i;
const RE_ENDFOR_STMT = /\b(ENDFOR|END-FOR)\s*;/i;
const RE_ENDSL_STMT = /\b(ENDSL|END-SL)\s*;/i;
const RE_SECTION_WORD = /\b(IF|ELSEIF|ELSE|DOW|DOU|FOR|WHEN|OTHER)\b/i;

export const blockLengthRule: Rule = {
  name: 'BLK-001',
  configKey: 'rules.blockLength',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = '', cachedStatements?: Statement[]): LintResult[] {
    const results: LintResult[] = [];

    if (isCopybook(filename)) {
      return [];
    }

    const severity = getSeverity(config.get<string>('severity.blockLength', 'warning'));
    const maxBlockLines = config.get<number>('maxBlockLines', 15);
    const statements = cachedStatements || parseStatements(lines);

    // Pre-compute prefix sums of code lines so each block length query is O(1)
    const codeLinePrefix = new Int32Array(lines.length + 1);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const isCode = !line.isComment && line.text.trim() !== '';
      codeLinePrefix[i + 1] = codeLinePrefix[i] + (isCode ? 1 : 0);
    }

    const stack: BlockSection[] = [];

    for (const stmt of statements) {
      const text = maskStrings(stmt.text);

      // Fast skip for SQL statements
      if (RE_EXEC_SQL.test(text)) {
        continue;
      }

      // Opening & Branching structures 

      // IF
      if (RE_IF_WORD.test(text)
        && !RE_ELSEIF_WORD.test(text)
        && RE_IF_STMT.test(text)) {

        stack.push({ type: 'IF', startLine: stmt.startLine, startLineText: stmt.startLineText });
        continue;
      }

      // ELSEIF - closes previous IF/ELSEIF section, opens new section
      if (RE_ELSEIF_WORD.test(text)) {
        if (stack.length > 0) {
          const top = stack[stack.length - 1];
          if (top.type === 'IF' || top.type === 'ELSEIF') {
            checkBlockLength(top, stmt.startLine, codeLinePrefix, lines.length, maxBlockLines, severity, results);
            stack[stack.length - 1] = { type: 'ELSEIF', startLine: stmt.startLine, startLineText: stmt.startLineText };
          }
        }
        continue;
      }

      // ELSE - closes previous IF/ELSEIF section, opens ELSE section
      if (RE_ELSE_STMT.test(text)) {
        if (stack.length > 0) {
          const top = stack[stack.length - 1];
          if (top.type === 'IF' || top.type === 'ELSEIF') {
            checkBlockLength(top, stmt.startLine, codeLinePrefix, lines.length, maxBlockLines, severity, results);
            stack[stack.length - 1] = { type: 'ELSE', startLine: stmt.startLine, startLineText: stmt.startLineText };
          }
        }
        continue;
      }

      // DOW
      if (RE_DOW_STMT.test(text)) {
        stack.push({ type: 'DOW', startLine: stmt.startLine, startLineText: stmt.startLineText });
        continue;
      }

      // DOU
      if (RE_DOU_STMT.test(text)) {
        stack.push({ type: 'DOU', startLine: stmt.startLine, startLineText: stmt.startLineText });
        continue;
      }

      // FOR
      if (RE_FOR_STMT.test(text)) {
        stack.push({ type: 'FOR', startLine: stmt.startLine, startLineText: stmt.startLineText });
        continue;
      }

      // SELECT (container for WHEN/OTHER branches)
      if (RE_SELECT_STMT.test(text)) {
        stack.push({ type: 'SELECT', startLine: stmt.startLine, startLineText: stmt.startLineText });
        continue;
      }

      // WHEN (inside SELECT) - closes previous WHEN/OTHER section, opens new WHEN section
      if (RE_WHEN_STMT.test(text)) {
        if (stack.length > 0 && (stack[stack.length - 1].type === 'WHEN' || stack[stack.length - 1].type === 'OTHER')) {
          const top = stack.pop()!;
          checkBlockLength(top, stmt.startLine, codeLinePrefix, lines.length, maxBlockLines, severity, results);
        }
        stack.push({ type: 'WHEN', startLine: stmt.startLine, startLineText: stmt.startLineText });
        continue;
      }

      // OTHER (inside SELECT) - closes previous WHEN section, opens OTHER section
      if (RE_OTHER_STMT.test(text)) {
        if (stack.length > 0 && stack[stack.length - 1].type === 'WHEN') {
          const top = stack.pop()!;
          checkBlockLength(top, stmt.startLine, codeLinePrefix, lines.length, maxBlockLines, severity, results);
        }
        stack.push({ type: 'OTHER', startLine: stmt.startLine, startLineText: stmt.startLineText });
        continue;
      }

      // --- Closing structures ---

      // ENDIF or END-IF
      if (RE_ENDIF_STMT.test(text)) {
        if (stack.length > 0) {
          const top = stack[stack.length - 1];
          if (top.type === 'IF' || top.type === 'ELSEIF' || top.type === 'ELSE') {
            checkBlockLength(top, stmt.startLine, codeLinePrefix, lines.length, maxBlockLines, severity, results);
            stack.pop();
          }
        }
        continue;
      }

      // ENDDO or END-DO (closes DOW and DOU)
      if (RE_ENDDO_STMT.test(text)) {
        if (stack.length > 0) {
          const top = stack[stack.length - 1];
          if (top.type === 'DOW' || top.type === 'DOU') {
            checkBlockLength(top, stmt.startLine, codeLinePrefix, lines.length, maxBlockLines, severity, results);
            stack.pop();
          }
        }
        continue;
      }

      // ENDFOR or END-FOR
      if (RE_ENDFOR_STMT.test(text)) {
        if (stack.length > 0) {
          const top = stack[stack.length - 1];
          if (top.type === 'FOR') {
            checkBlockLength(top, stmt.startLine, codeLinePrefix, lines.length, maxBlockLines, severity, results);
            stack.pop();
          }
        }
        continue;
      }

      // ENDSL / END-SL (closes active WHEN/OTHER section and pops SELECT container)
      if (RE_ENDSL_STMT.test(text)) {
        if (stack.length > 0 && (stack[stack.length - 1].type === 'WHEN' || stack[stack.length - 1].type === 'OTHER')) {
          const top = stack.pop()!;
          checkBlockLength(top, stmt.startLine, codeLinePrefix, lines.length, maxBlockLines, severity, results);
        }
        if (stack.length > 0 && stack[stack.length - 1].type === 'SELECT') {
          stack.pop();
        }
        continue;
      }
    }

    return results;
  }
};

/**
 * Counts non-empty, non-comment lines between section.startLine and endLine (exclusive)
 * in O(1) using the precomputed prefix-sum array, and reports a diagnostic if the count exceeds maxBlockLines.
 */
function checkBlockLength(
  section: BlockSection,
  endLine: number,
  codeLinePrefix: Int32Array,
  totalLines: number,
  maxBlockLines: number,
  severity: vscode.DiagnosticSeverity,
  results: LintResult[]
): void {
  const start = section.startLine + 1;
  const end = endLine < totalLines ? endLine : totalLines;
  const codeLineCount = end > start ? codeLinePrefix[end] - codeLinePrefix[start] : 0;

  if (codeLineCount > maxBlockLines) {
    const col = Math.max(0, section.startLineText.search(RE_SECTION_WORD));
    results.push({
      line: section.startLine,
      column: col,
      endColumn: section.startLineText.length,
      message: `REGLA BLK-001: El bloque ${section.type} contiene ${codeLineCount} líneas de código (Máximo permitido: ${maxBlockLines}). Considere extraer lógica a un procedimiento separado.`,
      rule: 'BLK-001',
      severity
    });
  }
}
