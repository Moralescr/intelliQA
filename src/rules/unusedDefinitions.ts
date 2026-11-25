import * as vscode from 'vscode';
import * as path from 'path';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, stripInlineComment, maskStrings, parseStatements, isCopybook } from '../helpers';
import { parseDataStructures, DsInfo, IDENT_CHARS } from '../dsParser';

const RE_DCL = /^\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?DCL-(S|C|PR|DS)\s+([a-zA-Z0-9_@#$]+)([\s\S]*)/i;
const RE_DECL_HEADER = /^\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?DCL-(?:S|C|PR|DS)\s+[A-Z0-9_@#$]+/i;
const RE_TEMPLATE = /(?<![A-Z0-9_@#$])TEMPLATE(?![A-Z0-9_@#$])/i;
const RE_PSDS = /(?<![A-Z0-9_@#$])PSDS(?![A-Z0-9_@#$])/i;
const RE_EXPORT = /(?<![A-Z0-9_@#$])EXPORT(?![A-Z0-9_@#$])/i;
const RE_IDENT_TOKENS = new RegExp(`[${IDENT_CHARS}]+`, 'g');

export const unusedDefinitionsRule: Rule = {
  name: 'DEF-001',
  configKey: 'rules.unusedDefinitions',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = '', cachedStatements?: Statement[]): LintResult[] {
    const results: LintResult[] = [];
    if (filename.toLowerCase().endsWith('.txt') || isCopybook(filename)) {
      return results;
    }

    const severity = getSeverity(config.get<string>('severity.unusedDefinitions', 'information'));
    const baseName = filename ? path.basename(filename).toUpperCase() : '';
    const isExportableModuleFile = baseName.startsWith('AM') || baseName.startsWith('AW');

    interface DefinitionInfo {
      name: string;
      type: string;
      line: number;
      column: number;
      isUsed: boolean;
    }

    const definitions = new Map<string, DefinitionInfo>();
    const statements = cachedStatements || parseStatements(lines);

    // Collect all declarations from clean, string-masked statements (ignoring inline comments and strings)
    for (const stmt of statements) {
      const maskedText = maskStrings(stmt.text);
      const match = maskedText.match(RE_DCL);
      if (match) {
        const type = match[1].toUpperCase();
        const rawNameMatch = maskStrings(stripInlineComment(stmt.startLineText)).match(/\bDCL-(?:S|C|PR|DS)\s+([a-zA-Z0-9_@#$]+)/i);
        const rawName = rawNameMatch ? rawNameMatch[1] : match[2];
        const name = rawName.toUpperCase();
        const restOfDecl = match[3] || '';

        const column = stmt.startLineText.toUpperCase().indexOf(name);
        const isExempt =
          RE_TEMPLATE.test(restOfDecl) ||
          RE_PSDS.test(restOfDecl) ||
          (isExportableModuleFile && RE_EXPORT.test(restOfDecl));

        definitions.set(name, {
          name: rawName,
          type,
          line: stmt.startLine,
          column: column !== -1 ? column : 0,
          isUsed: isExempt
        });
      }
    }

    if (definitions.size === 0) return results;

    // Data structures: subfields, QUALIFIED and external information
    const dsMap = new Map<string, DsInfo>();
    for (const [, d] of definitions) {
      if (d.type === 'DS') {
        for (const ds of parseDataStructures(lines, statements)) {
          if (ds.upperName && !dsMap.has(ds.upperName)) {
            dsMap.set(ds.upperName, ds);
          }
        }
        break;
      }
    }

    // Map non-qualified DS subfield names -> parent DS DefinitionInfo(s) for O(1) lookup
    const subfieldToDsDefs = new Map<string, { info: DefinitionInfo; ds: DsInfo }[]>();
    for (const [name, info] of definitions) {
      const ds = info.type === 'DS' ? dsMap.get(name) : undefined;
      if (ds?.isExternal || ds?.isTemplate) {
        info.isUsed = true;
        continue;
      }
      if (ds && !ds.isQualified) {
        for (const sf of ds.subfields) {
          let list = subfieldToDsDefs.get(sf.upperName);
          if (!list) {
            list = [];
            subfieldToDsDefs.set(sf.upperName, list);
          }
          list.push({ info, ds });
        }
      }
    }

    // Scan for usages in O(lines) via single-pass identifier tokenization per line
    for (const line of lines) {
      if (line.isComment) continue;

      const upperText = maskStrings(stripInlineComment(line.text)).toUpperCase();
      const tokens = upperText.match(RE_IDENT_TOKENS);
      if (!tokens) continue;

      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];

        const info = definitions.get(tok);
        if (info && !info.isUsed) {
          const ds = info.type === 'DS' ? dsMap.get(tok) : undefined;
          if (ds) {
            if (line.index < ds.startLine || line.index > ds.endLine) {
              info.isUsed = true;
            }
          } else if (line.index === info.line) {
            const remainingTokens = upperText.replace(RE_DECL_HEADER, '').match(RE_IDENT_TOKENS);
            if (remainingTokens && remainingTokens.includes(tok)) {
              info.isUsed = true;
            }
          } else {
            info.isUsed = true;
          }
        }

        const parentDsList = subfieldToDsDefs.get(tok);
        if (parentDsList) {
          for (const { info: dsDef, ds } of parentDsList) {
            if (!dsDef.isUsed && (line.index < ds.startLine || line.index > ds.endLine)) {
              dsDef.isUsed = true;
            }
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
