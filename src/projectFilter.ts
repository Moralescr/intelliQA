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

/**
 * Extracts change history entries from header comment block.
 * Only requires:
 * 1. CL tag at the start (e.g. CL00, CL01, CL02...)
 * 2. Project code at the end (e.g. Q1190, Q000001190, Q001, PROJ-1...)
 * Everything in the middle is stored as description/author text.
 */
export function parseProjectChangeLog(lines: string[]): ProjectChangeEntry[] {
  const entries: ProjectChangeEntry[] = [];
  const seenTags = new Set<string>();

  // Scan up to the first 250 lines (header comments)
  const maxHeaderLines = Math.min(lines.length, 250);

  // Regex matching: CLxx ... [middle description] ... ProjectId
  const entryRegex = /\b(CL\d{2,4})\b\s+(.+?)\s+([A-Za-z0-9_#-]+)$/i;

  for (let i = 0; i < maxHeaderLines; i++) {
    const rawLine = lines[i];
    // Strip trailing line comment markers (*, /, #, spaces)
    const cleanLine = rawLine.replace(/[*\/#\s]+$/, '');

    const match = cleanLine.match(entryRegex);
    if (match) {
      const clTag = match[1].toUpperCase();
      if (seenTags.has(clTag)) {
        continue;
      }
      seenTags.add(clTag);

      const clNumber = parseInt(clTag.substring(2), 10);
      const description = match[2].trim().replace(/^[-–—:\s*\/]+|[-–—:\s*\/]+$/g, '').replace(/\s+/g, ' ');
      const projectId = match[3].trim().toUpperCase();

      entries.push({
        clTag,
        clNumber: isNaN(clNumber) ? 0 : clNumber,
        description,
        projectId,
        rawLine
      });
    }
  }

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
      getProjectAliases(c.projectId).forEach(alias => allTags.add(alias));
    });
    getProjectAliases(trimmed).forEach(alias => allTags.add(alias));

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
    getProjectAliases(byClTag.projectId).forEach(alias => allTags.add(alias));

    return {
      type: 'SINGLE_PROJECT',
      label: `${byClTag.projectId} (${byClTag.clTag})`,
      tags: allTags,
      projectId: byClTag.projectId
    };
  }

  // Check if input is just a number (e.g. "3" -> CL03 or "0" -> CL00)
  if (/^\d+$/.test(trimmed)) {
    const num = parseInt(trimmed, 10);
    const byNum = changeLog.find(c => c.clNumber === num);
    if (byNum) {
      const allTags = new Set<string>([byNum.clTag.toUpperCase()]);
      getProjectAliases(byNum.projectId).forEach(alias => allTags.add(alias));

      return {
        type: 'SINGLE_PROJECT',
        label: `${byNum.projectId} (${byNum.clTag})`,
        tags: allTags,
        projectId: byNum.projectId
      };
    }
    const formattedTag = `CL${num.toString().padStart(2, '0')}`;
    const allTags = new Set<string>([formattedTag]);
    getProjectAliases(trimmed).forEach(alias => allTags.add(alias));

    return {
      type: 'SINGLE_PROJECT',
      label: formattedTag,
      tags: allTags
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

  // Fallback custom project code / tag (add all its normalized aliases)
  const fallbackTags = new Set<string>();
  getProjectAliases(trimmed).forEach(alias => fallbackTags.add(alias));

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
      getProjectAliases(entry.projectId).forEach(alias => tags.add(alias));
    }
  }
  tags.add(fromEntry.clTag.toUpperCase());
  getProjectAliases(fromEntry.projectId).forEach(alias => tags.add(alias));

  return {
    type: 'FROM_TAG_FORWARD',
    label: `Desde ${fromEntry.clTag} (${fromEntry.projectId}) en adelante`,
    tags,
    projectId: fromEntry.projectId
  };
}

/**
 * Cache of compiled regex per FilterScope instance.
 */
const filterRegexCache = new WeakMap<FilterScope, RegExp>();

function getFilterRegex(filter: FilterScope): RegExp {
  let cached = filterRegexCache.get(filter);
  if (!cached) {
    const escaped = [...filter.tags].map(t =>
      t.toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    );
    cached = new RegExp(`\\b(?:${escaped.join('|')})\\b`, 'i');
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

  // CL00 initial creation rule:
  // Match untagged lines and CL00 lines; exclude any line tagged with CL01 or higher.
  if (filter.tags.has('CL00')) {
    const hasHigherClTag = /\bCL0*[1-9]\d*\b/i.test(lineText);
    return !hasHigherClTag;
  }

  return getFilterRegex(filter).test(lineText);
}
