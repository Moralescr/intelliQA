import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity, stripInlineComment } from '../helpers';

const indDeclPattern = /\bDCL-S\s+([a-zA-Z0-9_@#$]+)\s+IND\b/i;
const isSystemIndicator = (name: string) => /^\*IN/i.test(name);

const assignPattern = /(\*IN[A-Z0-9_()]+|[A-Z_@#$][A-Z0-9_@#$]*)\s*=\s*'([01])'\s*(?=[;\s]|$)/gi;
const RE_CONDITIONAL_STMT = /^\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?(?:IF|ELSEIF|ELSE\s+IF|WHEN|DOW|DOU)\b/i;

export const indicatorLiteralRule: Rule = {
  name: 'IND-002',
  configKey: 'rules.indicatorLiteral',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    const severity = getSeverity(config.get<string>('severity.indicatorLiteral', 'warning'));

    const reportLiteral = (
      lineIndex: number,
      varName: string,
      literal: string,
      literalIndex: number,
      isInitialization: boolean
    ) => {
      const suggested = literal === '1' ? '*ON' : '*OFF';
      const action = isInitialization ? 'inicializarse' : 'asignarse';
      const example = isInitialization ? `INZ(${suggested})` : `${varName} = ${suggested}`;

      results.push({
        line: lineIndex,
        column: literalIndex,
        endColumn: literalIndex + 3,
        message: `REGLA IND-002: La variable indicador "${varName}" no debe ${action} con '${literal}'. Use ${suggested} en su lugar. Ejemplo: ${example}`,
        rule: 'IND-002',
        severity
      });
    };

    // Get variables declared as IND
    const indicatorVars = new Set<string>();

    for (const line of lines) {
      if (line.isComment) continue;
      const codeText = stripInlineComment(line.text);
      const decl = codeText.match(indDeclPattern);
      if (decl) {
        const varName = decl[1];
        indicatorVars.add(varName.toLowerCase());

        // Check if initialized with '1' or '0' in the same DCL-S
        const inzMatch = codeText.match(/INZ\s*\(\s*'([01])'\s*\)/i);
        if (inzMatch && inzMatch.index !== undefined) {
          const literal = inzMatch[1];
          const literalIndex = inzMatch.index + inzMatch[0].indexOf(`'${literal}'`);
          reportLiteral(line.index, varName, literal, literalIndex, true);
        }
      }
    }

    // Get assignments with '1' or '0'
    for (const line of lines) {
      if (line.isComment) continue;
      const codeText = stripInlineComment(line.text);
      if (RE_CONDITIONAL_STMT.test(codeText)) continue;

      let match;
      assignPattern.lastIndex = 0;
      while ((match = assignPattern.exec(codeText)) !== null) {
        const varName = match[1];
        const literal = match[2];

        const isSysInd = isSystemIndicator(varName);
        if (!isSysInd && !indicatorVars.has(varName.toLowerCase())) continue;

        const literalIndex = match.index + match[0].indexOf(`'${literal}'`, match[1].length);
        reportLiteral(line.index, varName, literal, literalIndex, false);
      }
    }

    return results;
  }
};


