import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity, maskStrings } from '../helpers';

const FORBIDDEN_IN_COMMENTS: string[] = ['AUTORIZA7', 'AS/400', 'AS400', 'POWER I'];

const DEPRECATED_OPCODES: Record<string, string> = {
  'SETON': 'Use variables INDICATOR con asignación directa',
  'SETOF': 'Use variables INDICATOR con asignación directa',
  'GOTO': 'Use estructuras de control (IF/ELSE/DOW/DOU/FOR)',
  'OCCURS': 'Debería usar DIM',
  'OVERLAY': 'Debería usar la palabra clave POS en lugar de OVERLAY para posicionar subcampos en una DS',
  'AZ0375': 'Se debe usar las nuevas funciones incorporadas(%time, %date...)',
  'AZ4676': 'No es permitido usar APIS antiguas',
  'AZ0000H': 'No es permitido usar APIS antiguas',
  'AZ0000': 'No es permitido usar APIS antiguas',
  'AZ2633P': 'No es permitido usar APIS antiguas',
  'AZ4501': 'No es permitido usar APIS antiguas',
  'AZ4500': 'No es permitido usar APIS antiguas',
  'AZ2656': 'No es permitido usar APIS antiguas',
  'AZ4507': 'No es permitido usar APIS antiguas',
  'AZ0393': 'No es permitido usar APIS antiguas',
  'AZ4505': 'No es permitido usar APIS antiguas',
  'AUTORIZA7': 'Se debe cambiar por la palabra "AZ7"',
  'AS400': 'Se debe usar IBM i',
  'AS/400': 'Se debe usar IBM i',
  'POWER I': 'Se debe usar IBM i',
  'COMP': 'No esta permitido usar COMP en archivos',
  'DUMP': 'No esta permitido usar DUMP en archivos',
  'DEBUG(*YES)': 'No esta permitido usar DEBUG(*YES)',
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const pattern = new RegExp(
  `(${Object.keys(DEPRECATED_OPCODES).map(k => {
    const esc = escapeRegExp(k);
    const prefix = /^\w/.test(k) ? '\\b' : '(?<!\\w)';
    const suffix = /\w$/.test(k) ? '\\b' : '(?!\\w)';
    return `${prefix}${esc}${suffix}`;
  }).join('|')})`,
  'gi'
);

function isMatchInComment(lineText: string, matchIndex: number): boolean {
  // Check for inline free-format comment //
  const doubleSlashIndex = lineText.indexOf('//');
  if (doubleSlashIndex !== -1 && matchIndex >= doubleSlashIndex) {
    return true;
  }
  // Check for inline CLLE/C-style comment /*
  const cCommentIndex = lineText.indexOf('/*');
  if (cCommentIndex !== -1 && matchIndex >= cCommentIndex) {
    return true;
  }
  return false;
}

export const deprecatedOpcodesRule: Rule = {
  name: 'OPC-001',
  configKey: 'rules.deprecatedOpcodes',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration, filename: string = ''): LintResult[] {
    const results: LintResult[] = [];

    let match;
    let severity: vscode.DiagnosticSeverity | undefined;
    let maskedLine: string | undefined;
    pattern.lastIndex = 0;
    while ((match = pattern.exec(line.text)) !== null) {
      const opcode = match[1].toUpperCase();
      if (DEPRECATED_OPCODES[opcode]) {
        if (opcode === 'COMP') {
          const isLfOrPf = filename.toLowerCase().endsWith('.lf') || filename.toLowerCase().endsWith('.pf');
          if (!isLfOrPf) {
            continue;
          }
        }
        if (opcode === 'OVERLAY') {
          if (filename.toLowerCase().endsWith('.dspf')) {
            continue;
          }
        }
        const isCommentOrInsideComment = line.isComment || isMatchInComment(line.text, match.index);
        if (isCommentOrInsideComment && !FORBIDDEN_IN_COMMENTS.includes(opcode)) {
          continue;
        }
        if (!isCommentOrInsideComment && !FORBIDDEN_IN_COMMENTS.includes(opcode)) {
          if (maskedLine === undefined) {
            maskedLine = maskStrings(line.text);
          }
          const maskedSlice = maskedLine.substring(match.index, match.index + match[0].length);
          if (maskedSlice.trim() === '') {
            continue;
          }
        }

        if (severity === undefined) {
          severity = getSeverity(config.get<string>('severity.deprecatedOpcodes', 'information'));
        }

        results.push({
          line: line.index,
          column: match.index,
          endColumn: match.index + match[0].length,
          message: `REGLA OPC-001: Código obsoleto: "${opcode}". ${DEPRECATED_OPCODES[opcode]}.`,
          rule: 'OPC-001',
          severity
        });
      }
    }

    return results;
  }
};
