import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from '../types';
import { getSeverity, parseStatements, isCopybook } from '../helpers';

const RE_CONDITIONAL_STMT = /^\s*(?:(?:CL\d{2,4}|\d{1,6})\s+)?(?:IF|ELSEIF|ELSE\s+IF|WHEN|DOW|DOU)\b/i;

/**
 * Extracts names of variables and subfields declared as VARCHAR in full free format.
 */
function extractVarcharVariables(statements: Statement[]): Set<string> {
  const vars = new Set<string>();

  // Check free-form statements (DCL-S, DCL-SUBF, DCL-PARM, or DS subfields)
  for (const stmt of statements) {
    const text = stmt.text;
    if (!/\b(?:varchar|varying)\b/i.test(text)) {
      continue;
    }

    // dcl-s / dcl-subf / dcl-parm <name> ... varchar/varying
    const dclMatch = text.match(/\b(?:dcl-s|dcl-subf|dcl-parm)\s+([a-zA-Z0-9_#@$]+)\b/i);
    if (dclMatch) {
      vars.add(dclMatch[1].toLowerCase());
      continue;
    }

    // Subfield or parameter in free form: <name> varchar(...)
    const fieldMatch = text.match(/(?:^|[;\s])([a-zA-Z0-9_#@$]+)\s+varchar\s*\(/i);
    if (fieldMatch) {
      const name = fieldMatch[1].toLowerCase();
      if (!['return', 'dcl-pr', 'dcl-pi'].includes(name)) {
        vars.add(name);
      }
    }
  }

  return vars;
}

export const blankLiteralRule: Rule = {
  name: 'VAR-002',
  configKey: 'rules.blankLiteral',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename: string = '', cachedStatements?: Statement[]): LintResult[] {
    const results: LintResult[] = [];

    if (isCopybook(filename)) {
      return [];
    }

    const severity = getSeverity(config.get<string>('severity.blankLiteral', 'information'));
    const statements = cachedStatements || parseStatements(lines);
    const varcharVars = extractVarcharVariables(statements);

    for (const stmt of statements) {
      const text = stmt.text;

      // Check INZ('') or INZ(' ') in declarations
      if (/\bINZ\s*\(\s*'\s*'\s*\)/i.test(text)) {
        // Exclude VARCHAR declarations
        if (/\b(?:varchar|varying)\b/i.test(text)) {
          continue;
        }

        const col = Math.max(0, stmt.startLineText.search(/\bINZ\b/i));
        results.push({
          line: stmt.startLine,
          column: col,
          endColumn: stmt.startLineText.length,
          message: `REGLA VAR-002: No use INZ('') ni INZ(' ') con comillas vacías o espacios. Use INZ(*BLANKS) o INZ(*BLANK).`,
          rule: 'VAR-002',
          severity
        });
        continue;
      }

      // Ignore conditional comparisons (e.g., if wNom = ''; or when wNom = ' ';)
      if (RE_CONDITIONAL_STMT.test(text)) {
        continue;
      }

      // Check Assignments in body: var = '' or var = ' ' or var = '   '
      const assignMatch = text.match(/\b([A-Za-z0-9_#@$]+(?:\.[A-Za-z0-9_#@$]+)?)\s*=\s*'\s*'\s*;/);
      if (assignMatch) {
        const rawVarName = assignMatch[1];
        const varBaseName = rawVarName.includes('.') ? rawVarName.split('.').pop()! : rawVarName;

        // Exclude variables of type VARCHAR
        if (varcharVars.has(rawVarName.toLowerCase()) || varcharVars.has(varBaseName.toLowerCase())) {
          continue;
        }

        const col = Math.max(0, stmt.startLineText.search(/=/));
        results.push({
          line: stmt.startLine,
          column: col,
          endColumn: stmt.startLineText.length,
          message: `REGLA VAR-002: No asigne comillas vacías ('') ni espacios (' ') a "${rawVarName}". Use *BLANKS o la instrucción CLEAR.`,
          rule: 'VAR-002',
          severity
        });
      }
    }

    return results;
  }
};
