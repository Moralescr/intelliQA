import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity, stripInlineComment } from '../helpers';

const RE_DCL_CONST = /\bDCL-C\s+([a-zA-Z_@#$][a-zA-Z0-9_@#$]*)\b/i;

export const namingConventionsRule: Rule = {
  name: 'NOM-001',
  configKey: 'rules.namingConvention',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    const codeText = stripInlineComment(line.text);
    const constMatch = codeText.match(RE_DCL_CONST);
    if (constMatch && constMatch[1] !== constMatch[1].toUpperCase()) {
      const col = (constMatch.index ?? 0) + constMatch[0].lastIndexOf(constMatch[1]);
      results.push({
        line: line.index,
        column: col,
        endColumn: col + constMatch[1].length,
        message: `REGLA NOM-001: La constante "${constMatch[1]}" debe estar en MAYÚSCULAS (ej: ${constMatch[1].toUpperCase()}).`,
        rule: 'NOM-001',
        severity: getSeverity(config.get<string>('severity.namingConvention', 'information'))
      });
    }

    return results;
  }
};
