import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity } from '../helpers';
import { parseDataStructures, DsInfo, identRegex, escapeRegExp } from '../dsParser';

export const unusedDefinitionsRule: Rule = {
  name: 'DEF-001',
  configKey: 'rules.unusedDefinitions',
  fileScope: true,
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = '', cachedStatements?: Statement[]): LintResult[] {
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

    // Data structures: subfields, QUALIFIED and external information
    const dsMap = new Map<string, DsInfo>();
    if ([...definitions.values()].some(d => d.type === 'DS')) {
      for (const ds of parseDataStructures(lines, cachedStatements)) {
        if (ds.upperName && !dsMap.has(ds.upperName)) {
          dsMap.set(ds.upperName, ds);
        }
      }
    }

    // Pre-compile regex for each definition (once, not per-line)
    const defRegexMap = new Map<string, { usage: RegExp, decl: RegExp, subfields: RegExp[], ds?: DsInfo }>();
    for (const [name, info] of definitions) {
      const escapedName = escapeRegExp(name);
      const ds = info.type === 'DS' ? dsMap.get(name) : undefined;

      // External DS (EXTNAME / LIKEREC / EXT): subfields come from the file, always treated as used
      if (ds?.isExternal) {
        info.isUsed = true;
      }

      // Non-qualified DS: subfields are referenced directly by name
      const subfields = ds && !ds.isQualified
        ? ds.subfields.map(sf => identRegex(sf.upperName))
        : [];

      defRegexMap.set(name, {
        usage: identRegex(name),
        decl: new RegExp(`DCL-${info.type}\\s+${escapedName}`),
        subfields,
        ds
      });
    }

    // Scan for usages
    for (const line of lines) {
      if (line.isComment) continue;

      let codeText = line.text.split('//')[0].split('/*')[0];
      const upperText = codeText.toUpperCase();

      for (const [name, info] of definitions) {
        if (info.isUsed) continue;

        const { usage: regex, decl: declRegex, subfields, ds } = defRegexMap.get(name)!;

        if (ds) {
          // Lines of the DS's own declaration block do not count as usage of the DS
          if (line.index >= ds.startLine && line.index <= ds.endLine) {
            continue;
          }
          if (regex.test(upperText) || subfields.some(sf => sf.test(upperText))) {
            info.isUsed = true;
          }
          continue;
        }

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
