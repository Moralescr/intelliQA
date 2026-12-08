import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity, stripInlineComment } from '../helpers';

const RE_BEGSR = /\bBEGSR\s+([a-zA-Z0-9_@#$*]+)/i;
const RE_EXSR = /\bEXSR\s+([a-zA-Z0-9_@#$*]+)/i;
const RE_INFSR = /\bINFSR\s*\(\s*([a-zA-Z0-9_@#$*]+)\s*\)/gi;

export const unusedSubroutinesRule: Rule = {
  name: 'SUB-001',
  configKey: 'rules.unusedSubroutines',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration): LintResult[] {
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
    for (const line of lines) {
      if (line.isComment) continue;

      // Strip comments to avoid matching inside inline comments
      const codeText = stripInlineComment(line.text);

      const match = codeText.match(RE_BEGSR);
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

    // Scan for usages (EXSR and DCL-F INFSR)
    for (const line of lines) {
      if (line.isComment) continue;

      // Strip comments to avoid matching inside inline comments
      const codeText = stripInlineComment(line.text);

      const match = codeText.match(RE_EXSR);
      if (match) {
        const name = match[1].toUpperCase();
        const info = subroutines.get(name);
        if (info) {
          info.isUsed = true;
        }
      }

      let infsrMatch: RegExpExecArray | null;
      RE_INFSR.lastIndex = 0;
      while ((infsrMatch = RE_INFSR.exec(codeText)) !== null) {
        const name = infsrMatch[1].toUpperCase();
        const info = subroutines.get(name);
        if (info) {
          info.isUsed = true;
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
