import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

const RULES = [
  { id: 'requireFree', label: 'Requerir formato FREE' },
  { id: 'namingConvention', label: 'Convenciones de nombres' },
  { id: 'deprecatedOpcodes', label: 'Opcodes obsoletos' },
  { id: 'copyLibrary', label: 'Librerías en /copy' },
  { id: 'copyrightComment', label: 'Aviso de copyright en comentarios' },
  { id: 'sqlInjection', label: 'Prevención de inyección SQL' },
  { id: 'indicatorLiteral', label: 'Literales en indicadores' },
  { id: 'ctlOptAz', label: 'Parámetros CTL-OPT' },
  { id: 'fileUsage', label: 'Uso de archivos (USAGE)' },
  { id: 'fileOpenClose', label: 'USROPN requiere OPEN y CLOSE explícitos' },
  { id: 'unusedDefinitions', label: 'Definiciones sin usar' },
  { id: 'unusedSubfields', label: 'Subcampos de DS sin usar' },
  { id: 'selectAsterisk', label: 'Uso de SELECT *' },
  { id: 'bifAssignment', label: 'Asignación de %FOUND/%EOF/%EQUAL' },
  { id: 'unusedSubroutines', label: 'Subrutinas sin usar' },
  { id: 'noKds', label: 'Uso de %KDS en búsquedas' },
  { id: 'requireInz', label: 'Inicialización con INZ' },
  { id: 'unusedProcedures', label: 'Procedimientos sin usar' },
  { id: 'blankLiteral', label: 'Literales de espacios en blanco' },
  { id: 'requireSelectOther', label: 'Cláusula OTHER con lógica en SELECT' },
  { id: 'nestingDepth', label: 'Anidamiento de estructuras de control' },
  { id: 'blockLength', label: 'Máximo de líneas por bloque de control' },
  { id: 'requireIfElse', label: 'Cláusula ELSE obligatoria en IF...ELSEIF' },
  { id: 'arithmeticOverflow', label: 'Desbordamiento en operaciones aritméticas (+, -, *, /, **)' },
  { id: 'sqlMaxJoins', label: 'Límite de JOINs en sentencias SQL' },
  { id: 'avoidDynamicSql', label: 'Evitar SQL dinámico (PREPARE / EXECUTE IMMEDIATE)' },
  { id: 'sqlSetOptionDatfmt', label: 'Definir SET OPTION DATFMT = *ISO en SQLRPGLE con fechas' },
  { id: 'requireChangeTag', label: 'Etiqueta de cambio (CLxx / Proyecto) en líneas modificadas' },
  { id: 'cUnsafeFunctions', label: 'Funciones inseguras en programas C (gets, strcpy, sprintf, scanf, printf...)' }
];

export async function showSettingsUI(context: vscode.ExtensionContext) {
  const panel = vscode.window.createWebviewPanel(
    'intelliQASettings',
    'Configuración IntelliQA',
    vscode.ViewColumn.One,
    {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.file(path.join(context.extensionPath, 'resources'))]
    }
  );

  try {
    const htmlPath = path.join(context.extensionPath, 'resources', 'webviews', 'settings.html');
    let htmlContent = await fs.promises.readFile(htmlPath, 'utf8');

    const config = vscode.workspace.getConfiguration('intelliQA');
    const nonce = Array.from({ length: 32 }, () =>
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 62)]
    ).join('');

    const cards = RULES.map(rule => {
      const checked = config.get<boolean>(`rules.${rule.id}`) ? 'checked' : '';
      const severity = config.get<string>(`severity.${rule.id}`, 'warning');

      let extraInputs = '';
      if (rule.id === 'nestingDepth') {
        const maxDepth = config.get<number>('maxNestingDepth', 4);
        const maxLoop = config.get<number>('maxLoopNesting', 3);
        extraInputs = `
        <div class="rule-extra-options" style="display: flex; gap: 16px; margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--vscode-widget-border, rgba(130,130,130,0.15)); font-size: 12px; color: var(--vscode-descriptionForeground);">
          <label style="display: flex; align-items: center; gap: 6px;">
            <span>Máx. anidación combinada:</span>
            <input type="number" id="maxNestingDepth" value="${maxDepth}" min="1" max="10" style="width: 50px; background: var(--vscode-input-background, #252526); color: var(--vscode-input-foreground, #cccccc); border: 1px solid var(--vscode-input-border, #3c3c3c); border-radius: 3px; padding: 2px 6px; outline: none;" />
          </label>
          <label style="display: flex; align-items: center; gap: 6px;">
            <span>Máx. bucles anidados:</span>
            <input type="number" id="maxLoopNesting" value="${maxLoop}" min="1" max="10" style="width: 50px; background: var(--vscode-input-background, #252526); color: var(--vscode-input-foreground, #cccccc); border: 1px solid var(--vscode-input-border, #3c3c3c); border-radius: 3px; padding: 2px 6px; outline: none;" />
          </label>
        </div>`;
      }

      if (rule.id === 'blockLength') {
        const maxLines = config.get<number>('maxBlockLines', 15);
        extraInputs = `
        <div class="rule-extra-options" style="display: flex; gap: 16px; margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--vscode-widget-border, rgba(130,130,130,0.15)); font-size: 12px; color: var(--vscode-descriptionForeground);">
          <label style="display: flex; align-items: center; gap: 6px;">
            <span>Máx. líneas por bloque:</span>
            <input type="number" id="maxBlockLines" value="${maxLines}" min="5" max="100" style="width: 50px; background: var(--vscode-input-background, #252526); color: var(--vscode-input-foreground, #cccccc); border: 1px solid var(--vscode-input-border, #3c3c3c); border-radius: 3px; padding: 2px 6px; outline: none;" />
          </label>
        </div>`;
      }

      if (rule.id === 'sqlMaxJoins') {
        const maxJoins = config.get<number>('maxSqlJoins', 3);
        extraInputs = `
        <div class="rule-extra-options" style="display: flex; gap: 16px; margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--vscode-widget-border, rgba(130,130,130,0.15)); font-size: 12px; color: var(--vscode-descriptionForeground);">
          <label style="display: flex; align-items: center; gap: 6px;">
            <span>Máx. JOINs por sentencia:</span>
            <input type="number" id="maxSqlJoins" value="${maxJoins}" min="1" max="20" style="width: 50px; background: var(--vscode-input-background, #252526); color: var(--vscode-input-foreground, #cccccc); border: 1px solid var(--vscode-input-border, #3c3c3c); border-radius: 3px; padding: 2px 6px; outline: none;" />
          </label>
        </div>`;
      }

      return `
      <div class="rule-card" style="flex-direction: column; align-items: stretch;">
        <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
          <div class="rule-header">
            <label class="switch-container">
              <input type="checkbox" id="${rule.id}-enable" ${checked} />
              <span class="slider"></span>
            </label>
            <span class="rule-label">${rule.label}</span>
          </div>
          <div class="rule-severity">
            <label for="${rule.id}-severity">Severidad</label>
            <select id="${rule.id}-severity" class="severity-select">
              <option value="error" ${severity === 'error' ? 'selected' : ''}>Error</option>
              <option value="warning" ${severity === 'warning' ? 'selected' : ''}>Warning</option>
              <option value="information" ${severity === 'information' ? 'selected' : ''}>Info</option>
              <option value="hint" ${severity === 'hint' ? 'selected' : ''}>Hint</option>
            </select>
          </div>
        </div>
        ${extraInputs}
      </div>`;
    }).join('');

    htmlContent = htmlContent
      .replace(/\{\{nonce\}\}/g, nonce)
      .replace('{{cards}}', cards);

    panel.webview.html = htmlContent;
  } catch (err) {
    vscode.window.showErrorMessage(`Error al cargar la interfaz de configuración: ${(err as Error).message}`);
  }

  panel.webview.onDidReceiveMessage(
    async message => {
      if (message.command !== 'saveConfig') { return; }

      try {
        const { rules: rulesData, severities: severitiesData, extraNumbers: extraNumbersData } = message.data;
        const config = vscode.workspace.getConfiguration('intelliQA');

        const validRuleIds = new Set(RULES.map(r => r.id));

        for (const key of Object.keys(rulesData)) {
          if (validRuleIds.has(key)) {
            await config.update(`rules.${key}`, !!rulesData[key], vscode.ConfigurationTarget.Global);
          }
        }
        for (const key of Object.keys(severitiesData)) {
          if (validRuleIds.has(key)) {
            const severityVal = severitiesData[key];
            if (['error', 'warning', 'information', 'hint'].includes(severityVal)) {
              await config.update(`severity.${key}`, severityVal, vscode.ConfigurationTarget.Global);
            }
          }
        }

        if (extraNumbersData) {
          if (typeof extraNumbersData.maxNestingDepth === 'number' && !isNaN(extraNumbersData.maxNestingDepth)) {
            await config.update('maxNestingDepth', extraNumbersData.maxNestingDepth, vscode.ConfigurationTarget.Global);
          }
          if (typeof extraNumbersData.maxLoopNesting === 'number' && !isNaN(extraNumbersData.maxLoopNesting)) {
            await config.update('maxLoopNesting', extraNumbersData.maxLoopNesting, vscode.ConfigurationTarget.Global);
          }
          if (typeof extraNumbersData.maxBlockLines === 'number' && !isNaN(extraNumbersData.maxBlockLines)) {
            await config.update('maxBlockLines', extraNumbersData.maxBlockLines, vscode.ConfigurationTarget.Global);
          }
          if (typeof extraNumbersData.maxSqlJoins === 'number' && !isNaN(extraNumbersData.maxSqlJoins)) {
            await config.update('maxSqlJoins', extraNumbersData.maxSqlJoins, vscode.ConfigurationTarget.Global);
          }
        }

        vscode.window.showInformationMessage('Configuración de IntelliQA guardada exitosamente.');
      } catch {
        vscode.window.showErrorMessage('Error al guardar la configuración.');
      }
    },
    undefined,
    context.subscriptions
  );
}

