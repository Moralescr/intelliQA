import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity, maskStrings, stripInlineComment } from '../helpers';

const FORBIDDEN_IN_COMMENTS = new Set(['AUTORIZA7', 'AS/400', 'AS400', 'POWER I']);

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
    const prefix = /^\w/.test(k) ? '(?<![A-Za-z0-9_@#$])' : '(?<!\\w)';
    const suffix = /\w$/.test(k) ? '(?![A-Za-z0-9_@#$])' : '(?!\\w)';
    return `${prefix}${esc}${suffix}`;
  }).join('|')})`,
  'gi'
);

const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;
const RE_SQL_OVERLAY = /\bOVERLAY\s*\([^)]*\bPLACING\b/i;

function stripSqlLineComment(text: string): string {
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'") {
      if (inString && text[i + 1] === "'") {
        i++;
        continue;
      }
      inString = !inString;
    } else if (!inString && ch === '-' && text[i + 1] === '-') {
      return text.substring(0, i);
    }
  }
  return text;
}

export const deprecatedOpcodesRule: Rule = {
  name: 'OPC-001',
  configKey: 'rules.deprecatedOpcodes',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration, filename: string = ''): LintResult[] {
    const results: LintResult[] = [];

    let match;
    let severity: vscode.DiagnosticSeverity | undefined;
    let codeBeforeComment: string | undefined;
    let maskedLine: string | undefined;
    pattern.lastIndex = 0;
    while ((match = pattern.exec(line.text)) !== null) {
      const opcode = match[1].toUpperCase();
      if (DEPRECATED_OPCODES[opcode]) {
        const lowerFn = filename.toLowerCase();
        if (opcode === 'COMP') {
          if (!lowerFn.endsWith('.lf') && !lowerFn.endsWith('.pf')) {
            continue;
          }
        }
        if (opcode === 'OVERLAY' && lowerFn.endsWith('.dspf')) {
          continue;
        }

        if (codeBeforeComment === undefined) {
          codeBeforeComment = stripSqlLineComment(stripInlineComment(line.text));
        }

        const isCommentOrInsideComment = line.isComment || match.index >= codeBeforeComment.length;
        const isForbiddenInComments = FORBIDDEN_IN_COMMENTS.has(opcode);
        if (isCommentOrInsideComment && !isForbiddenInComments) {
          continue;
        }

        if (!isCommentOrInsideComment && opcode === 'OVERLAY') {
          if (RE_EXEC_SQL.test(codeBeforeComment) || RE_SQL_OVERLAY.test(codeBeforeComment)) {
            continue;
          }
        }

        if (!isCommentOrInsideComment && !isForbiddenInComments) {
          if (maskedLine === undefined) {
            maskedLine = maskStrings(line.text);
          }
          const maskedSlice = maskedLine.substring(match.index, match.index + match[0].length);
          if (maskedSlice.trim() === '') {
            continue;
          }
        }

        if (severity === undefined) {
          severity = getSeverity(config.get<string>('severity.deprecatedOpcodes', 'warning'));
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
