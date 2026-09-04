import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements } from '../helpers';

/**
 * Rule FIL-001: Validates that files declared with USAGE(*INPUT/*UPDATE/*OUTPUT/*DELETE)
 * are actually used for those operations in the code.
 */
export const fileUsageRule: Rule = {
  name: 'FIL-001',
  configKey: 'rules.fileUsage',
  fileScope: true,
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = '', cachedStatements?: Statement[]): LintResult[] {
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, _filename: string = '', cachedStatements?: Statement[]): LintResult[] {
    const results: LintResult[] = [];
    const severity = getSeverity(config.get<string>('severity.fileUsage', 'warning'));

    interface FileInfo {
      name: string;
      recordFormats: Set<string>;
      declaredUsages: Set<string>;
      line: number;
      actualUsages: Set<string>;
    }

    const files = new Map<string, FileInfo>();
    const formatToFile = new Map<string, string>(); // Maps record formats to file names

    // Use cached statements if available, otherwise parse
    const statements = cachedStatements || parseStatements(lines);

    // Identify DCL-F declarations
    for (const stmt of statements) {
      const dclfMatch = stmt.text.match(/\bDCL-F\s+(\w+)/i);
      if (dclfMatch) {
        // Skip PRTF (Printer) and DSPF (Workstation) definitions
        if (/\b(?:PRINTER|WORKSTN)\b/i.test(stmt.text)) {
          continue;
        }

        const fileName = dclfMatch[1].toUpperCase();
        const declaredUsages = new Set<string>();
        const recordFormats = new Set<string>();

        // Extract USAGE (e.g.: USAGE(*INPUT:*UPDATE))
        const usageMatch = stmt.text.match(/USAGE\s*\(\s*([^)]+)\s*\)/i);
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
        const renameMatches = stmt.text.matchAll(/RENAME\s*\(\s*(\w+)\s*:\s*(\w+)\s*\)/gi);
        let hasRename = false;
        for (const rMatch of renameMatches) {
          hasRename = true;
          const newName = rMatch[2].toUpperCase();
          recordFormats.add(newName);
          formatToFile.set(newName, fileName);
        }

        if (hasRename) {
          recordFormats.add(fileName);
          formatToFile.set(fileName, fileName);
        }

        if (!hasRename) {
          // If no rename, we assume the file name can be used in opcodes
          recordFormats.add(fileName);
          formatToFile.set(fileName, fileName);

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
        }

        files.set(fileName, {
          name: fileName,
          recordFormats,
          declaredUsages,
          line: stmt.startLine,
          actualUsages: new Set<string>()
        });
      }
    }

    if (files.size === 0) return results;

    // Scan for usage in the code based on the statements
    const opcodes = [
      { ops: ['READ', 'READE', 'READP', 'READPE', 'CHAIN', 'SETLL', 'SETGT', 'EXFMT', '%EQUAL', '%FOUND', '%EOF', '%OPEN'], justifies: 'INPUT' },
      { ops: ['WRITE', 'EXFMT'], justifies: 'OUTPUT' },
      { ops: ['UPDATE'], justifies: 'UPDATE' },
      { ops: ['DELETE'], justifies: 'DELETE' }
    ];

    const allowedUsagesByOp: Record<string, string[]> = {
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

    // Pre-compile opcode regex (built once, not per-statement)
    const opRegexMap = new Map<string, RegExp>();
    for (const { ops } of opcodes) {
      for (const op of ops) {
        if (!opRegexMap.has(op)) {
          const isBif = op.startsWith('%');
          opRegexMap.set(op, isBif
            ? new RegExp(`%${op.slice(1)}\\b`, 'i')
            : new RegExp(`(?:^\\s*|;\\s*)\\b${op}\\b`, 'i'));
        }
      }
    }

    // Pre-compile format/file word regex (built once, not per-statement)
    const formatRegexMap = new Map<string, RegExp>();
    for (const [format] of formatToFile) {
      formatRegexMap.set(format, new RegExp(`\\b${format}\\b`));
    }

    const dclSkipRegex = /\bDCL-/;

    for (const stmt of statements) {
      const text = stmt.text;

      // Skip declaration statements
      if (dclSkipRegex.test(text)) continue;

      for (const { ops, justifies } of opcodes) {
        for (const op of ops) {
          if (opRegexMap.get(op)!.test(text)) {
            // Check if the associated format or file is in the same statement
            for (const [format, fileName] of formatToFile) {
              if (formatRegexMap.get(format)!.test(text)) {
                const info = files.get(fileName);
                if (info) {
                  // 1. Mark that we found an operation that justifies this usage
                  info.actualUsages.add(justifies);

                  // 2. Check if the operation is ILLEGAL according to declared usages
                  const allowedUsages = allowedUsagesByOp[op] || [];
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
