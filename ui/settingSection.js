const {
  SectionBuilder,
  TextDisplayBuilder,
  ContainerBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");

// Ajuste em formato de seção: título + descrição curta à esquerda e UM botão ao lado.
// Usado nos painéis de configuração do /menu no lugar das fileiras de botões.

// Mesmos ícones de ligado/desligado das listas do /menu
const ON_EMOJI = { name: "on3", id: "1576686157457264662" };
const OFF_EMOJI = { name: "off3", id: "1576686163555524619" };

const clip = (value, max) => {
  const s = String(value ?? "");
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

// accessory: ButtonBuilder
function setting(title, desc, accessory) {
  const body = desc ? `**${clip(title, 80)}**\n-# ${clip(desc, 140)}` : `**${clip(title, 80)}**`;
  return new SectionBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(body))
    .setButtonAccessory(accessory);
}

// Liga/desliga: o botão mostra o estado atual (Sim/Não), verde quando ligado
function toggleSetting(customId, title, desc, on, { disabled = false, onLabel = "Sim", offLabel = "Não" } = {}) {
  return setting(
    title,
    desc,
    new ButtonBuilder()
      .setCustomId(customId)
      .setEmoji(on ? ON_EMOJI : OFF_EMOJI)
      .setLabel(on ? onLabel : offLabel)
      .setStyle(on ? ButtonStyle.Success : ButtonStyle.Secondary)
      .setDisabled(Boolean(disabled))
  );
}

// Ajuste que abre algo ou troca de valor: o botão mostra o valor atual ou a ação
function actionSetting(customId, title, desc, label, style = ButtonStyle.Secondary, disabled = false) {
  return setting(
    title,
    desc,
    new ButtonBuilder()
      .setCustomId(customId)
      .setLabel(clip(label, 80))
      .setStyle(style)
      .setDisabled(Boolean(disabled))
  );
}

// Liga/desliga do sistema inteiro: o botão é a AÇÃO (Desativar vermelho / Ativar verde)
function powerSetting(customId, title, desc, on) {
  return actionSetting(customId, title, desc, on ? "Desativar" : "Ativar", on ? ButtonStyle.Danger : ButtonStyle.Success);
}

// Junta textos seguidos de cada container num só (o Discord limita a 40 componentes por mensagem,
// e cada seção já gasta 3). O conteúdo continua o mesmo, só some a quebra em vários blocos.
function pack(containers) {
  for (const container of containers) {
    if (!(container instanceof ContainerBuilder)) continue;
    const merged = [];
    for (const item of container.components) {
      const last = merged[merged.length - 1];
      if (
        item instanceof TextDisplayBuilder &&
        last instanceof TextDisplayBuilder &&
        String(last.data.content).length + String(item.data.content).length < 3800
      ) {
        last.setContent(`${last.data.content}\n${item.data.content}`);
        continue;
      }
      merged.push(item);
    }
    container.components.splice(0, container.components.length, ...merged);
  }
  return containers;
}

module.exports = { setting, toggleSetting, actionSetting, powerSetting, pack };
