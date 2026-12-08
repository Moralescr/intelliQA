import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, maskStrings } from '../helpers';

/*
 * Rule FIL-001: Validates that files declared with USAGE(*INPUT/*UPDATE/*OUTPUT/*DELETE)
 * are actually used for those operations in the code.
*/

// Pre-compiled static regexes
const RE_DCL_F = /^\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?DCL-F\s+([\w$#@]+)/i;
const RE_SKIP_FILE = /\b(?:PRINTER|WORKSTN|TEMPLATE)\b/i;
const RE_USAGE = /USAGE\s*\(\s*([^)]+)\s*\)/i;
const RE_QUALIFIED = /\bQUALIFIED\b/i;
const RE_RENAME = /RENAME\s*\(\s*([\w$#@]+)\s*:\s*([\w$#@]+)\s*\)/gi;
const RE_EXTDESC = /\bEXTDESC\s*\(\s*'([^']+)'\s*\)/i;
const RE_DCL_SKIP = /^\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?DCL-/i;
const RE_EXEC_SQL = /\bEXEC\s+SQL\b/i;
const RE_ANY_FILE_OP = /(?:\b(?:READ|READE|READP|READPE|CHAIN|SETLL|SETGT|WRITE|UPDATE|DELETE|EXFMT)\b|%(?:EQUAL|FOUND|EOF|OPEN)\b)/i;

// Opcode extenders in RPG IV Free-Form: e.g. (N) No Lock, (E) Error, (EN), (NE), (A), (D), etc.
const EXTENDER = `(?:\\s*\\([a-zA-Z]{1,3}\\))?`;

// Balanced parenthesis groups up to 3 levels deep for nested BIF/array keys (e.g. chain (%trim(k):%dec(n:5:0)) file;)
const PAREN_L1 = `\\([^()]*\\)`;
const PAREN_L2 = `\\((?:[^()]|${PAREN_L1})*\\)`;
const PAREN_GROUP = `\\((?:[^()]|${PAREN_L2})*\\)`;
const STMT_START = `(?:^|;)\\s*(?:(?:CL\\d{2,4}|\\d{1,6})\\s+)?`;

// Positional opcodes: the file/format is an operand (e.g. "READ myFile;")
const POSITIONAL_OPS = new Set(['READ', 'READE', 'READP', 'READPE', 'CHAIN', 'SETLL', 'SETGT', 'WRITE', 'UPDATE', 'DELETE', 'EXFMT']);

// Keyed opcodes that can take an optional search argument before the file/format
// (e.g. "CHAIN (k1:k2) file", "CHAIN key file", "SETLL *loval file", "CHAIN %kds(ds) file")
const KEYED_OPS = new Set(['CHAIN', 'SETLL', 'SETGT', 'READE', 'READPE', 'DELETE']);

// BIF opcodes: the file/format is the argument inside parentheses (e.g. "%found(myFile)")
const BIF_OPS = new Set(['%EQUAL', '%FOUND', '%EOF', '%OPEN']);

/**
 * Escapes special characters ($, #, @, .) that are valid in RPG identifiers
 * or qualified format names (file.format) but have special meaning in regex.
 */
function escapeRpgName(name: string): string {
  return name.replace(/[\$#@.]/g, '\\$&');
}

/**
 * For positional opcodes, checks whether the format/file name is the direct operand
 * or the target file following an optional search argument.
 *
 * Supports:
 *   - Direct: READ myFile;, UPDATE RADHCP;
 *   - Opcode extenders: READ(N) myFile;, CHAIN(E) idCliente myFile;, UPDATE(E) RADHCP;
 *   - Parenthesized & nested keys: CHAIN (%trim(k1):%dec(k2:5:0)) myFile;
 *   - Quoted literal key with spaces: CHAIN 'SAN JOSE' myFile;
 *   - BIF & array keys: CHAIN %kds(ds) myFile;, CHAIN arr(i) myFile;, CHAIN %subst(%trim(k):1:5) myFile;
 *   - Single identifier/literal key: CHAIN idCliente myFile;, SETLL *loval myFile;
 */
function buildPositionalRegex(op: string, format: string): RegExp {
  const escaped = escapeRpgName(format);
  const identEnd = '(?:[^A-Za-z0-9_@#$]|$)';
  if (KEYED_OPS.has(op)) {
    const keyArg = `(?:${PAREN_GROUP}|'[^']*'|(?!${escaped}${identEnd})[^\\s;()']+(?:${PAREN_GROUP}[^\\s;()']*)*)`;
    return new RegExp(
      `${STMT_START}${op}\\b${EXTENDER}(?:\\s+${keyArg})?\\s+${escaped}${identEnd}`,
      'i'
    );
  }
  return new RegExp(
    `${STMT_START}${op}\\b${EXTENDER}\\s+${escaped}${identEnd}`,
    'i'
  );
}

/**
 * For BIF opcodes (%FOUND, %EOF, %EQUAL, %OPEN),
 * checks whether the format/file name is the argument inside parentheses.
 *
 * Matches patterns like:
 *   %found(myFile)
 *   %eof( myFile )
 */
function buildBifRegex(op: string, format: string): RegExp {
  const bifName = op.slice(1); // Remove leading %
  const escaped = escapeRpgName(format);
  return new RegExp(
    `%${bifName}\\s*\\(\\s*${escaped}\\s*\\)`,
    'i'
  );
}

/**
 * For BIF opcodes without explicit argument (%FOUND, %EOF, %EQUAL),
 * detects bare usage like: if %found;
 */
function buildBareBifRegex(op: string): RegExp {
  const bifName = op.slice(1);
  return new RegExp(
    `%${bifName}\\s*(?:[;)]|$)`,
    'i'
  );
}

const OPCODE_JUSTIFIES: Record<string, string[]> = {
  'READ': ['INPUT'], 'READE': ['INPUT'], 'READP': ['INPUT'], 'READPE': ['INPUT'],
  'CHAIN': ['INPUT'], 'SETLL': ['INPUT'], 'SETGT': ['INPUT'],
  'EXFMT': ['INPUT', 'OUTPUT'],
  '%EQUAL': ['INPUT'], '%FOUND': ['INPUT'], '%EOF': ['INPUT'],
  'WRITE': ['OUTPUT'],
  'UPDATE': ['UPDATE'],
  'DELETE': ['DELETE']
};

const ALLOWED_USAGES_BY_OP: Record<string, string[]> = {
  'READ': ['INPUT', 'UPDATE', 'DELETE'],
  'READE': ['INPUT', 'UPDATE', 'DELETE'],
  'READP': ['INPUT', 'UPDATE', 'DELETE'],
  'READPE': ['INPUT', 'UPDATE', 'DELETE'],
  'CHAIN': ['INPUT', 'UPDATE', 'DELETE'],
  'SETLL': ['INPUT', 'UPDATE', 'DELETE'],
  'SETGT': ['INPUT', 'UPDATE', 'DELETE'],
  'WRITE': ['OUTPUT'],
  'UPDATE': ['UPDATE'],
  'DELETE': ['DELETE'],
  'EXFMT': ['INPUT', 'OUTPUT', 'UPDATE'],
  '%EQUAL': ['INPUT', 'UPDATE', 'DELETE'],
  '%FOUND': ['INPUT', 'UPDATE', 'DELETE'],
  '%EOF': ['INPUT', 'UPDATE', 'DELETE'],
  '%OPEN': ['INPUT', 'OUTPUT', 'UPDATE', 'DELETE']
};

const ALL_OPS = [...POSITIONAL_OPS, ...BIF_OPS];

const OP_DETECT_MAP = new Map<string, RegExp>();
for (const op of ALL_OPS) {
  const isBif = op.startsWith('%');
  OP_DETECT_MAP.set(op, isBif
    ? new RegExp(`%${op.slice(1)}\\b`, 'i')
    : new RegExp(`\\b${op}\\b`, 'i'));
}

const BARE_BIF_REGEX_MAP = new Map<string, RegExp>();
for (const op of BIF_OPS) {
  if (op !== '%OPEN') {
    BARE_BIF_REGEX_MAP.set(op, buildBareBifRegex(op));
  }
}

const MAX_REGEX_CACHE_SIZE = 2000;
const PRECISE_REGEX_CACHE = new Map<string, RegExp>();
function getPreciseRegex(op: string, format: string): RegExp {
  const key = `${op}::${format}`;
  let regex = PRECISE_REGEX_CACHE.get(key);
  if (!regex) {
    if (PRECISE_REGEX_CACHE.size >= MAX_REGEX_CACHE_SIZE) {
      PRECISE_REGEX_CACHE.clear();
    }
    regex = BIF_OPS.has(op) ? buildBifRegex(op, format) : buildPositionalRegex(op, format);
    PRECISE_REGEX_CACHE.set(key, regex);
  }
  return regex;
}

export const fileUsageRule: Rule = {
  name: 'FIL-001',
  configKey: 'rules.fileUsage',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, _filename: string = '', cachedStatements?: Statement[]): LintResult[] {
    const results: LintResult[] = [];
    const severity = getSeverity(config.get<string>('severity.fileUsage', 'warning'));

    interface FileInfo {
      name: string;
      recordFormats: Set<string>;
      declaredUsages: Set<string>;
      isQualified: boolean;
      line: number;
      actualUsages: Set<string>;
    }

    const files = new Map<string, FileInfo>();
    const formatToFile = new Map<string, string>(); // Maps record formats to file names

    // Use cached statements if available, otherwise parse
    const statements = cachedStatements || parseStatements(lines);

    // Identify DCL-F declarations
    for (const stmt of statements) {
      const maskedStmt = maskStrings(stmt.text);
      const dclfMatch = maskedStmt.match(RE_DCL_F);
      if (dclfMatch) {
        // Skip PRTF (Printer), DSPF (Workstation), and TEMPLATE (type definitions)
        if (RE_SKIP_FILE.test(maskedStmt)) {
          continue;
        }

        const fileName = dclfMatch[1].toUpperCase();
        const declaredUsages = new Set<string>();
        const recordFormats = new Set<string>();
        const isQualified = RE_QUALIFIED.test(maskedStmt);

        // Extract USAGE (e.g.: USAGE(*INPUT:*UPDATE))
        const usageMatch = maskedStmt.match(RE_USAGE);
        if (usageMatch) {
          const parts = usageMatch[1].split(':');
          parts.forEach(p => {
            const usage = p.trim().toUpperCase().replace('*', '');
            if (usage) declaredUsages.add(usage);
          });
        } else {
          declaredUsages.add('INPUT'); // RPG default
        }

        // Extract RENAME (if any) to track record formats
        const renameMatches = maskedStmt.matchAll(RE_RENAME);
        let hasRename = false;
        for (const rMatch of renameMatches) {
          hasRename = true;
          const newName = rMatch[2].toUpperCase();
          recordFormats.add(newName);
          formatToFile.set(newName, fileName);
        }

        recordFormats.add(fileName);
        formatToFile.set(fileName, fileName);

        if (!hasRename) {
          const conventionalFormat = `R${fileName}`;
          recordFormats.add(conventionalFormat);
          formatToFile.set(conventionalFormat, fileName);

          // Support IBM i Logical Files (e.g. ADHCPL9 -> base file ADHCP -> format RADHCP)
          const lfMatch = fileName.match(/^(.+)L[0-9A-Z]+$/i);
          if (lfMatch && lfMatch[1]) {
            const baseFile = lfMatch[1];
            const baseFormat = `R${baseFile}`;
            recordFormats.add(baseFormat);
            formatToFile.set(baseFormat, fileName);
            recordFormats.add(baseFile);
            formatToFile.set(baseFile, fileName);
          }

          // Support EXTDESC('LIB/BASE') or EXTDESC('BASE')
          const extDescMatch = stmt.text.match(RE_EXTDESC);
          if (extDescMatch && extDescMatch[1]) {
            const rawExt = extDescMatch[1].trim().toUpperCase();
            const extObj = rawExt.includes('/') ? rawExt.split('/').pop()! : rawExt;
            if (extObj) {
              recordFormats.add(extObj);
              formatToFile.set(extObj, fileName);
              const extFormat = `R${extObj}`;
              recordFormats.add(extFormat);
              formatToFile.set(extFormat, fileName);
            }
          }
        }

        // For QUALIFIED files, register dot-notation formats for all known record formats (e.g. CLIENTES.RCLIENTES)
        if (isQualified) {
          for (const fmt of [...recordFormats]) {
            if (!fmt.includes('.')) {
              const qualifiedFormat = `${fileName}.${fmt}`;
              recordFormats.add(qualifiedFormat);
              formatToFile.set(qualifiedFormat, fileName);
            }
          }
        }

        files.set(fileName, {
          name: fileName,
          recordFormats,
          declaredUsages,
          isQualified,
          line: stmt.startLine,
          actualUsages: new Set<string>()
        });
      }
    }

    if (files.size === 0) return results;

    // Track the last file/format used by a positional opcode (for bare BIF resolution)
    let lastOperatedFile: string | undefined;

    for (const stmt of statements) {
      const text = maskStrings(stmt.text);

      // Skip declaration statements
      if (RE_DCL_SKIP.test(text)) continue;

      // Skip embedded SQL statements (FP-2 fix)
      if (RE_EXEC_SQL.test(text)) continue;

      // Fast skip if the statement contains no file opcodes or file BIFs
      if (!RE_ANY_FILE_OP.test(text)) continue;

      const upperText = text.toUpperCase();

      for (const op of ALL_OPS) {
        if (!OP_DETECT_MAP.get(op)!.test(text)) continue;

        const justifiesList = OPCODE_JUSTIFIES[op] || [];

        if (BIF_OPS.has(op)) {
          // BIF: check for explicit argument %FOUND(file) first
          let matched = false;
          for (const [format, fileName] of formatToFile) {
            if (!upperText.includes(format)) continue;
            if (getPreciseRegex(op, format).test(text)) {
              const info = files.get(fileName);
              if (info) {
                for (const j of justifiesList) info.actualUsages.add(j);

                const allowedUsages = ALLOWED_USAGES_BY_OP[op] || [];
                const isAllowed = Array.from(info.declaredUsages).some(decl => allowedUsages.includes(decl));
                if (!isAllowed) {
                  results.push({
                    line: stmt.startLine,
                    column: 0,
                    endColumn: stmt.startLineText.length,
                    message: `REGLA FIL-001: Operación inválida. La instrucción "${op}" no está permitida para el archivo "${fileName}" con USAGE(${Array.from(info.declaredUsages).map(u => '*' + u).join(':')}).`,
                    rule: 'FIL-001',
                    severity
                  });
                }
                matched = true;
              }
            }
          }

          // If no explicit argument matched, check for bare BIF (e.g. %found without parentheses)
          // and resolve to lastOperatedFile (FP-4 fix)
          if (!matched && op !== '%OPEN' && lastOperatedFile) {
            const bareRegex = BARE_BIF_REGEX_MAP.get(op);
            if (bareRegex && bareRegex.test(text)) {
              const info = files.get(lastOperatedFile);
              if (info) {
                for (const j of justifiesList) info.actualUsages.add(j);
              }
            }
          }
        } else {
          // Positional opcode: check for direct operand association
          for (const [format, fileName] of formatToFile) {
            if (!upperText.includes(format)) continue;
            if (getPreciseRegex(op, format).test(text)) {
              const info = files.get(fileName);
              if (info) {
                for (const j of justifiesList) info.actualUsages.add(j);
                lastOperatedFile = fileName; // Track for bare BIF resolution

                const allowedUsages = ALLOWED_USAGES_BY_OP[op] || [];
                const isAllowed = Array.from(info.declaredUsages).some(decl => allowedUsages.includes(decl));
                if (!isAllowed) {
                  results.push({
                    line: stmt.startLine,
                    column: 0,
                    endColumn: stmt.startLineText.length,
                    message: `REGLA FIL-001: Operación inválida. La instrucción "${op}" no está permitida para el archivo "${fileName}" con USAGE(${Array.from(info.declaredUsages).map(u => '*' + u).join(':')}).`,
                    rule: 'FIL-001',
                    severity
                  });
                }
              }
            }
          }
        }
      }
    }

    // Validation of unused privileges (Over-privilege)
    for (const [fileName, info] of files) {
      for (const declared of info.declaredUsages) {
        if (!info.actualUsages.has(declared)) {
          results.push({
            line: info.line,
            column: 0,
            endColumn: info.name.length + 6,
            message: `REGLA FIL-001: El archivo "${fileName}" está declarado con USAGE(*${declared}) pero no se encontró ninguna instrucción que justifique esa definición.`,
            rule: 'FIL-001',
            severity
          });
        }
      }
    }

    return results;
  }
};
