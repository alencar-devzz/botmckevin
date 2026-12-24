const { decorateComponents } = require("../ui/breadcrumb");
const { record } = require("./navHistory");
const { attach } = require("./saveNotice");

// Intercepta as respostas (update, reply, editReply, followUp) de botões, selects e modais e passa os
// components por ui/breadcrumb.js: subtítulo "Painel > ..." no título e botão Voltar fora do container.
// Telas que não são do /menu não mudam. O /sorteio fica de fora de propósito (visual próprio).
const METHODS = ["update", "reply", "editReply", "followUp"];
// Só estas trocam a tela da própria mensagem: entram no histórico de navegação (utils/navHistory.js)
const SCREEN_METHODS = new Set(["update", "editReply"]);

function decorateOptions(options) {
  if (!options || typeof options !== "object" || !Array.isArray(options.components)) return options;
  try {
    return { ...options, components: decorateComponents(options.components) };
  } catch (err) {
    // Se algo der errado aqui, a tela original é enviada normalmente
    console.error("[MENU] Falha ao montar subtítulo/Voltar:", err?.message ?? err);
    return options;
  }
}

function installMenuDecorator(interaction) {
  if (interaction.__menuDecorated) return;
  if (String(interaction.customId ?? "").startsWith("sr:")) return;
  interaction.__menuDecorated = true;

  const rawEdit = interaction.editReply?.bind(interaction);

  for (const method of METHODS) {
    if (typeof interaction[method] !== "function") continue;
    const original = interaction[method].bind(interaction);
    interaction[method] = (options, ...rest) => {
      const decorated = decorateOptions(options);
      if (SCREEN_METHODS.has(method) && Array.isArray(decorated?.components)) record(interaction, decorated.components);
      const final = SCREEN_METHODS.has(method) ? attach(interaction, decorated, rawEdit) : decorated;
      return original(final, ...rest);
    };
  }
}

module.exports = { installMenuDecorator, decorateOptions };
