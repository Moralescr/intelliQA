import * as vscode from 'vscode';
import { IntelliQA } from '../intelliQA';
import { RpgReportProvider } from '../reportProvider';
import {
  parseProjectChangeLog,
  resolveUserFilterInput,
  isProjectCodeMatch,
  isLineMatchingFilter,
  FilterScope
} from '../projectFilter';
import { SUPPORTED_EXTENSIONS, isComment } from '../helpers';

/**
 * Determines whether a member from an IBM i source physical file should be included
 * in batch source file analysis. Ignores members whose name contains '@' and
 * validates that the member extension is supported.
 */
export function shouldAnalyzeSourceMember(
  m: { name: string; extension?: string },
  supported: readonly string[] = SUPPORTED_EXTENSIONS
): boolean {
  if (!m.name || m.name.includes('@')) {
    return false;
  }
  const extRaw = m.extension || '';
  if (!extRaw) {
    const nameParts = m.name.split('.');
    if (nameParts.length > 1) {
      const nameExt = nameParts[nameParts.length - 1].toLowerCase();
      return supported.includes(nameExt);
    }
    return false;
  }
  const ext = extRaw.toLowerCase();
  const cleanExt = ext.startsWith('.') ? ext.slice(1) : ext;
  return supported.includes(cleanExt);
}

/**
 * Analyzes IBM i source physical files and members using the Code for IBM i extension API.
 * 
 * @param node Optional tree node passed when command is invoked from IBM i Object Browser.
 * @param linter The IntelliQA linter instance.
 * @param diagnosticCollection The extension diagnostic collection to populate/clear member diagnostics.
 */
async function fetchMemberViaSQL(connection: any, library: string, sourceFile: string, memberName: string): Promise<string | undefined> {
  const runSqlFunc = typeof connection.runSQL === 'function' ? connection.runSQL.bind(connection) :
    (typeof connection.getContent()?.runSQL === 'function' ? connection.getContent().runSQL.bind(connection.getContent()) : null);
  if (!runSqlFunc) return undefined;

  const cleanMbr = memberName.replace(/[^a-zA-Z0-9]/g, '');
  const aliasName = `QTEMP.IQ_${cleanMbr.substring(0, 8)}_${Math.floor(Math.random() * 1000)}`;

  try {
    await runSqlFunc(`CREATE OR REPLACE ALIAS ${aliasName} FOR ${library}.${sourceFile}(${memberName})`);
    const rows = await runSqlFunc(`SELECT SRCDTA FROM ${aliasName}`);
    if (Array.isArray(rows)) {
      const lines = rows.map((r: any) => {
        const val = r.SRCDTA ?? r.srcdta ?? r['1'] ?? '';
        return typeof val === 'string' ? val : String(val);
      });
      return lines.join('\n');
    }
  } catch (err) {
    // If SQL alias fails, fallback
  } finally {
    try {
      await runSqlFunc(`DROP ALIAS ${aliasName}`);
    } catch (e) { }
  }
  return undefined;
}

function analyzeMemberWithFilter(
  linter: IntelliQA,
  uri: vscode.Uri,
  lines: string[],
  batchFilter?: FilterScope,
  documentFallback?: vscode.TextDocument
): boolean {
  if (batchFilter && batchFilter.type !== 'ALL') {
    const memberChangeLog = parseProjectChangeLog(lines);
    const target = (batchFilter.projectId || [...batchFilter.tags][0] || '').toUpperCase();
    const filename = uri.fsPath || uri.path || '';
    const hasHeaderMatch =
      target === 'CL00' ||
      target === '0' ||
      memberChangeLog.some(c => isProjectCodeMatch(target, c.projectId) || c.clTag.toUpperCase() === target);
    const hasDirectLineMatch = !hasHeaderMatch && lines.some(l => !isComment(l, filename) && isLineMatchingFilter(l, batchFilter));

    if (hasHeaderMatch || hasDirectLineMatch) {
      const memberFilter = resolveUserFilterInput(target, memberChangeLog);
      if (documentFallback) {
        linter.analyze(documentFallback, true, memberFilter);
      } else {
        linter.analyzeTextContent(uri, lines.join('\n'), memberFilter);
      }
      return true;
    }
    return false;
  } else {
    if (documentFallback) {
      linter.analyze(documentFallback, true);
    } else {
      linter.analyzeTextContent(uri, lines.join('\n'));
    }
    return true;
  }
}

export async function runIBMiAnalysis(
  node: any,
  linter: IntelliQA,
  diagnosticCollection: vscode.DiagnosticCollection,
  reportProvider?: RpgReportProvider
): Promise<void> {
  const codeForIBMiExtension = vscode.extensions.getExtension('halcyontechltd.code-for-ibmi');
  if (!codeForIBMiExtension) {
    vscode.window.showErrorMessage('La extensión Code for IBM i no está instalada o activa.');
    return;
  }

  const api = codeForIBMiExtension.exports;
  if (!api || !api.instance) {
    vscode.window.showErrorMessage('No se pudo acceder a la API de Code for IBM i.');
    return;
  }

  const connection = api.instance.getConnection();
  if (!connection) {
    vscode.window.showErrorMessage('No hay ninguna conexión activa a IBM i. Conéctate primero.');
    return;
  }

  const content = connection.getContent();
  if (!content) {
    vscode.window.showErrorMessage('No se puede acceder al gestor de contenidos de IBM i.');
    return;
  }

  let library: string | undefined;
  let sourceFile: string | undefined;

  // Resolve target node details
  if (node) {
    library = node.library || node.object?.library || node.libraryName;
    const rawSourceFile = node.name || node.object?.name || (typeof node.label === 'string' ? node.label : node.label?.label) || node.path;
    sourceFile = rawSourceFile;

    // If sourceFile is a qualified QSYS path, extract the actual file name
    if (sourceFile && sourceFile.includes('/')) {
      const parts = sourceFile.split('/');
      const filePart = parts.find(p => p.endsWith('.FILE'));
      if (filePart) {
        sourceFile = filePart.substring(0, filePart.indexOf('.'));
      } else {
        sourceFile = parts[parts.length - 1];
      }
    }
  } else {
    // If command is invoked from command palette/editor context, try to resolve from active editor URI
    const editor = vscode.window.activeTextEditor;
    if (editor && editor.document.uri.scheme === 'member') {
      const pathParts = editor.document.uri.path.split('/');
      if (pathParts.length >= 3) {
        library = pathParts[1];
        sourceFile = pathParts[2];
      }
    }
  }

  if (!library || !sourceFile) {
    vscode.window.showWarningMessage('Por favor, selecciona un archivo físico de fuentes en el explorador de IBM i o abre un miembro remoto.');
    return;
  }

  // Retrieve members
  let membersToAnalyze: { library: string, file: string, name: string, extension: string }[] = [];

  try {
    // Analyze a single source file
    await vscode.window.withProgress({
      location: vscode.ProgressLocation.Notification,
      title: `Buscando miembros en ${library}/${sourceFile}...`,
      cancellable: false
    }, async () => {
      const members = await content.getMemberList({ library: library!, sourceFile: sourceFile! });
      membersToAnalyze = members.map((m: any) => ({
        library: library!,
        file: sourceFile!,
        name: m.name,
        extension: m.extension || m.type || ''
      }));
    });
  } catch (err: any) {
    vscode.window.showErrorMessage(`Error al obtener miembros de IBM i: ${err.message || err}`);
    return;
  }

  // Filter supported extensions and ignore members with '@' in their name
  const membersFiltered = membersToAnalyze.filter(m => shouldAnalyzeSourceMember(m));

  if (membersFiltered.length === 0) {
    const sample = membersToAnalyze.slice(0, 5).map(m =>
      `${m.name} (ext: ${m.extension || 'none'}, type: ${(m as any).type || 'none'})`
    ).join(', ');

    const detail = ` El archivo de fuentes '${library}/${sourceFile}' resolvió un total de ${membersToAnalyze.length} miembros.`;

    console.warn('IBM i node resolution debug info:', { library, sourceFile, node });

    vscode.window.showInformationMessage(
      `No se encontraron miembros con extensiones soportadas (.rpgle, .sqlrpgle, .clle, .pf, .lf, .prtf, .dspf, .txt, .c, .h, .sqlc) para analizar.${detail}` +
      (sample ? ` Muestras encontradas: ${sample}` : ' No se encontró ningún miembro.')
    );
    return;
  }

  // Clear all previous diagnostics and active filters to ensure the batch analysis starts strictly from 0
  diagnosticCollection.clear();
  linter.resetAllFilters();

  // Ask user if they want to filter by project
  let batchFilter: FilterScope | undefined;

  const filterChoice = await vscode.window.showQuickPick(
    [
      { label: '$(globe) Analizar todo (sin filtro de proyecto)', description: 'Aplicar todas las reglas a todas las líneas', action: 'ALL' },
      { label: '$(filter) Filtrar por Proyecto / Tarea (QXXXX / CLXX)', description: 'Solo mostrar errores en líneas de un proyecto específico', action: 'FILTER' }
    ],
    {
      placeHolder: `¿Desea filtrar el análisis de ${library}/${sourceFile} por proyecto?`,
      title: `Modo de análisis: ${library}/${sourceFile}`
    }
  );

  if (!filterChoice) {
    return; // User cancelled
  }

  if (filterChoice.action === 'FILTER') {
    const userInput = await vscode.window.showInputBox({
      prompt: 'Ingrese el código de proyecto (ej. Q001) o tag de cambio (ej. CL02):',
      placeHolder: 'Q001 / CL02',
      validateInput: (val) => {
        if (!val.trim()) return 'Debe ingresar un código de proyecto o tag de cambio.';
        return null;
      }
    });

    if (!userInput) return;
    // Create a temporary filter with empty changelog — the tags will match by prefix in each member
    batchFilter = resolveUserFilterInput(userInput, []);
    if (batchFilter.type === 'ALL') {
      batchFilter = undefined;
    }
  }

  const batchScopeId = `${library}/${sourceFile}`;
  linter.setBatchFilter(batchFilter);
  linter.setBatchScope(batchScopeId);
  reportProvider?.clearOtherScopes(undefined, batchFilter, batchScopeId);
  const filterLabel = batchFilter ? ` [Proyecto: ${batchFilter.label}]` : '';

  // Run analysis in block with progress notification
  let analyzedCount = 0;
  let skippedCount = 0;
  let errorCount = 0;
  const total = membersFiltered.length;

  const BATCH_SIZE = 8;
  linter.isBatchAnalyzing = true;
  try {
    await vscode.window.withProgress({
      location: vscode.ProgressLocation.Notification,
      title: `Analizando miembros${filterLabel}...`,
      cancellable: true
    }, async (progress, token) => {
      for (let i = 0; i < total; i += BATCH_SIZE) {
        if (token.isCancellationRequested) {
          break;
        }

        const batch = membersFiltered.slice(i, i + BATCH_SIZE);
        const currentEnd = Math.min(i + batch.length, total);
        progress.report({
          message: `${batch[0].name}.${batch[0].extension} (${currentEnd}/${total})`,
          increment: (batch.length / total) * 100
        });

        await Promise.all(batch.map(async (member) => {
          try {
            const ext = member.extension;
            const cleanExt = ext.startsWith('.') ? ext : `.${ext}`;
            const uri = vscode.Uri.parse(`member:/${member.library}/${member.file}/${member.name}${cleanExt}`);

            let textContent: string | undefined;

            // Fast DB2 SQL ALIAS fetch
            try {
              textContent = await fetchMemberViaSQL(connection, member.library, member.file, member.name);
            } catch (eSql) { }

            // Code for IBM i downloadMemberContent API
            if (typeof textContent !== 'string' && typeof content.downloadMemberContent === 'function') {
              try {
                const config = api.instance.getConfig ? api.instance.getConfig() : undefined;
                const asp = config?.asp;
                textContent = await content.downloadMemberContent(asp, member.library, member.file, member.name);
              } catch (e1) {
                try {
                  textContent = await content.downloadMemberContent(member.library, member.file, member.name);
                } catch (e2) {
                  try {
                    textContent = await content.downloadMemberContent({ library: member.library, sourceFile: member.file, member: member.name });
                  } catch (e3) { }
                }
              }
            }

            if (typeof textContent === 'string') {
              const memberLines = textContent.split(/\r?\n/);
              const matched = analyzeMemberWithFilter(linter, uri, memberLines, batchFilter);
              if (matched) {
                analyzedCount++;
              } else {
                skippedCount++;
              }
            } else {
              // Fallback openTextDocument
              const doc = await vscode.workspace.openTextDocument(uri);
              const docLines: string[] = [];
              for (let j = 0; j < doc.lineCount; j++) {
                docLines.push(doc.lineAt(j).text);
              }
              const matched = analyzeMemberWithFilter(linter, uri, docLines, batchFilter, doc);
              if (matched) {
                analyzedCount++;
              } else {
                skippedCount++;
              }
            }
          } catch (err) {
            console.error(`Error al analizar miembro ${member.name}:`, err);
            errorCount++;
          }
        }));
      }
    });
  } finally {
    linter.isBatchAnalyzing = false;
  }

  let totalDiagnosticsCount = 0;
  diagnosticCollection.forEach((_uri, diags) => {
    totalDiagnosticsCount += diags.length;
  });

  const detailMsg = totalDiagnosticsCount > 0
    ? ` Se encontraron ${totalDiagnosticsCount} problema(s) en total.`
    : ` No se encontraron problemas.`;

  let msg = '';
  if (batchFilter && batchFilter.type !== 'ALL') {
    msg = `Análisis para proyecto ${batchFilter.label} en ${library}/${sourceFile} finalizado: ${analyzedCount} miembro(s) con cambios analizados (${skippedCount} omitidos sin cambios).${errorCount > 0 ? ` ${errorCount} errores al cargar.` : ''}${detailMsg}`;
  } else {
    msg = `Análisis de ${library}/${sourceFile} finalizado: ${analyzedCount} miembro(s) analizado(s) con éxito.${errorCount > 0 ? ` ${errorCount} errores al cargar.` : ''}${detailMsg}`;
  }

    const hasBatchHistory = reportProvider?.hasScopeHistory(undefined, batchFilter, batchScopeId) ?? false;
    if (totalDiagnosticsCount > 0 || hasBatchHistory) {
      const buttons = totalDiagnosticsCount > 0
        ? ['Ver Reporte Completo', 'Exportar a CSV']
        : ['Ver Reporte Completo'];
      const selection = await vscode.window.showInformationMessage(msg, ...buttons);
      if (selection === 'Ver Reporte Completo') {
        await vscode.commands.executeCommand('intelliQA.showReport');
      } else if (selection === 'Exportar a CSV') {
        await vscode.commands.executeCommand('intelliQA.exportExcel');
      }
    } else {
      vscode.window.showInformationMessage(msg);
    }
  }
