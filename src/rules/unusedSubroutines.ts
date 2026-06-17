import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

export const unusedSubroutinesRule: Rule = {
  name: 'SUB-001',
  configKey: 'rules.unusedSubroutines',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = ''): LintResult[] {
    const results: LintResult[] = [];
    const severity = getSeverity(config.get<string>('severity.unusedSubroutines', 'information'));

    interface SubroutineInfo {
      name: string;
      line: number;
      column: number;
      isUsed: boolean;
    }

    const subroutines = new Map<string, SubroutineInfo>();

    // Collect all subroutine definitions
    const begsrRegex = /\bBEGSR\s+([a-zA-Z0-9_@#$*]+)/i;

    for (const line of lines) {
      if (line.isComment) continue;

      // Strip comments to avoid matching inside inline comments
      let codeText = line.text.split('//')[0];
      if (filename.toLowerCase().endsWith('.clle')) {
        codeText = codeText.split('/*')[0];
      }

      const match = codeText.match(begsrRegex);
      if (match) {
        const name = match[1].toUpperCase();
        const column = line.text.toUpperCase().indexOf(name);

        subroutines.set(name, {
          name: match[1],
          line: line.index,
          column: column !== -1 ? column : 0,
          isUsed: false
        });
      }
    }

    if (subroutines.size === 0) return results;

    // Scan for usages
    const exsrRegex = /\bEXSR\s+([a-zA-Z0-9_@#$*]+)/i;

    for (const line of lines) {
      if (line.isComment) continue;

      // Strip comments to avoid matching inside inline comments
      let codeText = line.text.split('//')[0];
      if (filename.toLowerCase().endsWith('.clle')) {
        codeText = codeText.split('/*')[0];
      }

      const match = codeText.match(exsrRegex);
      if (match) {
        const name = match[1].toUpperCase();
        if (subroutines.has(name)) {
          subroutines.get(name)!.isUsed = true;
        }
      }
    }

    // Report unused
    for (const [name, info] of subroutines) {
      // Ignore special built-in subroutines that are called automatically
      if (!info.isUsed && name !== '*INZSR' && name !== '*PSSR') {
        results.push({
          line: info.line,
          column: info.column,
          endColumn: info.column + info.name.length,
          message: `REGLA SUB-001: La subrutina "${info.name}" está definida pero no se usa en el programa.`,
          rule: 'SUB-001',
          severity
        });
      }
    }

    return results;
  }
};
