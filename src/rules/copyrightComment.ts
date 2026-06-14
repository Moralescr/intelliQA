import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

// Extract 4-digit year from CL00 line
function extractYearFromCl00(text: string): string | undefined {
  const datePattern1 = /\b\d{1,2}[-/](?:[a-zA-Z]{3,}|\d{1,2})[-/](\d{4})\b/;
  const datePattern2 = /\b(\d{4})[-/]\d{1,2}[-/]\d{1,2}\b/;
  const fallbackPattern = /\b(19\d{2}|20\d{2})\b/;

  const m1 = text.match(datePattern1);
  if (m1) return m1[1];

  const m2 = text.match(datePattern2);
  if (m2) return m2[1];

  const m3 = text.match(fallbackPattern);
  if (m3) return m3[1];

  return undefined;
}

export const copyrightCommentRule: Rule = {
  name: 'CPY-002',
  configKey: 'rules.copyrightComment',
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename?: string): LintResult[] {
    const results: LintResult[] = [];

    if (!filename) {
      return results;
    }

    const severity = getSeverity(config.get<string>('severity.copyrightComment', 'error'));

    // 1. Find the historical line containing "CL00"
    const cl00Line = lines.find(line => line.isComment && /\bCL00\b/i.test(line.text));
    if (!cl00Line) {
      results.push({
        line: 0,
        column: 0,
        endColumn: lines[0]?.text.length ?? 10,
        message: `REGLA CPY-002: No se encontró la línea histórica "CL00" (necesaria para validar el año del copyright).`,
        rule: 'CPY-002',
        severity
      });
      return results;
    }

    // 2. Extract the year from the CL00 line
    const cl00Year = extractYearFromCl00(cl00Line.text);
    if (!cl00Year) {
      results.push({
        line: cl00Line.index,
        column: 0,
        endColumn: cl00Line.text.length,
        message: `REGLA CPY-002: No se pudo extraer un año válido (4 dígitos) de la línea histórica "CL00".`,
        rule: 'CPY-002',
        severity
      });
      return results;
    }

    // 3. Find the copyright comment line (containing "copyright" case-insensitively)
    const copyrightCommentLine = lines.find(line => line.isComment && /\bcopyright\b/i.test(line.text));
    if (!copyrightCommentLine) {
      results.push({
        line: 0,
        column: 0,
        endColumn: lines[0]?.text.length ?? 10,
        message: `REGLA CPY-002: El programa debe incluir un bloque de comentarios de copyright válido.`,
        rule: 'CPY-002',
        severity
      });
      return results;
    }

    // Find where the product name starts to ignore any arbitrary comment characters at the left
    const productMatch = copyrightCommentLine.text.match(/\b(EVERYCARD|PAYTESTER|AZ7|RECONPRIME|CRYPTGRID)\b/i);
    if (!productMatch || productMatch.index === undefined) {
      results.push({
        line: copyrightCommentLine.index,
        column: 0,
        endColumn: copyrightCommentLine.text.length,
        message: `REGLA CPY-002: Formato del comentario de copyright incorrecto. Debe iniciar con un producto válido (EVERYCARD, PAYTESTER, AZ7, RECONPRIME o CRYPTGRID).`,
        rule: 'CPY-002',
        severity
      });
      return results;
    }

    const copyrightPart = copyrightCommentLine.text.substring(productMatch.index).trim();

    // The correct copyright format regex pattern:
    // [PRODUCTO] - Copyright CLAI Payments Technologies.(C) since <YEAR>.
    const copyrightPattern = /^(EVERYCARD|PAYTESTER|AZ7|RECONPRIME|CRYPTGRID)\s*-\s*Copyright\s+(CLAI\s+Payments\s+Technologies)\s*\.\s*\(\s*C\s*\)\s*(?:since|since)\s+(\d{4})\b/i;

    const match = copyrightPart.match(copyrightPattern);
    if (!match) {
      // It did not match the required format.
      // Check if the company is CLAI Payments Technologies
      const hasClaiPaymentsTech = /CLAI\s+Payments\s+Technologies/i.test(copyrightPart);
      if (!hasClaiPaymentsTech) {
        results.push({
          line: copyrightCommentLine.index,
          column: 0,
          endColumn: copyrightCommentLine.text.length,
          message: `REGLA CPY-002: El nombre de la empresa en el copyright es incorrecto. Debe ser exactamente "CLAI Payments Technologies".`,
          rule: 'CPY-002',
          severity
        });
      } else {
        results.push({
          line: copyrightCommentLine.index,
          column: 0,
          endColumn: copyrightCommentLine.text.length,
          message: `REGLA CPY-002: Formato del comentario de copyright incorrecto. Debe ser: [PRODUCTO] - Copyright CLAI Payments Technologies.(C) since [AÑO].`,
          rule: 'CPY-002',
          severity
        });
      }
      return results;
    }

    // Extract product and year from the match
    const commentYear = match[3];

    // Validate that the year matches the year from the CL00 line
    if (commentYear !== cl00Year) {
      results.push({
        line: copyrightCommentLine.index,
        column: copyrightCommentLine.text.indexOf(commentYear),
        endColumn: copyrightCommentLine.text.indexOf(commentYear) + commentYear.length,
        message: `REGLA CPY-002: El año del copyright (${commentYear}) debe ser igual al año de la línea CL00 (${cl00Year}).`,
        rule: 'CPY-002',
        severity
      });
    }

    return results;
  }
};
