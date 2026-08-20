import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

function escapeRegExp(string: string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const unusedDefinitionsRule: Rule = {
  name: 'DEF-001',
  configKey: 'rules.unusedDefinitions',
  fileScope: true,
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = ''): LintResult[] {
    const results: LintResult[] = [];
    if (filename.toLowerCase().endsWith('.txt')) {
      return results;
    }

    const severity = getSeverity(config.get<string>('severity.unusedDefinitions', 'information'));

    interface DefinitionInfo {
      name: string;
      type: string;
      line: number;
      column: number;
      isUsed: boolean;
    }

    const definitions = new Map<string, DefinitionInfo>();

    // Collect all definitions
    const dclRegex = /\bDCL-(S|C|PR|DS)\s+([a-zA-Z0-9_@#$]+)/i;

    for (const line of lines) {
      if (line.isComment) continue;

      const match = line.text.match(dclRegex);
      if (match) {
        const type = match[1].toUpperCase();
        const name = match[2].toUpperCase();

        const column = line.text.toUpperCase().indexOf(name);

        definitions.set(name, {
          name: match[2],
          type,
          line: line.index,
          column: column !== -1 ? column : 0,
          isUsed: false
        });
      }
    }

    if (definitions.size === 0) return results;

    // Pre-compile regex for each definition (once, not per-line)
    const defRegexMap = new Map<string, { usage: RegExp, decl: RegExp }>();
    for (const [name, info] of definitions) {
      const escapedName = escapeRegExp(name);
      defRegexMap.set(name, {
        usage: new RegExp(`(?:^|[^a-zA-Z0-9_@#$])${escapedName}(?:[^a-zA-Z0-9_@#$]|$)`),
        decl: new RegExp(`DCL-${info.type}\\s+${escapedName}`)
      });
    }

    // Scan for usages
    for (const line of lines) {
      if (line.isComment) continue;

      let codeText = line.text.split('//')[0].split('/*')[0];
      const upperText = codeText.toUpperCase();

      for (const [name, info] of definitions) {
        if (info.isUsed) continue;

        const { usage: regex, decl: declRegex } = defRegexMap.get(name)!;

        if (line.index === info.line) {
          // Replace the declaration part with spaces to only match other usages in the same line
          const textWithoutDecl = upperText.replace(declRegex, '');

          if (regex.test(textWithoutDecl)) {
            info.isUsed = true;
          }
        } else {
          if (regex.test(upperText)) {
            info.isUsed = true;
          }
        }
      }
    }

    // Report unused
    for (const [_name, info] of definitions) {
      if (!info.isUsed) {
        let typeName = 'La definición';
        if (info.type === 'S') typeName = 'La variable';
        else if (info.type === 'C') typeName = 'La constante';
        else if (info.type === 'PR') typeName = 'El prototipo';
        else if (info.type === 'DS') typeName = 'La estructura de datos';

        results.push({
          line: info.line,
          column: info.column,
          endColumn: info.column + info.name.length,
          message: `REGLA DEF-001: ${typeName} "${info.name}" está definida pero no se usa en el programa.`,
          rule: 'DEF-001',
          severity
        });
      }
    }

    return results;
  }
};
