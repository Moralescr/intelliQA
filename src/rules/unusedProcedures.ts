import * as vscode from 'vscode';
import * as path from 'path';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

function escapeRegExp(string: string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const unusedProceduresRule: Rule = {
  name: 'PRC-001',
  configKey: 'rules.unusedProcedures',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = ''): LintResult[] {
    const results: LintResult[] = [];
    if (filename.toLowerCase().endsWith('.txt')) {
      return results;
    }

    const severity = getSeverity(config.get<string>('severity.unusedProcedures', 'information'));

    interface ProcInfo {
      name: string;
      rawName: string;
      line: number;
      column: number;
      hasExport: boolean;
      isUsed: boolean;
    }

    const procedures = new Map<string, ProcInfo>();
    const dclProcRegex = /\bDCL-PROC\s+([a-zA-Z0-9_@#$]+)/i;

    // Determine if the member/file name starts with AM or AW (case-insensitive)
    const baseName = filename ? path.basename(filename).toUpperCase() : '';
    const isExportableModuleFile = baseName.startsWith('AM') || baseName.startsWith('AW');

    for (const line of lines) {
      if (line.isComment) continue;

      let codeText = line.text.split('//')[0];
      if (filename.toLowerCase().endsWith('.clle')) {
        codeText = codeText.split('/*')[0];
      }

      const match = codeText.match(dclProcRegex);
      if (match) {
        const rawName = match[1];
        const name = rawName.toUpperCase();
        const column = line.text.toUpperCase().indexOf(name);
        const hasExport = /\bEXPORT\b/i.test(codeText);

        procedures.set(name, {
          name,
          rawName,
          line: line.index,
          column: column !== -1 ? column : 0,
          hasExport,
          isUsed: isExportableModuleFile && hasExport
        });
      }
    }

    if (procedures.size === 0) return results;

    // Scan for procedure usages across the document
    for (const line of lines) {
      if (line.isComment) continue;

      let codeText = line.text.split('//')[0];
      if (filename.toLowerCase().endsWith('.clle')) {
        codeText = codeText.split('/*')[0];
      }
      const upperText = codeText.toUpperCase();

      for (const [name, info] of procedures) {
        if (info.isUsed) continue;

        const escapedName = escapeRegExp(name);
        const regex = new RegExp(`(?:^|[^a-zA-Z0-9_@#$])${escapedName}(?:[^a-zA-Z0-9_@#$]|$)`);

        if (line.index === info.line) {
          // On the DCL-PROC declaration line, remove DCL-PROC <name>
          const declRegex = new RegExp(`\\bDCL-PROC\\s+${escapedName}\\b`, 'i');
          const textWithoutDecl = upperText.replace(declRegex, '');
          if (regex.test(textWithoutDecl)) {
            info.isUsed = true;
          }
        } else {
          // On other lines, ignore END-PROC / END-DCL statements matching the procedure name
          const isEndProcLine = new RegExp(`\\b(END-PROC|END-DCL)\\s+${escapedName}\\b`, 'i').test(upperText);
          if (!isEndProcLine && regex.test(upperText)) {
            info.isUsed = true;
          }
        }
      }
    }

    // Report unused procedures
    for (const [_name, info] of procedures) {
      if (!info.isUsed) {
        results.push({
          line: info.line,
          column: info.column,
          endColumn: info.column + info.rawName.length,
          message: `REGLA PRC-001: El procedimiento "${info.rawName}" está definido pero no se usa en el programa.`,
          rule: 'PRC-001',
          severity
        });
      }
    }

    return results;
  }
};
