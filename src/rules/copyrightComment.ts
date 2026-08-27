import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

const PRODUCTS = '(?:EVERYCARD|PAYTESTER|AZ7|RECONPRIME|CRYPTGRID)';
const PRODUCT_REGEX = new RegExp(`\\b${PRODUCTS}\\b`, 'i');
const COPYRIGHT_REGEX = new RegExp(`^${PRODUCTS}\\s*-\\s*Copyright\\s+CLAI\\s+Payments\\s+Technologies\\s*\\.\\s*\\(\\s*C\\s*\\)\\s*since\\s+\\d{4}\\b`, 'i');

export const copyrightCommentRule: Rule = {
  name: 'CPY-002',
  configKey: 'rules.copyrightComment',
  fileScope: true,
  checkDocument(lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename?: string): LintResult[] {
    if (!filename) return [];

    const severity = getSeverity(config.get<string>('severity.copyrightComment', 'error'));
    const makeError = (line: number, endCol: number, message: string): LintResult[] => [
      { line, column: 0, endColumn: endCol, message, rule: 'CPY-002', severity }
    ];

    const copyrightLine = lines.find(line => line.isComment && /\bcopyright\b/i.test(line.text));
    if (!copyrightLine) {
      return makeError(0, lines[0]?.text.length ?? 10, 'REGLA CPY-002: El programa debe incluir un bloque de comentarios de copyright válido.');
    }

    const match = copyrightLine.text.match(PRODUCT_REGEX);
    if (!match || match.index === undefined) {
      return makeError(copyrightLine.index, copyrightLine.text.length, 'REGLA CPY-002: Formato del comentario de copyright incorrecto. Debe iniciar con un producto válido (EVERYCARD, PAYTESTER, AZ7, RECONPRIME o CRYPTGRID).');
    }

    const copyrightPart = copyrightLine.text.substring(match.index).trim();
    if (!/CLAI\s+Payments\s+Technologies/i.test(copyrightPart)) {
      return makeError(copyrightLine.index, copyrightLine.text.length, 'REGLA CPY-002: El nombre de la empresa en el copyright es incorrecto. Debe ser exactamente "CLAI Payments Technologies".');
    }

    if (!COPYRIGHT_REGEX.test(copyrightPart)) {
      return makeError(copyrightLine.index, copyrightLine.text.length, 'REGLA CPY-002: Formato del comentario de copyright incorrecto. Debe ser: [PRODUCTO] - Copyright CLAI Payments Technologies.(C) since [AÑO].');
    }

    return [];
  }
};

