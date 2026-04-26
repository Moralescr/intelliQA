import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

const indDeclPattern = /^\s*DCL-S\s+(\w+)\s+IND\b/i;
const assignPattern = /(\w+)\s*=\s*'([01])'\s*[;)]/g;

export const indicatorLiteralRule: Rule = {
  name: 'IND-002',
  configKey: 'rules.indicatorLiteral',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    const severity = getSeverity(config.get<string>('severity.indicatorLiteral', 'warning'));

    // Helper to not repeat code of generating reports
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
        message: `⚠️ REGLA IND-002: La variable indicador "${varName}" no debe ${action} con '${literal}'. Use ${suggested} en su lugar. Ejemplo: ${example}`,
        rule: 'IND-002',
        severity,
        fix: {
          label: `Cambiar '${literal}' por ${suggested}`,
          replacement: suggested,
          startCol: literalIndex,
          endCol: literalIndex + 3
        }
      });
    };

    // Get variables declared as IND
    const indicatorVars = new Set<string>();

    for (const line of lines) {
      if (line.isComment) continue;
      const decl = line.text.match(indDeclPattern);
      if (decl) {
        const varName = decl[1];
        indicatorVars.add(varName.toLowerCase());

        // Check if initialized with '1' or '0' in the same DCL-S
        const inzMatch = line.text.match(/INZ\s*\(\s*'([01])'\s*\)/i);
        if (inzMatch && inzMatch.index !== undefined) {
          const literal = inzMatch[1];
          const literalIndex = inzMatch.index + inzMatch[0].indexOf(`'${literal}'`);
          reportLiteral(line.index, varName, literal, literalIndex, true);
        }
      }
    }

    // if no indicators found, return results
    if (indicatorVars.size === 0) return results;

    // Get assignments with '1' or '0'
    for (const line of lines) {
      if (line.isComment) continue;

      let match;
      assignPattern.lastIndex = 0;
      while ((match = assignPattern.exec(line.text)) !== null) {
        const varName = match[1];
        const literal = match[2];

        if (!indicatorVars.has(varName.toLowerCase())) continue;

        const literalIndex = match.index + match[0].indexOf(`'${literal}'`);
        reportLiteral(line.index, varName, literal, literalIndex, false);
      }
    }

    return results;
  }
};
