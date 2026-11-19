import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity, stripInlineComment } from '../helpers';

const copyPattern = /(?:^|\s|^\s*CL\d{2,4})\/(copy|include)\s+(?!['"])([^/\s,'"]+)\s*\//i;

export const copyLibraryRule: Rule = {
  name: 'CPY-001',
  configKey: 'rules.copyLibrary',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results;

    const codeText = stripInlineComment(line.text);
    const match = codeText.match(copyPattern);
    if (match) {
      const directive = match[1]; // copy or include
      const library = match[2];

      const libUpper = library.toUpperCase();
      if (libUpper !== '*LIBL' && libUpper !== 'LIBFTP' && libUpper !== 'CGIDEV2') {
        const severity = getSeverity(config.get<string>('severity.copyLibrary', 'error'));
        const directiveIndex = codeText.toLowerCase().indexOf(`/${directive.toLowerCase()}`);
        const afterDirective = codeText.substring(directiveIndex + directive.length + 1);
        const libraryIndex = directiveIndex + directive.length + 1 + afterDirective.indexOf(library);

        results.push({
          line: line.index,
          column: libraryIndex,
          endColumn: libraryIndex + library.length,
          message: `REGLA CPY-001: No se permite una librería diferente a *LIBL, LIBFTP o CGIDEV2 en la definición de un /${directive.toLowerCase()}. Librería encontrada: "${library}".`,
          rule: 'CPY-001',
          severity
        });
      }
    }

    return results;
  }
};
