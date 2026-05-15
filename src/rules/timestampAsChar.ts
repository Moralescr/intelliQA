import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

const dclPattern = /^\s*DCL-S\s+(\w+)\s+(CHAR|VARCHAR|VARYING)\s*\(\s*(\d+)\s*\)/i;
const timeConversionPattern = /%(TIME|TIMESTAMP)\s*\(\s*([a-zA-Z0-9_#$@]+)/gi;

interface DeclaredCharVar {
  name: string;
  type: string;
  length: number;
  lineMetadata: LineMetadata;
  match: RegExpMatchArray;
}

export const timestampAsCharRule: Rule = {
  name: 'DATE-002',
  configKey: 'rules.timestampAsChar',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    const severity = getSeverity(config.get<string>('severity.timestampAsChar', 'error'));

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

    // Find %TIME or %TIMESTAMP
    const varsUsedAsMap = new Map<string, string>();

    for (const line of lines) {
      if (line.isComment) continue;

      let match;
      timeConversionPattern.lastIndex = 0;
      while ((match = timeConversionPattern.exec(line.text)) !== null) {
        const targetType = match[1].toUpperCase();
        const varName = match[2].toLowerCase();
        varsUsedAsMap.set(varName, targetType);
      }
    }

    for (const [varName, targetType] of varsUsedAsMap.entries()) {
      const decl = charVars.get(varName);
      if (decl) {
        const col = decl.lineMetadata.upperText.indexOf(decl.type.toUpperCase());
        results.push({
          line: decl.lineMetadata.index,
          column: col,
          endColumn: col + decl.type.length + decl.match[3].length + 3,
          message: `REGLA DATE-002: La variable "${decl.name}" es usada en conversiones con %${targetType}, pero está declarada como ${decl.type.toUpperCase()}(${decl.length}). Use ${targetType} en su lugar.`,
          rule: 'DATE-002',
          severity,
          fix: {
            label: `Cambiar a ${targetType}`,
            replacement: targetType,
            startCol: col,
            endCol: col + decl.type.length + decl.match[3].length + 3
          }
        });
      }
    }

    return results;
  }
};
