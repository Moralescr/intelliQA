import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

interface Skill {
  command: string;
  prompt: string;
}

export function registerChatParticipant(context: vscode.ExtensionContext) {
  // Check if Chat API is supported in the current environment
  if (typeof vscode.chat === 'undefined') {
    console.warn('El API de Chat de VS Code no está disponible en este entorno.');
    return;
  }

  // Create the chat participant
  const participant = vscode.chat.createChatParticipant('intelliQA', async (request, _contextChat, response, token) => {
    // Load skills dynamically from resources/skills/ folder so changes are applied instantly
    let skills: Skill[] = [];
    try {
      const skillsFolder = path.join(context.extensionPath, 'resources', 'skills');
      if (fs.existsSync(skillsFolder)) {
        const files = fs.readdirSync(skillsFolder);
        for (const file of files) {
          if (file.endsWith('.md')) {
            const filePath = path.join(skillsFolder, file);
            const content = fs.readFileSync(filePath, 'utf8').trim();
            const command = path.basename(file, '.md').toLowerCase();
            if (content) {
              skills.push({ command, prompt: content });
            }
          }
        }
      }
    } catch (err) {
      response.markdown(`Error al leer la carpeta de habilidades \`resources/skills\`: ${(err as Error).message}`);
      return;
    }

    // Match the skill
    // Can be triggered via a slash command (e.g. /explicar) or by typing the command directly (e.g. @intelliQA documentar)
    let matchedSkill: Skill | undefined;
    let userMessage = request.prompt.trim();

    const reqCommand = request.command;
    if (reqCommand) {
      matchedSkill = skills.find(s => s.command === reqCommand.toLowerCase());
    } else {
      const words = userMessage.split(/\s+/);
      const firstWord = words[0].toLowerCase();
      matchedSkill = skills.find(s => s.command === firstWord);
      if (matchedSkill) {
        userMessage = words.slice(1).join(' ').trim();
      }
    }

    // Fallback if no skill is matched
    if (!matchedSkill) {
      const availableCommands = skills.map(s => `- \`/${s.command}\` o escribiendo \`@intelliQA ${s.command}\``).join('\n');
      response.markdown(`¡Hola! Soy el asistente inteligente de **IntelliQA**.\n\nNo he detectado un comando o habilidad válida en tu consulta.\n\n**Habilidades disponibles (cargadas desde \`resources/skills/\`)**:\n${availableCommands}`);
      return;
    }

    // Get active editor selection or full document content
    const activeEditor = vscode.window.activeTextEditor;
    if (!activeEditor) {
      response.markdown('Abre un archivo RPG en el editor antes de enviar la consulta al asistente.');
      return;
    }

    const document = activeEditor.document;
    const selection = activeEditor.selection;
    const codeSnippet = selection.isEmpty ? document.getText() : document.getText(selection);

    response.progress(`Ejecutando habilidad *${matchedSkill.command}*...`);

    try {
      // Query the available chat models
      const models = await vscode.lm.selectChatModels();
      if (models.length === 0) {
        response.markdown('No se encontró ningún modelo de lenguaje activo en VS Code. Asegúrate de tener habilitado un proveedor de modelos de IA (como GitHub Copilot, Gemini u otros).');
        return;
      }
      const model = models[0];

      // Prepend the skill prompt context inside the user query
      const userContent = `${matchedSkill.prompt}\n\nCódigo fuente RPG:\n\`\`\`rpgle\n${codeSnippet}\n\`\`\`\n\nInstrucción adicional del usuario: ${userMessage || 'Ninguna'}`;
      const messages = [
        new vscode.LanguageModelChatMessage(
          vscode.LanguageModelChatMessageRole.User,
          userContent
        )
      ];

      const chatResponse = await model.sendRequest(messages, {}, token);
      for await (const fragment of chatResponse.text) {
        response.markdown(fragment);
      }
    } catch (err) {
      response.markdown(`Error al procesar la respuesta de IA: ${(err as Error).message}`);
    }
  });

  // Load the icon of the extension for the chat participant
  const iconPath = path.join(context.extensionPath, 'icon.png');
  if (fs.existsSync(iconPath)) {
    participant.iconPath = vscode.Uri.file(iconPath);
  }

  context.subscriptions.push(participant);
}
