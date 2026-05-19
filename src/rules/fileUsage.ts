import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

/**
 * Rule FIL-001: Validates that files declared with USAGE(*INPUT/*UPDATE/*OUTPUT/*DELETE)
 * are actually used for those operations in the code.
 */
export const fileUsageRule: Rule = {
  name: 'FIL-001',
  configKey: 'rules.fileUsage',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration): LintResult[] {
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

    // Identify DCL-F declarations
    for (const line of lines) {
      if (line.isComment) continue;

      const dclfMatch = line.text.match(/^\s*DCL-F\s+(\w+)/i);
      if (dclfMatch) {
        // Skip PRTF (Printer) and DSPF (Workstation) definitions
        if (/\b(?:PRINTER|WORKSTN)\b/i.test(line.text)) {
          continue;
        }

        const fileName = dclfMatch[1].toUpperCase();
        const declaredUsages = new Set<string>();
        const recordFormats = new Set<string>();

        // Extract USAGE (e.g.: USAGE(*INPUT:*UPDATE))
        const usageMatch = line.text.match(/USAGE\s*\(\s*([^)]+)\s*\)/i);
        if (usageMatch) {
          const parts = usageMatch[1].split(':');
          parts.forEach(p => {
            const usage = p.trim().toUpperCase().replace('*', '');
            if (usage) declaredUsages.add(usage);
          });
        } else {
          declaredUsages.add('INPUT'); // RPG default
        }

        // Extract RENAME (if any) to track the record format
        const renameMatch = line.text.match(/RENAME\s*\(\s*(\w+)\s*:\s*(\w+)\s*\)/i);
        if (renameMatch) {
          const newName = renameMatch[2].toUpperCase();
          recordFormats.add(newName);
          formatToFile.set(newName, fileName);
        } else {
          // If no rename, we assume the file name can be used in opcodes (common in simple programs)
          // Additionally, a very common RPG convention is that the record format is 'R' + fileName.
          recordFormats.add(fileName);
          formatToFile.set(fileName, fileName);

          const conventionalFormat = `R${fileName}`;
          recordFormats.add(conventionalFormat);
          formatToFile.set(conventionalFormat, fileName);
        }

        files.set(fileName, {
          name: fileName,
          recordFormats,
          declaredUsages,
          line: line.index,
          actualUsages: new Set<string>()
        });
      }
    }

    if (files.size === 0) return results;

    // Scan for usage in the code based on the provided table
    // Maps operations to the usages that justify them
    const opcodes = [
      { ops: ['READ', 'READE', 'READP', 'READPE', 'CHAIN', 'SETLL', 'SETGT', 'EXFMT'], justifies: 'INPUT' },
      { ops: ['WRITE', 'EXFMT'], justifies: 'OUTPUT' },
      { ops: ['UPDATE'], justifies: 'UPDATE' },
      { ops: ['DELETE'], justifies: 'DELETE' }
    ];

    // Maps operations to the usages that ALLOW them 
    const allowedUsagesByOp: Record<string, string[]> = {
      'READ': ['INPUT', 'UPDATE', 'DELETE'],
      'READE': ['INPUT', 'UPDATE', 'DELETE'],
      'READP': ['INPUT', 'UPDATE', 'DELETE'],
      'READPE': ['INPUT', 'UPDATE', 'DELETE'],
      'CHAIN': ['INPUT', 'UPDATE', 'DELETE'],
      'SETLL': ['INPUT', 'UPDATE', 'DELETE'],
      'SETGT': ['INPUT', 'UPDATE', 'DELETE'],
      'WRITE': ['OUTPUT', 'UPDATE'],
      'UPDATE': ['UPDATE'],
      'DELETE': ['DELETE'],
      'EXFMT': ['INPUT', 'OUTPUT', 'UPDATE'] // Display files
    };

    for (const line of lines) {
      if (line.isComment) continue;
      const text = line.upperText;

      // Skip declaration lines to avoid matching USAGE(*UPDATE) or other declarations as operations
      if (/^\s*DCL-/.test(text)) continue;

      for (const { ops, justifies } of opcodes) {
        for (const op of ops) {
          const opRegex = new RegExp(`\\b${op}\\b`);
          if (opRegex.test(text)) {
            // Check if the associated format or file is in the same line
            for (const [format, fileName] of formatToFile) {
              const wordRegex = new RegExp(`\\b${format}\\b`);
              if (wordRegex.test(text)) {
                const info = files.get(fileName);
                if (info) {
                  // 1. Mark that we found an operation that justifies this usage
                  info.actualUsages.add(justifies);

                  // 2. Check if the operation is ILLEGAL according to declared usages
                  const allowedUsages = allowedUsagesByOp[op] || [];
                  const isAllowed = Array.from(info.declaredUsages).some(decl => allowedUsages.includes(decl));

                  if (!isAllowed) {
                    results.push({
                      line: line.index,
                      column: 0,
                      endColumn: text.length,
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
        // Validate all declared options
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
