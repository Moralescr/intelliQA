/**
 * Project and Change Control (CLxx / Qxxxx) Filter Module
 * Extracts change history from RPG header comments and filters diagnostics
 * based on project tags (CLxx) or project codes (Qxxxx).
 */

export interface ProjectChangeEntry {
  clTag: string;       // e.g. "CL03"
  clNumber: number;    // e.g. 3
  author: string;      // e.g. "Adrian Morales Guadamúz"
  dateStr: string;     // e.g. "27-FEB-2026"
  date?: Date;
  projectId: string;   // e.g. "Q001"
  rawLine: string;
}

export type FilterScopeType = 'ALL' | 'SINGLE_PROJECT' | 'FROM_DATE_FORWARD' | 'CUSTOM_TAGS';

export interface FilterScope {
  type: FilterScopeType;
  label: string;
  tags: Set<string>;     // Set of CL tags in uppercase, e.g. Set(['CL03'])
  projectId?: string;    // e.g. "Q001"
  fromDateStr?: string;  // e.g. "18-AUG-2026"
}

const MONTH_MAP: Record<string, number> = {
  ENE: 0, JAN: 0,
  FEB: 1,
  MAR: 2,
  ABR: 3, APR: 3,
  MAY: 4,
  JUN: 5,
  JUL: 6,
  AGO: 7, AUG: 7,
  SEP: 8, SET: 8,
  OCT: 9,
  NOV: 10,
  DIC: 11, DEC: 11
};

/**
 * Parses a date string like "27-FEB-2026" or "27/02/2026" or "2026-02-27".
 */
export function parseDateString(dateStr: string): Date | undefined {
  if (!dateStr) return undefined;
  const trimmed = dateStr.trim();

  // Format: DD-MMM-YYYY or DD-MMM-YY (e.g. 27-FEB-2023)
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/]([A-Za-z]{3,4})[-/](\d{2,4})$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const monthKey = dmyMatch[2].toUpperCase();
    let year = parseInt(dmyMatch[3], 10);
    if (year < 100) {
      year += year > 50 ? 1900 : 2000;
    }
    const month = MONTH_MAP[monthKey];
    if (month !== undefined) {
      return new Date(year, month, day);
    }
  }

  // Format: YYYY-MM-DD
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    return new Date(parseInt(isoMatch[1], 10), parseInt(isoMatch[2], 10) - 1, parseInt(isoMatch[3], 10));
  }

  // Format: DD/MM/YYYY
  const numDmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (numDmyMatch) {
    let year = parseInt(numDmyMatch[3], 10);
    if (year < 100) {
      year += year > 50 ? 1900 : 2000;
    }
    return new Date(year, parseInt(numDmyMatch[2], 10) - 1, parseInt(numDmyMatch[1], 10));
  }

  return undefined;
}

/**
 * Extracts change history entries from the header comment block.
 * Supports lines like:
 * // CL03  Adrian Morales Guadamúz       27-FEB-2026    Q003         //
 * *  CL02  Juan Perez                    15-MAR-2026    Q002         *
 * // CL01  First change                  10-ENE-2026    Q001
 */
export function parseProjectChangeLog(lines: string[]): ProjectChangeEntry[] {
  const entries: ProjectChangeEntry[] = [];
  const seenTags = new Set<string>();

  // Only scan the first 250 lines (header comments)
  const maxHeaderLines = Math.min(lines.length, 250);

  // Regex matching:
  // (CL\d+) ... (Date) ... (ProjectId like Q\w+ or alphanumeric project)
  const entryRegex = /\b(CL\d{2,3})\b\s+(.+?)\s+(\d{1,2}[-/][A-Za-z0-9]{3,4}[-/]\d{2,4}|\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\s+(Q\w+|\b[A-Za-z0-9_#-]+)\b/i;

  for (let i = 0; i < maxHeaderLines; i++) {
    const line = lines[i];

    const match = line.match(entryRegex);
    if (match) {
      const clTag = match[1].toUpperCase();
      if (seenTags.has(clTag)) {
        continue;
      }
      seenTags.add(clTag);

      const clNumber = parseInt(clTag.substring(2), 10);
      const author = match[2].trim().replace(/^[-–—:\s]+|[-–—:\s]+$/g, '');
      const dateStr = match[3].trim();
      const date = parseDateString(dateStr);
      const projectId = match[4].trim().toUpperCase();

      entries.push({
        clTag,
        clNumber: isNaN(clNumber) ? 0 : clNumber,
        author,
        dateStr,
        date,
        projectId,
        rawLine: line
      });
    }
  }

  // Sort ascending by CL number (CL00, CL01, CL02, CL03...)
  entries.sort((a, b) => a.clNumber - b.clNumber);
  return entries;
}

/**
 * Resolves a user's input string (e.g. "Q001", "CL03", "3", "ALL")
 * into a structured FilterScope.
 */
export function resolveUserFilterInput(input: string, changeLog: ProjectChangeEntry[]): FilterScope {
  const trimmed = input.trim().toUpperCase();
  if (!trimmed || trimmed === 'ALL' || trimmed === '*' || trimmed === 'TODO' || trimmed === 'ALL FILE') {
    return { type: 'ALL', label: 'Todo el archivo', tags: new Set() };
  }

  // Check if matches a projectId in changeLog (e.g. Q001)
  const byProject = changeLog.filter(c => c.projectId.toUpperCase() === trimmed);
  if (byProject.length > 0) {
    const allTags = new Set<string>();
    byProject.forEach(c => {
      allTags.add(c.clTag.toUpperCase());
      allTags.add(c.projectId.toUpperCase());
    });
    const tagLabels = byProject.map(c => c.clTag).join(', ');
    return {
      type: 'SINGLE_PROJECT',
      label: `${byProject[0].projectId} (${tagLabels})`,
      tags: allTags,
      projectId: byProject[0].projectId,
      fromDateStr: byProject[byProject.length - 1].dateStr
    };
  }

  // Check if matches a clTag directly in changeLog (e.g. CL03)
  const byClTag = changeLog.find(c => c.clTag.toUpperCase() === trimmed);
  if (byClTag) {
    return {
      type: 'SINGLE_PROJECT',
      label: `${byClTag.projectId} (${byClTag.clTag})`,
      tags: new Set([byClTag.clTag.toUpperCase(), byClTag.projectId.toUpperCase()]),
      projectId: byClTag.projectId,
      fromDateStr: byClTag.dateStr
    };
  }

  // Check if input is just a number (e.g. "3" -> CL03)
  if (/^\d+$/.test(trimmed)) {
    const num = parseInt(trimmed, 10);
    const byNum = changeLog.find(c => c.clNumber === num);
    if (byNum) {
      return {
        type: 'SINGLE_PROJECT',
        label: `${byNum.projectId} (${byNum.clTag})`,
        tags: new Set([byNum.clTag.toUpperCase(), byNum.projectId.toUpperCase()]),
        projectId: byNum.projectId,
        fromDateStr: byNum.dateStr
      };
    }
    const formattedTag = `CL${num.toString().padStart(2, '0')}`;
    return {
      type: 'SINGLE_PROJECT',
      label: formattedTag,
      tags: new Set([formattedTag])
    };
  }

  // Custom tag / project code not in header
  if (/^CL\d+$/i.test(trimmed)) {
    return {
      type: 'SINGLE_PROJECT',
      label: trimmed,
      tags: new Set([trimmed])
    };
  }

  // Fallback custom project code / tag
  return {
    type: 'CUSTOM_TAGS',
    label: trimmed,
    tags: new Set([trimmed]),
    projectId: trimmed
  };
}

/**
 * Searches for a project code (e.g. "Q001") or CL tag (e.g. "CL03") within a change log.
 */
export function findProjectInChangeLog(input: string, changeLog: ProjectChangeEntry[]): ProjectChangeEntry | undefined {
  const trimmed = input.trim().toUpperCase();
  if (!trimmed) return undefined;
  return changeLog.find(
    c => c.projectId.toUpperCase() === trimmed || c.clTag.toUpperCase() === trimmed
  );
}

/**
 * Creates a filter scope that includes changes from a specific CL entry forward.
 */
export function createForwardRangeFilter(fromEntry: ProjectChangeEntry, changeLog: ProjectChangeEntry[]): FilterScope {
  const tags = new Set<string>();
  for (const entry of changeLog) {
    if (entry.clNumber >= fromEntry.clNumber) {
      tags.add(entry.clTag.toUpperCase());
      tags.add(entry.projectId.toUpperCase());
    }
  }
  tags.add(fromEntry.clTag.toUpperCase());
  tags.add(fromEntry.projectId.toUpperCase());

  return {
    type: 'FROM_DATE_FORWARD',
    label: `Desde ${fromEntry.clTag} (${fromEntry.dateStr || fromEntry.projectId}) en adelante`,
    tags,
    projectId: fromEntry.projectId,
    fromDateStr: fromEntry.dateStr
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
 */
export function isLineMatchingFilter(lineText: string, filter?: FilterScope): boolean {
  if (!filter || filter.type === 'ALL' || filter.tags.size === 0) {
    return true;
  }

  if (!lineText.trim()) {
    return false;
  }

  return getFilterRegex(filter).test(lineText);
}
