import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, isCopybook, stripInlineComment, maskStrings } from '../helpers';
import { parseDataStructures, DsInfo, IDENT_CHARS, escapeRegExp } from '../dsParser';

const RE_IDENT_TOKENS = new RegExp(`[${IDENT_CHARS}]+`, 'g');
const PAREN_L1 = `\\([^()]*\\)`;
const PAREN_L2 = `\\((?:[^()]|${PAREN_L1})*\\)`;
const PAREN_GROUP = `\\((?:[^()]|${PAREN_L2})*\\)`;

/**
 * Rule DEF-002: Reports subfields of a data structure that are never used.
 *
 * To avoid unsafe suggestions (subfields often define the layout of the DS),
 * subfields are only reported when:
 *  - The DS is used (otherwise DEF-001 already reports it).
 *  - The DS is never used as a whole (READ/FETCH INTO/parameters/CLEAR/%SIZE/LIKEDS...),
 *    because then all subfields are used implicitly.
 *  - The DS is not external (EXTNAME/LIKEREC/EXT), LIKEDS, TEMPLATE, unnamed (*N),
 *    or system/memory-defined (PSDS, INFDS, DTAARA, EXPORT, IMPORT, BASED).
 *  - The subfield is not a filler (*N) and is not the target of another subfield's OVERLAY.
 */
export const unusedSubfieldsRule: Rule = {
  name: 'DEF-002',
  configKey: 'rules.unusedSubfields',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = '', cachedStatements?: Statement[]): LintResult[] {
    const results: LintResult[] = [];

    if (filename.toLowerCase().endsWith('.txt') || isCopybook(filename)) {
      return results;
    }

    const severity = getSeverity(config.get<string>('severity.unusedSubfields', 'information'));

    const candidates = parseDataStructures(lines, cachedStatements).filter(ds =>
      ds.upperName &&
      !ds.isExternal &&
      !ds.isLikeDs &&
      !ds.isTemplate &&
      !ds.isSystem &&
      ds.subfields.length > 0
    );

    if (candidates.length === 0) return results;

    const codeLines = lines
      .filter(l => !l.isComment)
      .map(l => {
        const upper = maskStrings(stripInlineComment(l.text)).toUpperCase();
        const matches = upper.match(RE_IDENT_TOKENS);
        return {
          index: l.index,
          upper,
          tokens: matches ? new Set(matches) : new Set<string>()
        };
      });

    for (const ds of candidates) {
      results.push(...checkDataStructure(ds, codeLines, severity));
    }

    return results;
  }
};

function checkDataStructure(
  ds: DsInfo,
  codeLines: { index: number; upper: string; tokens: Set<string> }[],
  severity: vscode.DiagnosticSeverity
): LintResult[] {
  const escName = escapeRegExp(ds.upperName);
  const used = new Set<string>();
  let usedWhole = false;

  // Qualified access: DS.SUB or DS(i).SUB or DS(%int(i)).SUB
  const qualifiedRe = new RegExp(
    `(?:^|[^${IDENT_CHARS}])${escName}\\s*(?:${PAREN_GROUP})?\\s*\\.\\s*([${IDENT_CHARS}]+)`,
    'g'
  );
  // Whole usage: DS name not followed by "." (optionally after an index with nested parens)
  const wholeRe = new RegExp(
    `(?:^|[^${IDENT_CHARS}])${escName}(?:\\s*${PAREN_GROUP})?(?!\\s*[.(${IDENT_CHARS}])`
  );

  for (const { index, upper, tokens } of codeLines) {
    const insideBlock = index >= ds.startLine && index <= ds.endLine;

    if (!insideBlock && tokens.has(ds.upperName)) {
      if (ds.isQualified) {
        let m: RegExpExecArray | null;
        qualifiedRe.lastIndex = 0;
        while ((m = qualifiedRe.exec(upper)) !== null) {
          used.add(m[1]);
        }
      }
      if (wholeRe.test(upper)) {
        usedWhole = true;
        break;
      }
    }

    if (!ds.isQualified) {
      for (const sf of ds.subfields) {
        if (used.has(sf.upperName)) continue;
        // A subfield's own declaration does not count as usage
        if (index >= sf.startLine && index <= sf.endLine) continue;
        if (tokens.has(sf.upperName)) {
          used.add(sf.upperName);
        }
      }
    }
  }

  // DS used as a whole: every subfield is used implicitly
  if (usedWhole) return [];

  // DS not used at all: DEF-001 already reports it
  if (used.size === 0) return [];

  // Subfields that are the base of another subfield's OVERLAY define the layout
  const overlayTargets = new Set(
    ds.subfields.map(sf => sf.overlayTarget).filter((t): t is string => !!t)
  );

  const results: LintResult[] = [];
  for (const sf of ds.subfields) {
    if (used.has(sf.upperName) || overlayTargets.has(sf.upperName)) continue;

    results.push({
      line: sf.line,
      column: sf.column,
      endColumn: sf.column + sf.name.length,
      message: `REGLA DEF-002: El subcampo "${sf.name}" de la estructura de datos "${ds.name}" no se usa en el programa. Verifique si es requerido por la estructura (posición/longitud) antes de eliminarlo.`,
      rule: 'DEF-002',
      severity
    });
  }

  return results;
}
