import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

export const copyrightCommentRule: Rule = {
  name: 'CPY-002',
  configKey: 'rules.copyrightComment',
  fileScope: true,
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename?: string): LintResult[] {
    const results: LintResult[] = [];

    if (!filename) {
      return results;
    }

    const severity = getSeverity(config.get<string>('severity.copyrightComment', 'error'));

    // Find the historical line containing "CL00"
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

    // Find the copyright comment line (containing "copyright" case-insensitively)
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

    // Determine the expected copyright year:
    // - If it has ONLY CL00, it is a new program, so use the current year.
    // - If it has CL00 and also CL01 or greater, use 1993.
    const hasCl01OrGreater = lines.some(line => line.isComment && /\bCL0*[1-9]\d*\b/i.test(line.text));
    const expectedYear = hasCl01OrGreater ? '1993' : new Date().getFullYear().toString();

    // Validate that the year matches the expected year
    if (commentYear !== expectedYear) {
      results.push({
        line: copyrightCommentLine.index,
        column: copyrightCommentLine.text.indexOf(commentYear),
        endColumn: copyrightCommentLine.text.indexOf(commentYear) + commentYear.length,
        message: hasCl01OrGreater
          ? `REGLA CPY-002: El año del copyright (${commentYear}) debe ser 1993 ya que el programa tiene modificaciones (CL01 o superior).`
          : `REGLA CPY-002: El año del copyright (${commentYear}) debe ser el año actual (${expectedYear}) ya que el programa solo tiene la versión CL00.`,
        rule: 'CPY-002',
        severity
      });
    }

    return results;
  }
};
