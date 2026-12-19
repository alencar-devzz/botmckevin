// Compatibilidade com o Overflow Menu (menu de três pontos, tipo 25) do Discord.
//
// Clicar num item do menu (Menu Action Item, tipo 26) chega como uma interação de componente com
// data.component_type = 26 e o custom_id do item. O discord.js 14 ainda não conhece esse tipo e simplesmente
// descartaria a interação ("unknown type"), o que mostraria "Esta interação falhou" para quem clicou.
//
// Como o item se comporta igual a um botão (mesmo formato de payload, mesmas respostas), o evento "raw" -
// que o discord.js emite ANTES de processar o pacote - troca o tipo 26 por 2 (botão). Daí em diante o clique
// passa pelo fluxo normal de botões (buttonHandlers.js), pelo custom_id do item.
//
// Se um dia o discord.js passar a tratar o tipo 26 por conta própria, este arquivo pode ser removido.
const MENU_ACTION_ITEM = 26;
const BUTTON = 2;
const MESSAGE_COMPONENT = 3; // InteractionType.MessageComponent

module.exports = {
  name: "raw",
  execute(packet) {
    if (packet?.t !== "INTERACTION_CREATE") return;
    const interaction = packet.d;
    if (interaction?.type !== MESSAGE_COMPONENT) return;
    if (interaction.data?.component_type === MENU_ACTION_ITEM) interaction.data.component_type = BUTTON;
  },
};
