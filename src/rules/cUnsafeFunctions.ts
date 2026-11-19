import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity, isCFile } from '../helpers';

const C_UNSAFE_FUNCTIONS: Record<string, string> = {
  // --- Data input ---
  'gets': 'Use fgets(buf, sizeof buf, stdin) y quite el salto de línea con buf[strcspn(buf, "\\n")] = \'\\0\'',
  'scanf': 'Use fgets + strtol/strtoul/strtod, o sscanf con ancho máximo (ej. "%19s") validando el valor de retorno',
  'fscanf': 'Use fgets + strtol/strtoul/strtod, o sscanf con ancho máximo validando el valor de retorno',
  'sscanf': 'Use strtol/strtoul/strtod validando errno y el puntero final, o sscanf con ancho máximo (tamaño del buffer - 1)',
  'vscanf': 'Use fgets + parseo manual con strtol/strtod',
  'vfscanf': 'Use fgets + parseo manual con strtol/strtod',
  'vsscanf': 'Use strtol/strtoul/strtod con validación, o parseo manual con límites de longitud',

  // --- copy and paste concatenate and padding  ---
  'strcpy': 'Use snprintf(dst, sizeof dst, "%s", src) y valide el retorno para detectar truncamiento',
  'strcat': 'Use snprintf con el espacio disponible, o strncat(dst, src, sizeof dst - strlen(dst) - 1)',
  'wcscpy': 'Use wcsncpy con terminador manual (dst[N-1] = L\'\\0\'), o swprintf(dst, N, L"%ls", src)',
  'wcscat': 'Use wcsncat calculando el espacio restante (N - wcslen(dst) - 1)',

  // --- Buffer to format ---
  'sprintf': 'Use snprintf(buf, sizeof buf, ...) y valide que el retorno sea >= 0 y < sizeof buf',
  'vsprintf': 'Use vsnprintf(buf, sizeof buf, fmt, ap) y valide el retorno',

  // --- Output with format (format string) ---
  'printf': 'El formato debe ser siempre un literal: printf("%s", txt). Para texto simple use puts o fputs',
  'fprintf': 'El formato debe ser siempre un literal: fprintf(f, "%s", txt). Para texto simple use fputs',
  'vprintf': 'El formato debe ser un literal o un parámetro fijo no controlado por el usuario; nunca pase datos externos como formato',
  'vfprintf': 'El formato debe ser un literal o un parámetro fijo no controlado por el usuario; nunca pase datos externos como formato',
};

const RE_UNSAFE_C_CALL = new RegExp(
  `\\b(${Object.keys(C_UNSAFE_FUNCTIONS).join('|')})\\s*\\(`,
  'g'
);

/**
 * Masks C/C++ single-line comments (//...), multi-line block comments (/* ... *\/),
 * double-quoted string literals ("..."), and single-quoted character literals ('...')
 * with spaces of identical length so exact column offsets are preserved.
 */
function maskCCommentsAndStrings(lines: LineMetadata[]): string[] {
  const maskedLines: string[] = [];
  let inBlockComment = false;

  for (const line of lines) {
    const text = line.text;
    const len = text.length;
    const out: string[] = new Array(len);
    let i = 0;

    while (i < len) {
      if (inBlockComment) {
        if (text[i] === '*' && i + 1 < len && text[i + 1] === '/') {
          out[i] = ' ';
          out[i + 1] = ' ';
          i += 2;
          inBlockComment = false;
        } else {
          out[i] = ' ';
          i++;
        }
        continue;
      }

      const ch = text[i];
      const next = i + 1 < len ? text[i + 1] : '';

      // Single-line comment //
      if (ch === '/' && next === '/') {
        for (let k = i; k < len; k++) {
          out[k] = ' ';
        }
        break;
      }

      // Block comment start /*
      if (ch === '/' && next === '*') {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
        inBlockComment = true;
        continue;
      }

      // String literal "..." or char literal '...'
      if (ch === '"' || ch === "'") {
        const quote = ch;
        out[i] = quote;
        i++;
        while (i < len) {
          if (text[i] === '\\' && i + 1 < len) {
            out[i] = ' ';
            out[i + 1] = ' ';
            i += 2;
          } else if (text[i] === quote) {
            out[i] = quote;
            i++;
            break;
          } else {
            out[i] = ' ';
            i++;
          }
        }
        continue;
      }

      out[i] = ch;
      i++;
    }

    maskedLines.push(out.join(''));
  }

  return maskedLines;
}

/**
 * Checks whether the match at `matchIndex` is preceded by a member access operator ('.' or '->'),
 * ignoring whitespace (e.g. obj.printf(...) or ptr->gets(...)).
 */
function isMemberAccess(maskedLine: string, matchIndex: number): boolean {
  let k = matchIndex - 1;
  while (k >= 0 && (maskedLine[k] === ' ' || maskedLine[k] === '\t')) {
    k--;
  }
  if (k < 0) return false;
  if (maskedLine[k] === '.') return true;
  if (maskedLine[k] === '>' && k > 0 && maskedLine[k - 1] === '-') return true;
  return false;
}

export const cUnsafeFunctionsRule: Rule = {
  name: 'C-001',
  configKey: 'rules.cUnsafeFunctions',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = ''): LintResult[] {
    const results: LintResult[] = [];

    if (!isCFile(filename)) {
      return results;
    }

    const severity = getSeverity(config.get<string>('severity.cUnsafeFunctions', 'warning'));
    const maskedLines = maskCCommentsAndStrings(lines);

    for (let i = 0; i < maskedLines.length; i++) {
      const masked = maskedLines[i];
      if (!masked.trim()) continue;

      RE_UNSAFE_C_CALL.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = RE_UNSAFE_C_CALL.exec(masked)) !== null) {
        if (isMemberAccess(masked, match.index)) {
          continue;
        }

        const fnName = match[1];
        const recommendation = C_UNSAFE_FUNCTIONS[fnName];
        if (!recommendation) continue;

        results.push({
          line: lines[i].index,
          column: match.index,
          endColumn: match.index + fnName.length,
          message: `REGLA C-001: Función C insegura o restringida: "${fnName}". ${recommendation}.`,
          rule: 'C-001',
          severity
        });
      }
    }

    return results;
  }
};
