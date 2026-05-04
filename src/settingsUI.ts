import * as vscode from 'vscode';

export function showSettingsUI(context: vscode.ExtensionContext) {
  const panel = vscode.window.createWebviewPanel(
    'intelliQASettings',
    'Configuración IntelliQA',
    vscode.ViewColumn.One,
    {
      enableScripts: true,
      retainContextWhenHidden: true
    }
  );

  const rules = [
    { id: 'dateAsChar', label: 'Fechas como CHAR' },
    { id: 'noIndicators', label: 'Uso de indicadores numéricos' },
    { id: 'requireFree', label: 'Requerir formato FREE' },
    { id: 'namingConvention', label: 'Convenciones de nombres' },
    { id: 'deprecatedOpcodes', label: 'Opcodes obsoletos' },
    { id: 'magicNumbers', label: 'Números mágicos' },
    { id: 'copyLibrary', label: 'Librerías en /copy' },
    { id: 'sqlInjection', label: 'Prevención de inyección SQL' },
    { id: 'timestampAsChar', label: 'Timestamps como CHAR' },
    { id: 'nullableFields', label: 'Campos ALWNULL sin indicadores' },
    { id: 'sqlDateFunctions', label: 'Uso de funciones de fecha SQL' },
    { id: 'indicatorLiteral', label: 'Literales en indicadores' },
    { id: 'ctlOptAz', label: 'Parámetros CTL-OPT' },
    { id: 'fileUsage', label: 'Uso de archivos (USAGE)' },
    { id: 'unusedDefinitions', label: 'Definiciones sin usar' },
    { id: 'selectAsterisk', label: 'Uso de SELECT *' },
    { id: 'bifAssignment', label: 'Asignación de %FOUND/%EOF/%EQUAL' },
    { id: 'unusedSubroutines', label: 'Subrutinas sin usar' },
    { id: 'noKds', label: 'Uso de %KDS en búsquedas' },
    { id: 'requireInz', label: 'Inicialización con INZ' }
  ];

  const config = vscode.workspace.getConfiguration('intelliQA');

  panel.webview.html = getWebviewContent(rules, config);

  panel.webview.onDidReceiveMessage(
    async message => {
      switch (message.command) {
        case 'saveConfig':
          try {
            for (const key of Object.keys(message.data)) {
              await config.update(`rules.${key}`, message.data[key], vscode.ConfigurationTarget.Global);
            }
            vscode.window.showInformationMessage('Configuración de IntelliQA guardada exitosamente.');
          } catch (e) {
            vscode.window.showErrorMessage('Error al guardar la configuración.');
          }
          return;
      }
    },
    undefined,
    context.subscriptions
  );
}

function getWebviewContent(rules: any[], config: vscode.WorkspaceConfiguration) {
  const checkboxes = rules.map(rule => {
    const isChecked = config.get<boolean>(`rules.${rule.id}`, true);
    return `
      <div class="rule-item">
        <label>
          <input type="checkbox" id="${rule.id}" ${isChecked ? 'checked' : ''} />
          ${rule.label}
        </label>
      </div>
    `;
  }).join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Configuración IntelliQA</title>
    <style>
        body {
            font-family: var(--vscode-font-family);
            color: var(--vscode-editor-foreground);
            background-color: var(--vscode-editor-background);
            padding: 20px;
        }
        .container {
            max-width: 600px;
            margin: 0 auto;
        }
        h1 {
            color: var(--vscode-textLink-foreground);
            border-bottom: 1px solid var(--vscode-panel-border);
            padding-bottom: 10px;
        }
        .rule-item {
            margin: 10px 0;
            padding: 10px;
            background: var(--vscode-textCodeBlock-background);
            border-radius: 4px;
            border: 1px solid var(--vscode-widget-border);
        }
        label {
            display: flex;
            align-items: center;
            cursor: pointer;
            font-size: 14px;
        }
        input[type="checkbox"] {
            margin-right: 10px;
            width: 16px;
            height: 16px;
            cursor: pointer;
        }
        .btn-save {
            background-color: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border: none;
            padding: 10px 20px;
            font-size: 14px;
            cursor: pointer;
            border-radius: 2px;
            margin-top: 20px;
            width: 100%;
            font-weight: bold;
        }
        .btn-save:hover {
            background-color: var(--vscode-button-hoverBackground);
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>Reglas de IntelliQA</h1>
        <p>Habilita o deshabilita las reglas de análisis para tu código RPG.</p>
        
        <form id="configForm">
            ${checkboxes}
            <button type="button" class="btn-save" onclick="save()">Guardar Configuración</button>
        </form>
    </div>

    <script>
        const vscode = acquireVsCodeApi();
        
        function save() {
            const data = {};
            const inputs = document.querySelectorAll('input[type="checkbox"]');
            inputs.forEach(input => {
                data[input.id] = input.checked;
            });
            
            vscode.postMessage({
                command: 'saveConfig',
                data: data
            });
            
            // Animación del botón
            const btn = document.querySelector('.btn-save');
            const originalText = btn.innerText;
            btn.innerText = 'Guardando...';
            setTimeout(() => {
                btn.innerText = originalText;
            }, 1000);
        }
    </script>
</body>
</html>`;
}
