import * as vscode from 'vscode';
import * as path from 'path';
import { IntelliQA } from './intelliQA';
import { RpgReportProvider } from './reportProvider';
import { IntelliQACodeActionProvider } from './codeActions';
import { registerChatParticipant } from './chatParticipant';
import { showSettingsUI } from './settingsUI';
import { runIBMiAnalysis } from './services/ibmiService';
import { getAllDiagnostics, exportDiagnosticsToCSV } from './exporter';
import { isRpgFile } from './helpers';
import {
  parseProjectChangeLog,
  resolveUserFilterInput,
  createForwardRangeFilter,
  FilterScope
} from './projectFilter';

let linter: IntelliQA;
let diagnosticCollection: vscode.DiagnosticCollection;
let reportProvider: RpgReportProvider;

export function activate(context: vscode.ExtensionContext) {
  console.log('IntelliQA activado');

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
        linter.analyze(doc, false);
      }
    })
  );

  // Analyze RPG file when it is saved and update baseline snapshot
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (shouldAutoAnalyze(doc)) {
        const lines: string[] = [];
        for (let i = 0; i < doc.lineCount; i++) {
          lines.push(doc.lineAt(i).text);
        }
        linter.updateOriginalLines(doc.uri, lines);
        linter.analyze(doc, false, true); // Always flat when saving
      }
    })
  );

  // Analyze when content changes (with debounce)
  let debounceTimer: NodeJS.Timeout;
  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (shouldAutoAnalyze(event.document)) {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          linter.analyze(event.document, false); // Always flat when actively editing
        }, 800);
      }
    })
  );

  // Analyze when the active text editor changes (e.g., when a file is newly opened/focused)
  // Always use flat mode so individual errors are visible when the user opens a file
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (editor && shouldAutoAnalyze(editor.document)) {
        linter.analyze(editor.document, false);
      }
      updateStatusBar(editor?.document);
    })
  );

  // Analyze when visible text editors change (e.g., side-by-side or layout updates)
  // Always use flat mode so individual errors are visible
  context.subscriptions.push(
    vscode.window.onDidChangeVisibleTextEditors((editors) => {
      editors.forEach(editor => {
        if (shouldAutoAnalyze(editor.document)) {
          linter.analyze(editor.document, false);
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
        linter.analyze(editor.document, false, true);
        updateStatusBar(editor.document);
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
        for (const entry of reversedLog) {
          const isSelected = activeFilter && activeFilter.type === 'SINGLE_PROJECT' && activeFilter.tags.has(entry.clTag.toUpperCase());
          items.push({
            label: `$(git-commit) ${entry.projectId} (${entry.clTag})`,
            description: `${entry.author} · ${entry.dateStr}`,
            detail: isSelected ? '✓ Actualmente seleccionado' : undefined,
            filterScope: {
              type: 'SINGLE_PROJECT',
              label: `${entry.projectId} (${entry.clTag})`,
              tags: new Set([entry.clTag.toUpperCase(), entry.projectId.toUpperCase()]),
              projectId: entry.projectId,
              fromDateStr: entry.dateStr
            }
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
              label: `$(history) Desde ${entry.clTag} (${entry.dateStr || entry.projectId}) en adelante...`,
              description: `Incluye cambios de ${entry.clTag} hasta el más reciente`,
              filterScope: createForwardRangeFilter(entry, changeLog)
            });
          }
        }
      }

      // 3. Custom entry option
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
          const exists = changeLog.some(c => c.projectId.toUpperCase() === trimmed);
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
        linter.setActiveFilter(doc.uri, chosenFilter);
        const results = linter.analyze(doc, false, true, chosenFilter);
        updateStatusBar(doc);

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

  // Command: Show report (single file or multi-file source file report)
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.showReport', () => {
      const allItems = getAllDiagnostics(diagnosticCollection);
      if (allItems.length === 0) {
        vscode.window.showWarningMessage('No hay problemas para generar el reporte.');
        return;
      }

      const fileCount = new Set(allItems.map(i => i.uri.toString())).size;
      const editor = vscode.window.activeTextEditor;

      if (fileCount > 1 || !editor || !isRpgFile(editor.document)) {
        reportProvider.showGlobalReport(diagnosticCollection, context.extensionPath);
      } else {
        const diagnostics = diagnosticCollection.get(editor.document.uri) || [];
        const activeFilter = linter.getActiveFilter(editor.document.uri);
        reportProvider.showReport(editor.document, Array.from(diagnostics), context.extensionPath, undefined, activeFilter);
      }
    })
  );

  // Command: Export all problems in Problems tab to CSV
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.exportExcel', async () => {
      const items = getAllDiagnostics(diagnosticCollection);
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
      await runIBMiAnalysis(node, linter, diagnosticCollection);
    })
  );

  // Command: Ignore rule temporarily in-memory (per session/editor)
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.ignoreRule', async (uri: vscode.Uri, ruleId: string) => {
      const relPath = vscode.workspace.asRelativePath(uri);
      if (!linter.hasSessionIgnore(relPath, ruleId)) {
        linter.addSessionIgnore(relPath, ruleId);
        vscode.window.showInformationMessage(`Ignorada regla ${ruleId} temporalmente para el archivo ${relPath} (se restablecerá al cerrar el archivo).`);

        // Re-analyze document to update diagnostics
        const doc = vscode.workspace.textDocuments.find(d => d.uri.toString() === uri.toString());
        if (doc) {
          linter.analyze(doc);
        }
      }
    })
  );

  // Register Code Actions Provider for RPGLE files (supporting all schemes like file, member, etc.)
  context.subscriptions.push(
    vscode.languages.registerCodeActionsProvider(
      { language: 'rpgle' },
      new IntelliQACodeActionProvider(),
      {
        providedCodeActionKinds: IntelliQACodeActionProvider.providedCodeActionKinds
      }
    )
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
