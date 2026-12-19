// Collapsible (seta que expande, tipo 24) dentro de um ContainerBuilder.
//
// O discord.js 14 ainda não tem builder para ele. Para o container continuar sendo validado normalmente,
// entra um texto de reserva no lugar e, na hora de gerar o JSON, ele é trocado pelo Collapsible.
//
// Regras do Discord: 1 a 10 itens por Collapsible; label 1-100 e description 1-100 caracteres, ambos em TEXTO PURO
// (não aceitam markdown, então "-#" e "**" não funcionam ali); cada item precisa de ao menos 1 componente.
// Abrir e fechar acontece só no cliente da pessoa e não envia interação ao bot.
// Os componentes dos itens contam no limite de 40 da mensagem (os itens em si, não).
const { TextDisplayBuilder } = require("discord.js");

const COLLAPSIBLE_TYPE = 24;

let counter = 0;

// items = [{ label, description?, expanded?, components: [ActionRowBuilder | TextDisplayBuilder | SectionBuilder | ...] }]
function addCollapsible(container, items) {
  if (!items.length || items.length > 10) throw new Error("Collapsible precisa de 1 a 10 itens.");

  const marker = `__collapsible_${++counter}__`;
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(marker));

  if (!container.__collapsibles) {
    container.__collapsibles = new Map();
    const toJSON = container.toJSON.bind(container);
    container.toJSON = (...args) => {
      const json = toJSON(...args);
      json.components = json.components.map((child) =>
        child.type === 10 && container.__collapsibles.has(child.content)
          ? container.__collapsibles.get(child.content)()
          : child
      );
      return json;
    };
  }

  container.__collapsibles.set(marker, () => ({
    type: COLLAPSIBLE_TYPE,
    items: items.map((item) => {
      const out = {
        label: String(item.label).slice(0, 100),
        components: item.components.map((c) => (typeof c?.toJSON === "function" ? c.toJSON() : c)),
      };
      if (item.description) out.description = String(item.description).slice(0, 100);
      if (item.expanded) out.expanded = true;
      return out;
    }),
  }));

  return container;
}

module.exports = { addCollapsible };
