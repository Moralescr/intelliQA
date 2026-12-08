import * as vscode from 'vscode';
import * as path from 'path';
import { IntelliQA } from './intelliQA';
import { RpgReportProvider } from './reportProvider';
import { registerChatParticipant } from './chatParticipant';
import { showSettingsUI } from './settingsUI';
import { runIBMiAnalysis } from './services/ibmiService';
import { getAllDiagnostics, exportDiagnosticsToCSV } from './exporter';
import { isRpgFile } from './helpers';
import {
  parseProjectChangeLog,
  resolveUserFilterInput,
  createForwardRangeFilter,
  isProjectCodeMatch,
  isFilterScopeMatching,
  FilterScope
} from './projectFilter';

let linter: IntelliQA;
let diagnosticCollection: vscode.DiagnosticCollection;
let reportProvider: RpgReportProvider;

export function activate(context: vscode.ExtensionContext) {
  const outputChannel = vscode.window.createOutputChannel('IntelliQA', { log: true });
  context.subscriptions.push(outputChannel);
  outputChannel.info('IntelliQA activado');

  diagnosticCollection = vscode.languages.createDiagnosticCollection('intelliQA');
  context.subscriptions.push(diagnosticCollection);

  linter = new IntelliQA(diagnosticCollection);
  reportProvider = new RpgReportProvider();

  // Status Bar Item showing active filter
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = 'intelliQA.runAnalysisByProject';
  context.subscriptions.push(statusBarItem);

  function updateStatusBar(doc?: vscode.TextDocument) {
    if (!doc || !isRpgFile(doc)) {
      statusBarItem.hide();
      return;
    }
    const filter = linter.getActiveFilter(doc.uri);
    if (filter && filter.type !== 'ALL') {
      statusBarItem.text = `$(filter) IntelliQA: ${filter.label}`;
      statusBarItem.tooltip = `Filtro de proyecto activo: ${filter.label}\nHaga clic para cambiar el filtro o analizar todo el archivo.`;
      statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    } else {
      statusBarItem.text = `$(shield) IntelliQA: Todo`;
      statusBarItem.tooltip = `IntelliQA: Analizando todo el archivo (sin filtro)\nHaga clic para filtrar por proyecto (Qxxxx / CLxx).`;
      statusBarItem.backgroundColor = undefined;
    }
    statusBarItem.show();
  }

  // Analyze when RPG file is opened
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((doc) => {
      if (shouldAutoAnalyze(doc)) {
        linter.analyze(doc);
      }
    })
  );

  // Analyze RPG file when it is saved
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (shouldAutoAnalyze(doc)) {
        linter.analyze(doc, true);
      }
    })
  );

  // Analyze when content changes (with per-document debounce)
  const debounceTimers = new Map<string, NodeJS.Timeout>();
  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (shouldAutoAnalyze(event.document)) {
        const key = event.document.uri.toString();
        const existing = debounceTimers.get(key);
        if (existing) {
          clearTimeout(existing);
        }
        debounceTimers.set(
          key,
          setTimeout(() => {
            debounceTimers.delete(key);
            linter.analyze(event.document);
          }, 800)
        );
      }
    })
  );

  // Analyze when the active text editor changes (e.g., when a file is newly opened/focused)
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (editor && shouldAutoAnalyze(editor.document)) {
        linter.analyze(editor.document);
      }
      updateStatusBar(editor?.document);
    })
  );

  // Analyze when visible text editors change (e.g., side-by-side or layout updates)
  context.subscriptions.push(
    vscode.window.onDidChangeVisibleTextEditors((editors) => {
      editors.forEach(editor => {
        if (shouldAutoAnalyze(editor.document)) {
          linter.analyze(editor.document);
        }
      });
      const current = vscode.window.activeTextEditor;
      updateStatusBar(current?.document);
    })
  );

  // Command: Analyze current RPG file (immediate, no popup)
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.runAnalysis', () => {
      const editor = vscode.window.activeTextEditor;
      if (editor && isRpgFile(editor.document)) {
        const doc = editor.document;
        linter.startFreshFileAnalysis(doc.uri);
        reportProvider.clearOtherScopes(doc.uri);
        linter.analyze(doc, true);
        updateStatusBar(doc);
        if (reportProvider.isOpen()) {
          const diagnostics = diagnosticCollection.get(doc.uri) || [];
          reportProvider.showReport(doc, Array.from(diagnostics), context.extensionPath);
        }
        vscode.window.showInformationMessage('Análisis RPG completado. Revisa los problemas en el panel inferior.');
      } else {
        vscode.window.showWarningMessage('El archivo actual no es un archivo RPG.');
      }
    })
  );

  // Command: Analyze filtered by project / change tag (CLxx / Qxxxx)
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.runAnalysisByProject', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || !isRpgFile(editor.document)) {
        vscode.window.showWarningMessage('El archivo actual no es un archivo RPG.');
        return;
      }

      const doc = editor.document;
      const rawLines: string[] = [];
      for (let i = 0; i < doc.lineCount; i++) {
        rawLines.push(doc.lineAt(i).text);
      }

      const changeLog = parseProjectChangeLog(rawLines);
      const activeFilter = linter.getActiveFilter(doc.uri);

      interface ProjectQuickPickItem extends vscode.QuickPickItem {
        filterScope?: FilterScope;
        action?: 'CUSTOM' | 'ALL';
      }

      const items: ProjectQuickPickItem[] = [];

      // 1. All file (no filter)
      const isAllSelected = !activeFilter || activeFilter.type === 'ALL';
      items.push({
        label: '$(globe) Todo el archivo (Sin filtro)',
        description: 'Analizar el archivo completo',
        detail: isAllSelected ? '✓ Actualmente seleccionado' : undefined,
        action: 'ALL',
        filterScope: { type: 'ALL', label: 'Todo el archivo', tags: new Set() }
      });

      // 2. Entries from changeLog (in reverse order, so latest change is top)
      if (changeLog.length > 0) {
        items.push({
          label: 'Proyectos detectados en cabecera',
          kind: vscode.QuickPickItemKind.Separator
        });

        const reversedLog = [...changeLog].reverse();
        const seenProjects: string[] = [];
        for (const entry of reversedLog) {
          if (seenProjects.some(p => isProjectCodeMatch(p, entry.projectId))) {
            continue;
          }
          seenProjects.push(entry.projectId);
          const resolvedScope = resolveUserFilterInput(entry.projectId, changeLog);
          const isSelected = activeFilter && activeFilter.type === 'SINGLE_PROJECT' && isFilterScopeMatching(activeFilter, resolvedScope);
          items.push({
            label: `$(git-commit) ${resolvedScope.label}`,
            description: entry.description,
            detail: isSelected ? '✓ Actualmente seleccionado' : undefined,
            filterScope: resolvedScope
          });
        }

        // Add range option if there are multiple changes
        if (changeLog.length > 1) {
          items.push({
            label: 'Rangos de cambios',
            kind: vscode.QuickPickItemKind.Separator
          });

          for (const entry of changeLog.slice(1)) {
            items.push({
              label: `$(history) Desde ${entry.clTag} (${entry.projectId}) en adelante...`,
              description: `Incluye cambios de ${entry.clTag} hasta el más reciente`,
              filterScope: createForwardRangeFilter(entry, changeLog)
            });
          }
        }
      }

      // Custom entry option
      items.push({
        label: 'Opciones avanzadas',
        kind: vscode.QuickPickItemKind.Separator
      });

      items.push({
        label: '$(edit) Ingresar otro código de proyecto / CL...',
        description: 'Escribir manualmente un tag (ej. Q001, CL03, o número)',
        action: 'CUSTOM'
      });

      const selection = await vscode.window.showQuickPick(items, {
        placeHolder: 'Seleccione el proyecto o tarea para filtrar el análisis de calidad:',
        title: `Filtrar análisis por Proyecto / Tarea: ${path.basename(doc.fileName)}`
      });

      if (!selection) {
        return; // User cancelled
      }

      let chosenFilter: FilterScope | undefined;

      if (selection.action === 'CUSTOM') {
        const userInput = await vscode.window.showInputBox({
          prompt: 'Ingrese el código de proyecto (ej. Q001) o tag de cambio (ej. CL03):',
          placeHolder: 'Q001 / CL03 / ALL',
          validateInput: (val) => {
            if (!val.trim()) return 'Debe ingresar un valor o ALL para todo el archivo.';
            return null;
          }
        });

        if (!userInput) return;
        const trimmed = userInput.trim().toUpperCase();
        if (trimmed !== 'ALL' && trimmed !== '*' && trimmed !== 'TODO' && trimmed.startsWith('Q')) {
          const exists = changeLog.some(c => isProjectCodeMatch(trimmed, c.projectId));
          if (!exists) {
            vscode.window.showWarningMessage(
              `El proyecto '${userInput.trim()}' no se encontró en la cabecera de ${path.basename(doc.fileName)}.`
            );
            return;
          }
        }
        chosenFilter = resolveUserFilterInput(userInput, changeLog);
      } else if (selection.filterScope) {
        chosenFilter = selection.filterScope;
      }

      if (chosenFilter) {
        linter.startFreshFileAnalysis(doc.uri, chosenFilter);
        reportProvider.clearOtherScopes(doc.uri, chosenFilter);
        const results = linter.analyze(doc, true, chosenFilter);
        updateStatusBar(doc);
        if (reportProvider.isOpen()) {
          const diagnostics = diagnosticCollection.get(doc.uri) || [];
          reportProvider.showReport(doc, Array.from(diagnostics), context.extensionPath, undefined, chosenFilter);
        }

        const diagCount = results.length;
        if (chosenFilter.type === 'ALL') {
          vscode.window.showInformationMessage(
            `Análisis de todo el archivo completado: ${diagCount} problemas encontrados.`
          );
        } else {
          vscode.window.showInformationMessage(
            `Análisis para proyecto ${chosenFilter.label} completado: ${diagCount} problemas encontrados.`
          );
        }
      }
    })
  );

  function getActiveOrVisibleRpgEditor(): vscode.TextEditor | undefined {
    const active = vscode.window.activeTextEditor;
    if (active && isRpgFile(active.document)) {
      return active;
    }
    const visibleRpg = vscode.window.visibleTextEditors.filter(e => isRpgFile(e.document));
    if (visibleRpg.length === 1) {
      return visibleRpg[0];
    }
    return undefined;
  }

  function resolveReportFilter(): { activeFilter?: FilterScope; uriPredicate: (uri: vscode.Uri) => boolean } {
    const editor = getActiveOrVisibleRpgEditor();
    const editorFilter = editor
      ? linter.getActiveFilter(editor.document.uri)
      : undefined;
    const batchFilter = linter.getBatchFilter();
    const activeFilter = (batchFilter && (!editorFilter || isFilterScopeMatching(editorFilter, batchFilter)))
      ? batchFilter
      : (editorFilter || batchFilter || linter.lastActiveFilter);
    const uriPredicate = (uri: vscode.Uri) => linter.doesUriMatchFilter(uri, activeFilter);
    return { activeFilter, uriPredicate };
  }

  // Command: Show report (single file or multi-file source file report)
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.showReport', () => {
      const editor = getActiveOrVisibleRpgEditor();
      const batchScopeId = linter.getBatchScopeId();
      let { activeFilter, uriPredicate } = resolveReportFilter();
      let allItems = getAllDiagnostics(diagnosticCollection, uriPredicate);

      // If no items matched and an RPG editor is open (without an active batch context),
      // ensure the open RPG document has been analyzed
        if (allItems.length === 0 && editor && !linter.getBatchFilter() && !batchScopeId) {
          linter.analyze(editor.document, true, activeFilter);
          ({ activeFilter, uriPredicate } = resolveReportFilter());
          allItems = getAllDiagnostics(diagnosticCollection, uriPredicate);
        }

        if (allItems.length === 0) {
          if (batchScopeId && reportProvider.hasScopeHistory(undefined, activeFilter, batchScopeId)) {
            reportProvider.showGlobalReport(diagnosticCollection, context.extensionPath, activeFilter, uriPredicate, batchScopeId);
            return;
          }
          if (editor && (!linter.getBatchFilter() || linter.doesUriMatchFilter(editor.document.uri, activeFilter))) {
            reportProvider.showReport(editor.document, [], context.extensionPath, undefined, activeFilter);
            return;
          }
          vscode.window.showWarningMessage('No hay problemas para generar el reporte.');
          return;
        }

        const fileUris = new Set(allItems.map(i => i.uri.toString().toLowerCase()));
        const editorUriLower = editor?.document.uri.toString().toLowerCase();

          if (batchScopeId || fileUris.size > 1 || !editor || !editorUriLower || !fileUris.has(editorUriLower)) {
            reportProvider.showGlobalReport(diagnosticCollection, context.extensionPath, activeFilter, uriPredicate, batchScopeId);
          } else {
            let diagnostics = diagnosticCollection.get(editor.document.uri);
            if ((!diagnostics || diagnostics.length === 0) && allItems.length > 0) {
              diagnostics = diagnosticCollection.get(allItems[0].uri);
            }
            reportProvider.showReport(editor.document, Array.from(diagnostics || []), context.extensionPath, undefined, activeFilter);
          }
        })
  );

  // Command: Export all problems in Problems tab to CSV
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.exportExcel', async () => {
      const { uriPredicate } = resolveReportFilter();
      const items = getAllDiagnostics(diagnosticCollection, uriPredicate);
      await exportDiagnosticsToCSV(items);
    })
  );

  // Command: Show Settings UI
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.showSettings', () => {
      showSettingsUI(context);
    })
  );

  // Command: Analyze IBM i source physical file
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.analyzeIBMiSourceFile', async (node?: any) => {
      try {
        await runIBMiAnalysis(node, linter, diagnosticCollection, reportProvider);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        outputChannel.error(`Error durante el análisis por lotes en IBM i: ${msg}`);
        vscode.window.showErrorMessage(`Error durante el análisis por lotes en IBM i: ${msg}`);
      }
    })
  );

  // Analyze already open RPG files after extension activation completes
  setImmediate(() => {
    vscode.workspace.textDocuments.forEach((doc) => {
      if (shouldAutoAnalyze(doc)) {
        linter.analyze(doc);
      }
    });
  });

  // Clean up session ignores and active filter when the RPG file is closed
  context.subscriptions.push(
    vscode.workspace.onDidCloseTextDocument((doc) => {
      const key = doc.uri.toString();
      const pendingTimer = debounceTimers.get(key);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        debounceTimers.delete(key);
      }
      linter.clearActiveFilter(doc.uri);
    })
  );

  // Register the Chat Participant
  registerChatParticipant(context);
}

function shouldAutoAnalyze(doc: vscode.TextDocument): boolean {
  if (linter && linter.isBatchAnalyzing) {
    return false;
  }
  if (!isRpgFile(doc)) {
    return false;
  }
  // If it's a remote member, only auto-analyze if it's visible in a text editor to avoid background noise
  if (doc.uri.scheme === 'member') {
    return vscode.window.visibleTextEditors.some(e => e.document.uri.toString() === doc.uri.toString());
  }
  return true;
}

export function deactivate() {
  if (diagnosticCollection) {
    diagnosticCollection.clear();
    diagnosticCollection.dispose();
  }
}
