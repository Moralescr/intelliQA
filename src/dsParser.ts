import { LineMetadata, Statement } from './types';
import { parseStatements, stripInlineComment } from './helpers';

/**
 * Shared parser for free-format data structures (DCL-DS ... END-DS).
 * Used by DEF-001 (unusedDefinitions) and DEF-002 (unusedSubfields).
 */

export const IDENT_CHARS = 'A-Z0-9_@#$';
const IDENT = '[A-Za-z_@#$][A-Za-z0-9_@#$]*';

export interface DsSubfield {
  name: string;
  upperName: string;
  line: number;
  column: number;
  /** First and last line of the subfield declaration statement */
  startLine: number;
  endLine: number;
  /** Upper-case name of the subfield referenced by OVERLAY(...), if any */
  overlayTarget?: string;
}

export interface DsInfo {
  /** Empty string for unnamed DS (DCL-DS *N) */
  name: string;
  upperName: string;
  line: number;
  column: number;
  /** First line of DCL-DS and last line of END-DS (or header end for one-line DS) */
  startLine: number;
  endLine: number;
  isQualified: boolean;
  isLikeDs: boolean;
  /** EXTNAME / LIKEREC / EXT: subfields come from an external file */
  isExternal: boolean;
  isTemplate: boolean;
  /** PSDS, INFDS, DTAARA, EXPORT, IMPORT or BASED: layout is defined by the system/memory */
  isSystem: boolean;
  subfields: DsSubfield[];
}

export function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a regex that matches an upper-case identifier with identifier boundaries.
 */
export function identRegex(upperName: string): RegExp {
  return new RegExp(`(?:^|[^${IDENT_CHARS}])${escapeRegExp(upperName)}(?:[^${IDENT_CHARS}]|$)`);
}

/**
 * Removes inline comments and returns the upper-case code part of a line.
 */
export function codeUpper(line: LineMetadata): string {
  return stripInlineComment(line.text).toUpperCase();
}

/**
 * Removes leading change tags (CLxx) or sequence numbers from a statement.
 */
function stripPrefix(text: string): string {
  return text.replace(/^\s*(?:(?:CL\d{2,3}|\d{1,6})\s+)?/i, '').trim();
}

function findColumn(lineText: string, upperName: string): number {
  const match = identRegex(upperName).exec(lineText.toUpperCase());
  if (!match) return 0;
  // The match may include the leading boundary character
  const offset = match[0].toUpperCase().indexOf(upperName);
  return match.index + Math.max(0, offset);
}

const BLOCK_BREAKERS = /^(?:DCL-S|DCL-C|DCL-DS|DCL-PR|DCL-PI|DCL-PROC|END-PROC|DCL-F|BEGSR)\b/;
const RE_INFDS = new RegExp(`\\bINFDS\\s*\\(\\s*(${IDENT})\\s*\\)`, 'gi');
const RE_END_DS = /^END-DS\b/;
const RE_DCL_SUBF = new RegExp(`^DCL-SUBF\\s+(${IDENT})`, 'i');
const RE_BARE_SUBF = new RegExp(`^(${IDENT})(?=[\\s;(]|$)`, 'i');
const RE_OVERLAY = new RegExp(`\\bOVERLAY\\s*\\(\\s*(${IDENT})`, 'i');
const RE_DCL_DS_HEADER = new RegExp(`^DCL-DS\\s+(${IDENT}|\\*N)\\b`, 'i');
const RE_DCL_DS_RAW_HEADER = new RegExp(`^DCL-DS\\s+(${IDENT}|\\*N)`, 'i');

const dsCache = new WeakMap<Statement[], DsInfo[]>();

export function parseDataStructures(lines: LineMetadata[], cachedStatements?: Statement[]): DsInfo[] {
  if (cachedStatements) {
    const cached = dsCache.get(cachedStatements);
    if (cached) {
      return cached;
    }
  }

  const statements = cachedStatements || parseStatements(lines);
  const result: DsInfo[] = [];

  // DS referenced as file information data structures
  const infdsNames = new Set<string>();
  for (const stmt of statements) {
    let m: RegExpExecArray | null;
    RE_INFDS.lastIndex = 0;
    while ((m = RE_INFDS.exec(stmt.text)) !== null) {
      infdsNames.add(m[1].toUpperCase());
    }
  }

  let current: DsInfo | null = null;

  const closeCurrent = (endLine: number) => {
    if (current) {
      current.endLine = Math.max(current.startLine, endLine);
      result.push(current);
      current = null;
    }
  };

  for (const stmt of statements) {
    const upper = stripPrefix(stmt.text);

    if (current) {
      if (RE_END_DS.test(upper)) {
        closeCurrent(stmt.endLine);
        continue;
      }
      if (BLOCK_BREAKERS.test(upper)) {
        // Missing END-DS: close defensively and process this statement normally
        closeCurrent(stmt.startLine - 1);
      } else {
        const ds: DsInfo = current;
        const raw = stripPrefix(stmt.rawText);
        const subMatch = raw.match(RE_DCL_SUBF) || raw.match(RE_BARE_SUBF);
        if (subMatch) {
          const name = subMatch[1];
          const upperName = name.toUpperCase();
          const overlay = upper.match(RE_OVERLAY);
          const overlayTarget = overlay ? overlay[1].toUpperCase() : undefined;
          ds.subfields.push({
            name,
            upperName,
            line: stmt.startLine,
            column: findColumn(stmt.startLineText, upperName),
            startLine: stmt.startLine,
            endLine: stmt.endLine,
            overlayTarget: overlayTarget && overlayTarget !== ds.upperName ? overlayTarget : undefined
          });
        }
        continue;
      }
    }

    const header = upper.match(RE_DCL_DS_HEADER);
    if (!header) continue;

    const rawHeader = stripPrefix(stmt.rawText).match(RE_DCL_DS_RAW_HEADER);
    const isUnnamed = header[1].toUpperCase() === '*N';
    const name = isUnnamed ? '' : (rawHeader ? rawHeader[1] : header[1]);
    const upperName = name.toUpperCase();

    const isLikeDs = /\bLIKEDS\s*\(/.test(upper);
    const isLikeRec = /\bLIKEREC\s*\(/.test(upper);
    const info: DsInfo = {
      name,
      upperName,
      line: stmt.startLine,
      column: isUnnamed ? 0 : findColumn(stmt.startLineText, upperName),
      startLine: stmt.startLine,
      endLine: stmt.endLine,
      isQualified: /\bQUALIFIED\b/.test(upper) || isLikeDs,
      isLikeDs,
      isExternal: /\bEXTNAME\s*\(/.test(upper) || isLikeRec || /\bEXT\b/.test(upper),
      isTemplate: /\bTEMPLATE\b/.test(upper),
      isSystem: /\bPSDS\b/.test(upper) ||
        /\bDTAARA\b/.test(upper) ||
        /\bEXPORT\b/.test(upper) ||
        /\bIMPORT\b/.test(upper) ||
        /\bBASED\s*\(/.test(upper) ||
        (!isUnnamed && infdsNames.has(upperName)),
      subfields: []
    };

    // LIKEDS / LIKEREC DS and one-line "... END-DS;" declarations do not open a block
    const opensBlock = !isLikeDs && !isLikeRec && !/\bEND-DS\b/.test(upper);
    if (opensBlock) {
      current = info;
    } else {
      result.push(info);
    }
  }

  if (current) {
    const last = lines.length > 0 ? lines[lines.length - 1].index : 0;
    closeCurrent(last);
  }

  if (cachedStatements) {
    dsCache.set(cachedStatements, result);
  }

  return result;
}
