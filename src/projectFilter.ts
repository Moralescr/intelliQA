import { isComment, maskStrings } from './helpers';

/**
 * Project and Change Control (CLxx / Qxxxx) Filter Module
 * Extracts change history from RPG header comments and filters diagnostics
 * based on project tags (CLxx) or project codes (Qxxxx).
 * 
 * Criteria: ONLY CL tags (CL01, CL02...) and Project Codes (Q1190, Q000001190...).
 * NO date parsing or date criteria is used.
 */

export interface ProjectChangeEntry {
  clTag: string;       // e.g. "CL03"
  clNumber: number;    // e.g. 3
  description: string; // e.g. "John Doe"
  projectId: string;   // e.g. "Q001" or "Q1190" or "Q000001190"
  rawLine: string;
}

export type FilterScopeType = 'ALL' | 'SINGLE_PROJECT' | 'FROM_TAG_FORWARD' | 'CUSTOM_TAGS';

export interface FilterScope {
  type: FilterScopeType;
  label: string;
  tags: Set<string>;     // Set of CL tags & project codes in uppercase, e.g. Set(['CL03', 'Q1190'])
  projectId?: string;    // e.g. "Q001"
}

/**
 * Generates normalized forms/aliases of a project or task identifier.
 * E.g. "Q1190" -> ["Q1190", "Q000001190", "1190", "Q001190"]
 * "Q000001190" -> ["Q1190", "Q000001190", "1190", "Q001190"]
 * "1190" -> ["Q1190", "1190", "Q000001190", "Q001190"]
 */
export function getProjectAliases(id: string): string[] {
  const upper = id.trim().toUpperCase();
  if (!upper) return [];
  const aliases = new Set<string>([upper]);

  // Check if it's Q followed by digits (e.g. Q1190, Q000001190, Q001)
  const qNumMatch = upper.match(/^Q0*(\d+)$/i);
  if (qNumMatch) {
    const rawNum = qNumMatch[1];
    aliases.add(`Q${rawNum}`);
    aliases.add(`Q${rawNum.padStart(3, '0')}`);
    aliases.add(`Q${rawNum.padStart(4, '0')}`);
    aliases.add(`Q${rawNum.padStart(9, '0')}`);
    aliases.add(rawNum);
  }

  // Check if it's purely digits (e.g. 1190, 000001190, 001)
  const numOnlyMatch = upper.match(/^0*(\d+)$/);
  if (numOnlyMatch) {
    const rawNum = numOnlyMatch[1];
    aliases.add(`Q${rawNum}`);
    aliases.add(`Q${rawNum.padStart(3, '0')}`);
    aliases.add(`Q${rawNum.padStart(4, '0')}`);
    aliases.add(`Q${rawNum.padStart(9, '0')}`);
    aliases.add(rawNum);
  }

  return [...aliases];
}

/**
 * Returns normalized tags safe for matching code lines (excludes bare numeric aliases
 * like "1", "10", "100", "1190" that would falsely match unrelated numeric literals/lengths in code).
 */
export function getProjectLineTags(id: string): string[] {
  return getProjectAliases(id).filter(alias => !/^\d+$/.test(alias));
}

/**
 * Checks whether two project codes match, handling leading zeros in Q codes.
 * E.g. isProjectCodeMatch("Q000001190", "Q1190") -> true
 *      isProjectCodeMatch("1190", "Q1190") -> true
 */
export function isProjectCodeMatch(input: string, target: string): boolean {
  const inputUpper = input.trim().toUpperCase();
  const targetUpper = target.trim().toUpperCase();
  if (inputUpper === targetUpper) return true;

  const inputAliases = getProjectAliases(inputUpper);
  const targetAliases = new Set(getProjectAliases(targetUpper));

  return inputAliases.some(alias => targetAliases.has(alias));
}

const RE_COMMENT_MARKER = /(?:\/\/+|\/\*+|--|#|(?:^|\s|[A-Za-z])\*+)/;
const RE_CL_TAG_TOKEN = /\b(CL\d{2,4})\b/i;
const RE_Q_CODE = /\b(Q\d{1,12})\b/i;

function isHeaderCommentLine(line: string): boolean {
  if (!line.trim()) return false;
  // Standard RPG/CL/DDS/C comment check (handles //, /*, col-7 *, A*, C*, CL04 //, CL04 *, etc.)
  if (isComment(line)) {
    return true;
  }
  // Also handle DDS/fixed-format comment lines with spec letter + '*' (e.g. "     A* CL01 ...") or "--" / "#"
  if (/^\s*(?:\d{1,6}\s*)?(?:[A-Za-z]\*+|--|#)/.test(line)) {
    return true;
  }
  return false;
}

/**
 * Extracts the comment body and determines whether the CLxx tag appears inside the comment
 * (e.g. "// CL04 ... Q1190") or in the leading change-tag prefix before the comment marker
 * (e.g. "CL04  // Adrian Morales  18-NOV-2026  Q1190").
 */
function parseHeaderCommentParts(rawLine: string): { clTag: string; rest: string; clInsideComment: boolean } | null {
  const markerMatch = rawLine.match(RE_COMMENT_MARKER);
  if (!markerMatch || markerMatch.index === undefined) {
    return null;
  }

  const markerIdx = markerMatch.index;
  const beforeMarker = rawLine.substring(0, markerIdx);
  const afterMarker = rawLine.substring(markerIdx + markerMatch[0].length);

  // Case 1: CLxx appears inside the comment text (e.g. "// CL04 ...", "* CL04 ...", "// Q1190 CL04 ...", "// 18-NOV-2026 CL04 ...")
  const insideClMatch = afterMarker.match(RE_CL_TAG_TOKEN);
  if (insideClMatch) {
    const clTag = insideClMatch[1].toUpperCase();
    const rest = afterMarker.replace(insideClMatch[0], ' ');
    return { clTag, rest, clInsideComment: true };
  }

  // Case 2: CLxx appears in the left prefix before the comment marker (e.g. "CL04  // Adrian Morales  18-NOV-2026  Q1190")
  const prefixClMatch = beforeMarker.match(RE_CL_TAG_TOKEN);
  if (prefixClMatch) {
    const clTag = prefixClMatch[1].toUpperCase();
    return { clTag, rest: afterMarker, clInsideComment: false };
  }

  return null;
}

/**
 * Extracts change history entries from header comment block.
 * Supports:
 * - Comment formats: //, *, /*, A*, C*, D*, CL04 //, CL04 *, --, # (skips code lines)
 * - Q-project codes (Q1190, Q000001190, Q001) located ANYWHERE on the header line (before/after CLxx, date, or description)
 * - Non-Q project codes at the end of the line (e.g. PROJ-1) when CLxx is inside the comment
 * - Multi-line continuation comment lines where Qxxxx appears on the following line
 * - Headers up to 500 lines long
 */
export function parseProjectChangeLog(lines: string[]): ProjectChangeEntry[] {
  const entriesByTag = new Map<string, { entry: ProjectChangeEntry; hasExplicitQCode: boolean }>();

  // Scan up to the first 500 lines (handles legacy programs with long change logs)
  const maxHeaderLines = Math.min(lines.length, 500);
  let lastTag: string | undefined;

  for (let i = 0; i < maxHeaderLines; i++) {
    const rawLine = lines[i];
    if (!isHeaderCommentLine(rawLine)) {
      lastTag = undefined;
      continue;
    }

    const parts = parseHeaderCommentParts(rawLine);
    if (parts) {
      const { clTag, rest, clInsideComment } = parts;
      // Strip leading/trailing decorative borders / comment closers (*, /, #, |, ¦, =, spaces)
      const cleanRest = rest.replace(/^[*\/#|¦=\s:.\-–—]+/, '').replace(/[*\/#|¦=\s]+$/, '').trim();
      if (!cleanRest) {
        if (clInsideComment) {
          lastTag = clTag;
        }
        continue;
      }

      const qMatch = cleanRest.match(RE_Q_CODE);
      let projectId = '';
      let description = '';
      let hasExplicitQCode = false;

      if (qMatch) {
        projectId = qMatch[1].toUpperCase();
        hasExplicitQCode = true;
        description = cleanRest
          .replace(qMatch[0], ' ')
          .replace(/^[-–—:\s*\/()\[\]|.]+|[-–—:\s*\/()\[\]|.]+$/g, '')
          .replace(/\s+/g, ' ')
          .trim();
      } else if (clInsideComment) {
        // Fallback to last alphanumeric token ONLY when CLxx is inside the header comment
        // and the candidate project code contains a digit (e.g. PROJ-1, REQ001) to avoid
        // capturing regular prose comments as fake project IDs.
        const cleanNoPunct = cleanRest.replace(/[.)\],;]+$/, '').trim();
        const lastTokenMatch = cleanNoPunct.match(/^(.+?)\s+([A-Za-z0-9_#-]+)$/);
        if (lastTokenMatch && /\d/.test(lastTokenMatch[2])) {
          description = lastTokenMatch[1].trim().replace(/^[-–—:\s*\/]+|[-–—:\s*\/]+$/g, '').replace(/\s+/g, ' ');
          projectId = lastTokenMatch[2].trim().toUpperCase();
        } else if (/^[A-Za-z0-9_#-]+$/.test(cleanNoPunct) && /\d/.test(cleanNoPunct)) {
          projectId = cleanNoPunct.toUpperCase();
          description = '';
        } else {
          lastTag = clTag;
          continue;
        }
      } else {
        // Prefix CLxx before comment marker with no Q-code (regular commented line in body) -> ignore
        continue;
      }

      const existing = entriesByTag.get(clTag);
      if (existing) {
        // Keep the first occurrence unless it lacked an explicit Q-code and this line provides one
        if (!existing.hasExplicitQCode && hasExplicitQCode) {
          existing.entry.projectId = projectId;
          existing.hasExplicitQCode = true;
          if (description && !existing.entry.description) {
            existing.entry.description = description;
          }
        }
      } else {
        const clNumber = parseInt(clTag.substring(2), 10);
        entriesByTag.set(clTag, {
          entry: {
            clTag,
            clNumber: isNaN(clNumber) ? 0 : clNumber,
            description,
            projectId,
            rawLine
          },
          hasExplicitQCode
        });
      }
      lastTag = clTag;
      continue;
    }

    // Continuation comment line without CLxx: if the previous entry lacked an explicit Q-code, check if this line has it
    if (lastTag) {
      const prev = entriesByTag.get(lastTag);
      if (prev && !prev.hasExplicitQCode) {
        const qMatch = rawLine.match(RE_Q_CODE);
        if (qMatch) {
          prev.entry.projectId = qMatch[1].toUpperCase();
          prev.hasExplicitQCode = true;
        }
      }
    }
  }

  const entries = Array.from(entriesByTag.values()).map(v => v.entry);
  // Sort ascending by CL number (CL00, CL01, CL02, CL03...)
  entries.sort((a, b) => a.clNumber - b.clNumber);
  return entries;
}

/**
 * Resolves a user's input string (e.g. "Q1190", "Q000001190", "CL01", "CL00", "0", "3", "ALL")
 * into a structured FilterScope.
 */
export function resolveUserFilterInput(input: string, changeLog: ProjectChangeEntry[]): FilterScope {
  const trimmed = input.trim().toUpperCase();
  if (!trimmed || trimmed === 'ALL' || trimmed === '*' || trimmed === 'TODO' || trimmed === 'ALL FILE') {
    return { type: 'ALL', label: 'Todo el archivo', tags: new Set() };
  }

  // Check if matches a projectId in changeLog with zero-normalization (e.g. Q000001190 matches Q1190)
  const byProject = changeLog.filter(c => isProjectCodeMatch(trimmed, c.projectId));
  if (byProject.length > 0) {
    const allTags = new Set<string>();
    byProject.forEach(c => {
      allTags.add(c.clTag.toUpperCase());
      getProjectLineTags(c.projectId).forEach(alias => allTags.add(alias));
    });
    getProjectLineTags(trimmed).forEach(alias => allTags.add(alias));

    const tagLabels = byProject.map(c => c.clTag).join(', ');
    return {
      type: 'SINGLE_PROJECT',
      label: `${byProject[0].projectId} (${tagLabels})`,
      tags: allTags,
      projectId: byProject[0].projectId
    };
  }

  // Check if matches a clTag directly in changeLog (e.g. CL03 or CL00)
  const byClTag = changeLog.find(c => c.clTag.toUpperCase() === trimmed);
  if (byClTag) {
    const allTags = new Set<string>([byClTag.clTag.toUpperCase()]);
    getProjectLineTags(byClTag.projectId).forEach(alias => allTags.add(alias));

    return {
      type: 'SINGLE_PROJECT',
      label: `${byClTag.projectId} (${byClTag.clTag})`,
      tags: allTags,
      projectId: byClTag.projectId
    };
  }

  // Check if input is just a number (e.g. "3" -> CL03, "0" -> CL00, "1190" -> Q1190)
  if (/^\d+$/.test(trimmed)) {
    const num = parseInt(trimmed, 10);
    const byNum = changeLog.find(c => c.clNumber === num);
    if (byNum) {
      const allTags = new Set<string>([byNum.clTag.toUpperCase()]);
      getProjectLineTags(byNum.projectId).forEach(alias => allTags.add(alias));

      return {
        type: 'SINGLE_PROJECT',
        label: `${byNum.projectId} (${byNum.clTag})`,
        tags: allTags,
        projectId: byNum.projectId
      };
    }

    // Numbers >= 100 (e.g. "1190", "854") not matching a CL number represent Q-project codes
    if (num >= 100) {
      const qCode = `Q${num}`;
      const qTags = new Set<string>(getProjectLineTags(qCode));
      return {
        type: 'CUSTOM_TAGS',
        label: qCode,
        tags: qTags,
        projectId: qCode
      };
    }

    const formattedTag = `CL${num.toString().padStart(2, '0')}`;
    return {
      type: 'SINGLE_PROJECT',
      label: formattedTag,
      tags: new Set<string>([formattedTag])
    };
  }

  // Custom tag / project code not in header (e.g. user typed CL00, CL05)
  if (/^CL\d+$/i.test(trimmed)) {
    return {
      type: 'SINGLE_PROJECT',
      label: trimmed,
      tags: new Set([trimmed])
    };
  }

  // Fallback custom project code / tag (add all its normalized non-numeric aliases)
  const fallbackTags = new Set<string>(getProjectLineTags(trimmed));

  return {
    type: 'CUSTOM_TAGS',
    label: trimmed,
    tags: fallbackTags,
    projectId: trimmed
  };
}

/**
 * Searches for a project code (e.g. "Q000001190") or CL tag (e.g. "CL03") within a change log.
 */
export function findProjectInChangeLog(input: string, changeLog: ProjectChangeEntry[]): ProjectChangeEntry | undefined {
  const trimmed = input.trim().toUpperCase();
  if (!trimmed) return undefined;
  return changeLog.find(
    c => isProjectCodeMatch(trimmed, c.projectId) || c.clTag.toUpperCase() === trimmed
  );
}

/**
 * Creates a filter scope that includes changes from a specific CL entry forward (CL02 -> CL02, CL03, CL04...).
 * If starting from CL00, it covers all changes (whole file).
 */
export function createForwardRangeFilter(fromEntry: ProjectChangeEntry, changeLog: ProjectChangeEntry[]): FilterScope {
  if (fromEntry.clTag.toUpperCase() === 'CL00' || fromEntry.clNumber === 0) {
    return {
      type: 'ALL',
      label: `Desde CL00 (Creación inicial - Todo el archivo)`,
      tags: new Set(),
      projectId: fromEntry.projectId
    };
  }

  const tags = new Set<string>();
  for (const entry of changeLog) {
    if (entry.clNumber >= fromEntry.clNumber) {
      tags.add(entry.clTag.toUpperCase());
      getProjectLineTags(entry.projectId).forEach(alias => tags.add(alias));
    }
  }
  tags.add(fromEntry.clTag.toUpperCase());
  getProjectLineTags(fromEntry.projectId).forEach(alias => tags.add(alias));

  return {
    type: 'FROM_TAG_FORWARD',
    label: `Desde ${fromEntry.clTag} (${fromEntry.projectId}) en adelante`,
    tags,
    projectId: fromEntry.projectId
  };
}

interface CompiledFilterRegexes {
  prefix: RegExp | null;
  inline: RegExp | null;
  hasClTag: boolean;
}

const RE_LEADING_CL_TAG = /^\s*(CL\d{2,4})(?:\b|(?=[ACDFHIOP](?:\s|$)))/i;

/**
 * Cache of compiled regexes per FilterScope instance.
 */
const filterRegexCache = new WeakMap<FilterScope, CompiledFilterRegexes>();

function getFilterRegexes(filter: FilterScope): CompiledFilterRegexes {
  let cached = filterRegexCache.get(filter);
  if (!cached) {
    const validTags = [...filter.tags]
      .map(t => t.trim().toUpperCase())
      .filter(t => t.length > 0 && !/^\d+$/.test(t));

    if (validTags.length === 0) {
      cached = { prefix: null, inline: null, hasClTag: false };
    } else {
      const escaped = validTags.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const joined = escaped.join('|');
      cached = {
        prefix: new RegExp(`^\\s*(?:${joined})(?:\\b|(?=[ACDFHIOP](?:\\s|$)))`, 'i'),
        inline: new RegExp(`\\b(?:${joined})\\b`, 'i'),
        hasClTag: validTags.some(t => /^CL\d{2,4}$/i.test(t))
      };
    }
    filterRegexCache.set(filter, cached);
  }
  return cached;
}

/**
 * Determines whether a line of code is marked with any of the tags in the filter.
 * 
 * SPECIAL RULE FOR CL00 (Initial creation):
 * When filtering by CL00, all lines of the source file belong to the initial creation
 * EXCEPT lines explicitly tagged with a subsequent change (CL01, CL02, CL03, etc.).
 */
export function isLineMatchingFilter(lineText: string, filter?: FilterScope): boolean {
  if (!filter || filter.type === 'ALL' || filter.tags.size === 0) {
    return true;
  }

  if (!lineText.trim()) {
    return false;
  }

  const { prefix, inline, hasClTag } = getFilterRegexes(filter);
  const leadingClMatch = lineText.match(RE_LEADING_CL_TAG);

  // CL00 initial creation rule:
  // Match untagged lines, CL00 lines, and any explicit CL tag included in filter.tags;
  // exclude lines tagged with other subsequent changes (CL01, CL02, CL03, etc.).
  if (filter.tags.has('CL00')) {
    if (leadingClMatch) {
      const leadTag = leadingClMatch[1].toUpperCase();
      if (filter.tags.has(leadTag)) {
        return true;
      }
      if (/^CL0*[1-9]\d*$/i.test(leadTag)) {
        return false;
      }
    }
    const unquoted = maskStrings(lineText);
    const higherTags = unquoted.match(/\bCL0*[1-9]\d*\b/gi);
    if (higherTags) {
      return higherTags.some(t => filter.tags.has(t.toUpperCase()));
    }
    return true;
  }

  // When a line has an explicit leading CLxx tag (cols 1-5), that tag determines its change ownership
  if (leadingClMatch) {
    const leadTag = leadingClMatch[1].toUpperCase();
    if (filter.tags.has(leadTag)) {
      return true;
    }
    if (hasClTag) {
      return false;
    }
  }

  // Match tag at start of line (including fixed-format/DDS tags touching col 6 spec letter, e.g. Q1190A)
  if (prefix && prefix.test(lineText)) {
    return true;
  }

  // Match inline/trailing tag outside RPG string literals
  if (inline) {
    const unquoted = maskStrings(lineText);
    return inline.test(unquoted);
  }

  return false;
}

/**
 * Determines whether diagnostics produced under `uriFilter` belong to `targetFilter`.
 * - When no specific targetFilter is active (undefined or ALL), all URIs match.
 * - When a specific targetFilter is active (e.g. Q1190 or CL03), unfiltered URIs (undefined or ALL)
 *   do NOT match.
 * - Matches by projectId using zero-normalization (`isProjectCodeMatch`), or by overlapping tags.
 */
export function isFilterScopeMatching(uriFilter?: FilterScope, targetFilter?: FilterScope): boolean {
  if (!targetFilter || targetFilter.type === 'ALL' || targetFilter.tags.size === 0) {
    return true;
  }
  if (!uriFilter || uriFilter.type === 'ALL' || uriFilter.tags.size === 0) {
    return false;
  }
  if (targetFilter.projectId && uriFilter.projectId) {
    return isProjectCodeMatch(targetFilter.projectId, uriFilter.projectId);
  }
  for (const tag of targetFilter.tags) {
    if (uriFilter.tags.has(tag)) {
      return true;
    }
  }
  return false;
}
