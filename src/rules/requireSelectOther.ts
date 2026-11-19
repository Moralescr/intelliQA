import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, isCopybook, maskStrings } from '../helpers';

interface SelectBlock {
  selectLine: number;
  hasOther: boolean;
  otherLine: number;
  hasOtherLogic: boolean;
}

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

      // Detect SELECT; (excluding SQL SELECT statements)
      if (/\bSELECT\s*;/i.test(text) && !/\bEXEC\s+SQL\b/i.test(text)) {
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
      if (/\bOTHER\s*;/i.test(text)) {
        if (stack.length > 0) {
          const top = stack[stack.length - 1];
          top.hasOther = true;
          top.otherLine = stmt.startLine;
        }
        continue;
      }

      //  Detect ENDSL; or END-SL;
      if (/\b(ENDSL|END-SL)\s*;/i.test(text)) {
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
        if (top.hasOther && !/\bWHEN\s+/i.test(text)) {
          top.hasOtherLogic = true;
        }
      }
    }

    return results;
  }
};
