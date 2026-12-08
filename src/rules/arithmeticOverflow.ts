import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity, stripInlineComment, maskStrings } from '../helpers';
import { identRegex } from '../dsParser';

interface NumericVarInfo {
  name: string;
  totalDigits: number;
  decDigits: number;
  isLiteral?: boolean;
}

// RPG keywords and BIFs that should not be treated as variable names
const RPG_KEYWORDS = new Set([
  'IF', 'ELSE', 'ELSEIF', 'ENDIF', 'DOW', 'DOU', 'FOR', 'ENDFOR', 'ENDDO',
  'SELECT', 'WHEN', 'OTHER', 'ENDSL', 'MONITOR', 'ON', 'ENDMON',
  'EVAL', 'EVALR', 'RETURN', 'LEAVE', 'ITER', 'LEAVESR', 'BEGSR', 'ENDSR',
  'CHAIN', 'READ', 'READE', 'READP', 'READPE', 'SETLL', 'SETGT', 'WRITE', 'UPDATE', 'DELETE',
  'EXEC', 'SQL', 'DCL', 'CTL', 'OPT', 'END',
  'INZ', 'NOT', 'AND', 'OR'
]);

const RE_NUMERIC_SUBFIELD = /^\s*([a-z0-9_@#$]+)\s+(packed|zoned|int|uns|bindec)\s*\(\s*(\d+)(?:\s*:\s*(\d+))?\s*\)/i;
const RE_NUMERIC_DCL_S = /dcl-s\s+([a-z0-9_@#$]+)\s+(packed|zoned|int|uns|bindec)\s*\(\s*(\d+)(?:\s*:\s*(\d+))?\s*\)/i;

/**
 * Parses a numeric variable declaration from DCL-S or DCL-DS subfield.
 * Supports packed, zoned, int, uns, bindec.
 */
function parseNumericDecl(text: string, isDsSubfield: boolean = false): NumericVarInfo | null {
  const fullPattern = isDsSubfield ? RE_NUMERIC_SUBFIELD : RE_NUMERIC_DCL_S;

  const match = text.match(fullPattern);
  if (!match) return null;

  const name = match[1].toUpperCase();
  if (RPG_KEYWORDS.has(name)) return null;

  const type = match[2].toLowerCase();
  const firstNum = parseInt(match[3], 10);
  const secondNum = match[4] ? parseInt(match[4], 10) : 0;

  if (type === 'packed' || type === 'zoned' || type === 'bindec') {
    return { name, totalDigits: firstNum, decDigits: secondNum };
  } else if (type === 'int' || type === 'uns') {
    const digitMap: Record<number, number> = { 3: 3, 5: 5, 10: 10, 20: type === 'uns' ? 20 : 19 };
    const digits = digitMap[firstNum] || firstNum;
    return { name, totalDigits: digits, decDigits: 0 };
  }
  return null;
}

/**
 * Parses a numeric literal string (e.g. "100", "12.50", "0.5") into NumericVarInfo.
 */
function parseNumericLiteral(literalStr: string): NumericVarInfo | null {
  if (!/^\d+(?:\.\d+)?$/.test(literalStr)) return null;
  const parts = literalStr.split('.');
  const rawInt = parts[0].replace(/^0+/, '');
  const intDigits = rawInt.length === 0 ? 0 : rawInt.length;
  const decDigits = parts[1] ? parts[1].length : 0;
  const totalDigits = (intDigits === 0 && decDigits === 0 ? 1 : intDigits) + decDigits;
  return {
    name: literalStr,
    totalDigits,
    decDigits,
    isLiteral: true
  };
}

/**
 * Calculates the required digits for an arithmetic result based on operation type.
 */
function calcRequiredCapacity(
  operands: NumericVarInfo[],
  operator: 'add' | 'mul'
): { totalDigits: number; decDigits: number } {
  if (operator === 'mul') {
    return {
      totalDigits: operands.reduce((s, v) => s + v.totalDigits, 0),
      decDigits: operands.reduce((s, v) => s + v.decDigits, 0)
    };
  }
  const maxInt = Math.max(...operands.map(v => v.totalDigits - v.decDigits));
  const maxDec = Math.max(...operands.map(v => v.decDigits));
  return {
    totalDigits: (maxInt + 1) + maxDec,
    decDigits: maxDec
  };
}

/**
 * Determines whether a line is an actual assignment (arithmetic or literal).
 */
function extractAssignment(cleanLine: string): { target: string; expr: string; compoundOp: '+' | '-' | '*' | '/' | null } | null {
  const trimmed = cleanLine.trim().replace(/^(?:(?:CL\d{2,4}|\d{1,6})\s+)?/i, '');

  if (trimmed.startsWith('/') || trimmed.startsWith('**')) return null;
  if (/^dcl-/i.test(trimmed)) return null;
  if (/^ctl-opt/i.test(trimmed)) return null;
  if (/^exec\s+sql/i.test(trimmed)) return null;
  if (/^(?:if|dow|dou|when|for|elseif|on-error|monitor|select|other)\b/i.test(trimmed)) return null;
  if (/^return\b/i.test(trimmed)) return null;

  const m = cleanLine.match(/(?:\b(?:eval|evalr)\s+)?([a-z0-9_@#$]+)\s*(\+=|-=|\*=|\/=|=)\s*(.+?)\s*;?\s*$/i);
  if (!m) return null;

  const target = m[1].toUpperCase();
  const opTok = m[2];
  const expr = m[3];

  if (RPG_KEYWORDS.has(target)) return null;

  const compoundOp = opTok === '+=' ? '+' : opTok === '-=' ? '-' : opTok === '*=' ? '*' : opTok === '/=' ? '/' : null;
  return { target, expr, compoundOp };
}

/**
 * Detects dominant arithmetic operator in expression.
 */
function detectDominantOp(expr: string): 'mul' | 'add' | null {
  const noBifs = expr.replace(/%[a-z]+\s*\([^)]*\)/gi, '   ');
  if (/[\w@#$)\]]\s*\*\s*[\w@#$(]/.test(noBifs)) return 'mul';
  if (/[\w@#$)\]]\s*[+\-]\s*[\w@#$(]/.test(noBifs)) return 'add';
  return null;
}

export const arithmeticOverflowRule: Rule = {
  name: 'ARI-001',
  configKey: 'rules.arithmeticOverflow',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = ''): LintResult[] {
    const results: LintResult[] = [];

    const lowerFn = filename.toLowerCase();
    if (
      lowerFn.endsWith('.clle') ||
      lowerFn.endsWith('.pf') ||
      lowerFn.endsWith('.lf') ||
      lowerFn.endsWith('.prtf') ||
      lowerFn.endsWith('.dspf') ||
      lowerFn.endsWith('.txt')
    ) {
      return results;
    }

    const severity = getSeverity(config.get<string>('severity.arithmeticOverflow', 'warning'));

    // Collect numeric variable definitions (DCL-S and DCL-DS subfields)
    const varMap = new Map<string, NumericVarInfo>();
    let inDs = false;

    for (const line of lines) {
      if (line.isComment) continue;
      const upper = line.upperText.trim();

      if (/DCL-DS\b/i.test(upper)) {
        inDs = true;
        continue;
      }
      if (inDs && /END-DS\b/i.test(upper)) {
        inDs = false;
        continue;
      }

      if (inDs) {
        const v = parseNumericDecl(line.text, true);
        if (v) varMap.set(v.name, v);
      } else {
        const v = parseNumericDecl(line.text, false);
        if (v) varMap.set(v.name, v);
      }
    }

    if (varMap.size === 0) {
      return results;
    }

    // Scan for assignments
    for (const line of lines) {
      if (line.isComment) continue;

      const cleanLine = maskStrings(stripInlineComment(line.text));
      const assign = extractAssignment(cleanLine);
      if (!assign) continue;

      const { target, expr, compoundOp } = assign;
      const targetVar = varMap.get(target);
      if (!targetVar) continue; // Zero false positives: target must be declared locally

      const targetIntDigits = targetVar.totalDigits - targetVar.decDigits;

      // Clean out BIF parameters (e.g., %subst(x:1:2)) before checking numeric literals
      const exprNoBifs = expr.replace(/%[a-z]+\s*\([^)]*\)/gi, '   ');

      // Check numeric literals in the expression first
      const literalMatches = exprNoBifs.match(/\b\d+(?:\.\d+)?\b/g) || [];
      let literalFlagged = false;

      for (const litStr of literalMatches) {
        const litInfo = parseNumericLiteral(litStr);
        if (!litInfo) continue;

        const litIntDigits = litInfo.totalDigits - litInfo.decDigits;

        if (litIntDigits > targetIntDigits) {
          results.push({
            line: line.index,
            column: Math.max(line.text.search(/\S/), 0),
            endColumn: line.text.trimEnd().length,
            message: `REGLA ARI-001: Posible desbordamiento numérico en "${target}". El literal numérico "${litStr}" tiene ${litIntDigits} dígitos enteros, pero "${target}" solo soporta ${targetIntDigits} dígitos enteros.`,
            rule: 'ARI-001',
            severity
          });
          literalFlagged = true;
          break;
        } else if (litInfo.decDigits > targetVar.decDigits) {
          results.push({
            line: line.index,
            column: Math.max(line.text.search(/\S/), 0),
            endColumn: line.text.trimEnd().length,
            message: `REGLA ARI-001: Posible desbordamiento numérico en "${target}". El literal numérico "${litStr}" tiene ${litInfo.decDigits} decimales, pero "${target}" solo soporta ${targetVar.decDigits} decimales.`,
            rule: 'ARI-001',
            severity
          });
          literalFlagged = true;
          break;
        }
      }

      if (literalFlagged) continue;

      // Check arithmetic operations
      let op: 'mul' | 'add' | null;
      if (compoundOp === '*') {
        op = 'mul';
      } else if (compoundOp === '+' || compoundOp === '-') {
        op = detectDominantOp(expr) || 'add';
      } else {
        op = detectDominantOp(expr);
      }
      if (!op) continue;

      // Extract variable and literal operands
      const varTokens = expr.match(/(?:\d+\.\d+|[a-z0-9_@#$]+)/gi) || [];
      const operandVars: NumericVarInfo[] = [];
      const seen = new Set<string>();

      for (const token of varTokens) {
        const uToken = token.toUpperCase();
        if (RPG_KEYWORDS.has(uToken)) continue;
        if (uToken === target) continue;
        if (seen.has(uToken)) continue;
        seen.add(uToken);

        if (varMap.has(uToken)) {
          operandVars.push(varMap.get(uToken)!);
        } else {
          // Check if token is a numeric literal
          const litInfo = parseNumericLiteral(token);
          if (litInfo) {
            operandVars.push(litInfo);
          }
        }
      }

      const isSelfRef = identRegex(target).test(expr.toUpperCase());
      const effectivelySelfRef = isSelfRef || compoundOp === '+' || compoundOp === '-' || compoundOp === '*';
      if (effectivelySelfRef && op === 'add') {
        const allSmaller =
          operandVars.length > 0 &&
          operandVars.every(v => (v.totalDigits - v.decDigits) < targetIntDigits && v.decDigits <= targetVar.decDigits);
        if (allSmaller) continue;
      }

      let allOperands: NumericVarInfo[];
      if (effectivelySelfRef) {
        allOperands = [targetVar, ...operandVars];
      } else {
        allOperands = operandVars;
      }

      if (allOperands.length < 2) continue;

      const required = calcRequiredCapacity(allOperands, op);

      if (targetVar.totalDigits < required.totalDigits ||
        (op === 'mul' && targetVar.decDigits < required.decDigits)) {
        const opLabel = op === 'mul' ? 'multiplicación' : 'suma/resta';
        const decInfo = op === 'mul'
          ? ` (${required.decDigits} decimales), pero "${target}" solo tiene ${targetVar.totalDigits} dígitos (${targetVar.decDigits} decimales)`
          : `, pero "${target}" se declaró con ${targetVar.totalDigits} dígitos`;

        results.push({
          line: line.index,
          column: Math.max(line.text.search(/\S/), 0),
          endColumn: line.text.trimEnd().length,
          message: `REGLA ARI-001: Posible desbordamiento numérico en "${target}". La ${opLabel} de los operandos puede requerir hasta ${required.totalDigits} dígitos${decInfo}.`,
          rule: 'ARI-001',
          severity
        });
      }
    }

    return results;
  }
};
