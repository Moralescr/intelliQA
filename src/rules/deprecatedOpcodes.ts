import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

const DEPRECATED_OPCODES: Record<string, string> = {
  'MOVE': 'Use el operador de asignación (=) o %SUBST',
  'MOVEL': 'Use el operador de asignación (=) o %SUBST',
  'SETON': 'Use variables INDICATOR con asignación directa',
  'SETOF': 'Use variables INDICATOR con asignación directa',
  'GOTO': 'Use estructuras de control (IF/ELSE/DOW/DOU/FOR)',
  'COMP': 'Use las estructuras IF/ELSEIF/SELECT con comparaciones directas',
  'DEBUG': 'Remueva instrucciones DEBUG antes de producción',
  'DUMP': 'Remueva instrucciones DUMP antes de producción',
  'OCCURS': 'Debería usar DIM',
  'AZ0375': 'Se debe usar los built functions modernas',
  'AZ4676': 'No es permitido usar APIS antiguas',
  'AUTORIZA7': 'Se debe cambiar a AZ7',
  'GETDATE': 'Programa obsoleto, recuerda usar funciones del lenguaje'
};

const pattern = new RegExp(
  `\\b(${Object.keys(DEPRECATED_OPCODES).join('|')})\\b`,
  'gi'
);

export const deprecatedOpcodesRule: Rule = {
  name: 'OPC-001',
  configKey: 'rules.deprecatedOpcodes',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    let match;
    pattern.lastIndex = 0;
    while ((match = pattern.exec(line.text)) !== null) {
      const opcode = match[1].toUpperCase();
      if (DEPRECATED_OPCODES[opcode]) {
        results.push({
          line: line.index,
          column: match.index,
          endColumn: match.index + match[0].length,
          message: `⚠️ REGLA OPC-001: Opcode obsoleto "${opcode}". ${DEPRECATED_OPCODES[opcode]}.`,
          rule: 'OPC-001',
          severity: getSeverity(config.get<string>('severity.deprecatedOpcodes', 'warning'))
        });
      }
    }

    return results;
  }
};
