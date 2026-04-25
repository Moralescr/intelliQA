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

    // ── PASADA 1: recolectar variables declaradas como IND ──────
    const indicatorVars  = new Set<string>();

    for (const line of lines) {
      if (line.isComment) continue;
      const decl = line.text.match(indDeclPattern);
      if (decl) {
        indicatorVars.add(decl[1].toLowerCase());
      }
    }

    // Si no hay indicadores, no hay nada que reportar en la pasada 2
    if (indicatorVars.size === 0) return results;

    // ── PASADA 2: detectar asignaciones con '1' o '0' ──────────
    for (const line of lines) {
      if (line.isComment) continue;

      let match;
      assignPattern.lastIndex = 0;
      while ((match = assignPattern.exec(line.text)) !== null) {
        const varName   = match[1];
        const literal   = match[2];
        const suggested = literal === '1' ? '*ON' : '*OFF';

        if (!indicatorVars.has(varName.toLowerCase())) continue;

        const literalIndex = match.index + match[0].indexOf(`'${literal}'`);

        results.push({
          line: line.index,
          column: literalIndex,
          endColumn: literalIndex + 3,
          message: `⚠️ REGLA IND-002: La variable indicador "${varName}" no debe asignarse con '${literal}'. Use ${suggested} en su lugar. Ejemplo: ${varName} = ${suggested}`,
          rule: 'IND-002',
          severity,
          fix: {
            label: `Cambiar '${literal}' por ${suggested}`,
            replacement: suggested,
            startCol: literalIndex,
            endCol: literalIndex + 3
          }
        });
      }
    }

    return results;
  }
};
