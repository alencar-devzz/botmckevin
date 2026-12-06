const {
  SectionBuilder,
  TextDisplayBuilder,
  ContainerBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");

// Ajustes do /menu no estilo da Bya: título em negrito + descrição curta à esquerda e um botão só de ícone à direita.

const ICON = {
  on: { name: "on3", id: "1576686157457264662" },
  off: { name: "off3", id: "1576686163555524619" },
  arrow: { name: "right2", id: "1576686028587012217" },
  back: { name: "left2", id: "1576686022643814480" },
  edit: { name: "pencil2", id: "1576686067791298772" },
  gear: { name: "settings", id: "1576686034345787493" },
  trash: { name: "trash", id: "1576686145683718164" },
  reset: { name: "reload2", id: "1576686116386381984" },
  search: { name: "lupa", id: "1576686122501808438" },
  send: { name: "send", id: "1576686091761885218" },
  member: { name: "member", id: "1576685957745352939" },
  note: { name: "note", id: "1576685963382489248" },
};

const clip = (value, max) => {
  const s = String(value ?? "");
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));

// Botão só de ícone
function iconButton(customId, emoji, style = ButtonStyle.Secondary, disabled = false) {
  return new ButtonBuilder()
    .setCustomId(customId)
    .setEmoji(emoji)
    .setStyle(style)
    .setDisabled(Boolean(disabled));
}

// Ligar/desligar mostrado como chave (ícone on/off)
const toggleButton = (customId, on, disabled = false) =>
  iconButton(customId, on ? ICON.on : ICON.off, ButtonStyle.Secondary, disabled);

// "**Título** · valor" na primeira linha e a descrição pequena embaixo
function body(title, value, desc) {
  const head = value ? `**${clip(title, 70)}** · ${clip(value, 60)}` : `**${clip(title, 80)}**`;
  return desc ? `${head}\n-# ${clip(desc, 140)}` : head;
}

function setting(title, value, desc, accessory) {
  return new SectionBuilder().addTextDisplayComponents(text(body(title, value, desc))).setButtonAccessory(accessory);
}

// Liga/desliga: chave à direita
function toggleSetting(customId, title, desc, on, { disabled = false } = {}) {
  return setting(title, null, desc, toggleButton(customId, on, disabled));
}

// Abre outra tela (seta) ou edita um valor (lápis). value = valor atual, mostrado ao lado do título
function linkSetting(customId, title, desc, { value = null, icon = ICON.arrow, style = ButtonStyle.Secondary, disabled = false } = {}) {
  return setting(title, value, desc, iconButton(customId, icon, style, disabled));
}

// Cabeçalho do painel: título + descrição curta e, no canto direito, a chave de ligar/desligar o sistema
function headerSection(title, desc, power = null) {
  const container = new ContainerBuilder();
  const content = desc ? `### ${title}\n-# ${clip(desc, 160)}` : `### ${title}`;
  if (!power) return container.addTextDisplayComponents(text(content));
  return container.addSectionComponents(
    new SectionBuilder().addTextDisplayComponents(text(content)).setButtonAccessory(toggleButton(power.id, power.on))
  );
}

// Passa o resumo ("Situação atual") para dentro do container do título, como nas telas da Bya
function absorb(header, status) {
  const items = status.components.filter(
    (c) => !(c instanceof TextDisplayBuilder && /^\*\*Situação atual\*\*$/.test(String(c.data.content).trim()))
  );
  header.components.push(...items);
  return header;
}

// Junta textos seguidos de cada container num só (o Discord limita a 40 componentes por mensagem)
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

module.exports = { ICON, iconButton, toggleButton, setting, toggleSetting, linkSetting, headerSection, absorb, pack };
