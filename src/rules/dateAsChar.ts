import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

const dclPattern = /^\s*DCL-S\s+(\w+)\s+(CHAR|VARCHAR|VARYING)\s*\(\s*(\d+)\s*\)/i;
const dateConversionPattern = /%(?:DATE|TIME|TIMESTAMP)\s*\(\s*([a-zA-Z0-9_#$@]+)/gi;

interface DeclaredCharVar {
  name: string;
  type: string;
  length: number;
  lineMetadata: LineMetadata;
  match: RegExpMatchArray;
}

export const dateAsCharRule: Rule = {
  name: 'DATE-001',
  configKey: 'rules.dateAsChar',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    const severity = getSeverity(config.get<string>('severity.dateAsChar', 'warning'));

    const charVars = new Map<string, DeclaredCharVar>();

    // Find DCL-S CHAR/VARCHAR/VARYING
    for (const line of lines) {
      if (line.isComment) continue;

      const match = line.text.match(dclPattern);
      if (match) {
        const varName = match[1].toLowerCase();
        const type = match[2];
        const length = parseInt(match[3], 10);

        charVars.set(varName, {
          name: match[1],
          type,
          length,
          lineMetadata: line,
          match
        });
      }
    }

    // Find %DATE, %TIME o %TIMESTAMP
    const varsUsedAsDate = new Set<string>();

    for (const line of lines) {
      if (line.isComment) continue;

      let match;
      dateConversionPattern.lastIndex = 0;
      while ((match = dateConversionPattern.exec(line.text)) !== null) {
        const varName = match[1].toLowerCase();
        varsUsedAsDate.add(varName);
      }
    }
    for (const varName of varsUsedAsDate) {
      const decl = charVars.get(varName);
      if (decl) {
        const col = decl.lineMetadata.upperText.indexOf(decl.type.toUpperCase());
        results.push({
          line: decl.lineMetadata.index,
          column: col,
          endColumn: col + decl.type.length + decl.match[3].length + 3,
          message: `REGLA DATE-001: La variable "${decl.name}" es usada en conversiones de fecha, pero está declarada como ${decl.type.toUpperCase()}(${decl.length}). Use DATE, TIME o TIMESTAMP en su lugar.`,
          rule: 'DATE-001',
          severity,
          fix: {
            label: 'Cambiar a DATE',
            replacement: 'DATE',
            startCol: col,
            endCol: col + decl.type.length + decl.match[3].length + 3
          }
        });
      }
    }

    return results;
  }
};
