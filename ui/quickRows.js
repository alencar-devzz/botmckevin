const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  ActionRowBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
} = require("discord.js");
const { addCollapsible } = require("../utils/collapsible");

// Helpers de layout dos "Ajustes rápidos" do /menu.
// Em vez de um bloco único com todos os botões colados, cada opção principal vira
// uma linha própria (título em negrito + mini descrição + botão ao lado) e o resto
// é dividido em containers com subtítulo.

const td = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));

// Container novo com subtítulo em negrito e mini descrição logo abaixo.
function group(title, desc) {
  return new ContainerBuilder().addTextDisplayComponents(td(desc ? `**${title}**\n-# ${desc}` : `**${title}**`));
}

// Uma opção por linha: texto à esquerda, botão à direita.
function addSetting(container, title, desc, button) {
  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(td(desc ? `**${title}**\n-# ${desc}` : `**${title}**`))
      .setButtonAccessory(button)
  );
  return container;
}

// Botões em linhas curtas (padrão: 2 por linha), com respiro entre elas.
function addSpreadRows(container, buttons, perRow = 2) {
  const list = buttons.filter(Boolean);
  for (let i = 0; i < list.length; i += perRow) {
    if (i > 0) {
      container.addSeparatorComponents(
        new SeparatorBuilder().setDivider(false).setSpacing(SeparatorSpacingSize.Small)
      );
    }
    container.addActionRowComponents(new ActionRowBuilder().addComponents(...list.slice(i, i + perRow)));
  }
  return container;
}

function addDivider(container) {
  container.addSeparatorComponents(new SeparatorBuilder());
  return container;
}

const stateTag = (v) => (v ? "**ativado**" : "**desativado**");

// Em vez de um container por grupo (tudo empilhado na mesma mensagem), isto junta os grupos
// numa aba só: um select pra escolher o assunto + um container com só os botões da aba escolhida.
// groups: [{ key, title, desc, open?: true (abre direto ao escolher), sections?: [{ title, desc, button }], buttons?: [...ButtonBuilder] }] · current: key da aba ativa (padrão: a 1ª)
// Retorna [containerDoSelect, containerDaAbaAtiva] — sempre 2 containers, não importa quantos grupos existam.
// collapse = { open: custom_id da seta que continua aberta }: cada "section" vira uma seta que expande
function tabsGroup(customId, groups, current, perRow = 2, collapse = null) {
  // Grupos com open:true não têm conteúdo na aba: escolher a opção abre direto a tela/editor (o handler do select trata a chave)
  const all = groups.filter((g) => g?.open || g?.buttons?.length || g?.sections?.length);
  const list = all.filter((g) => !g.open);
  const active = list.find((g) => g.key === current) ?? list[0];

  const picker = new ContainerBuilder().addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(customId)
        .setPlaceholder("Escolha uma seção")
        .addOptions(
          all.map((g) => ({
            label: g.title.slice(0, 100),
            description: g.desc ? g.desc.slice(0, 100) : undefined,
            value: g.key,
            default: g.key === active?.key,
          }))
        )
    )
  );

  const content = group(active?.title, active?.desc);
  // sections: linhas "título + descrição + botão" (ex.: o botão que abre o editor de mensagem), antes dos botões soltos
  if (collapse && active?.sections?.length) {
    addArrows(content, active.sections, collapse.open);
  } else if (active?.sections?.length) {
    for (const s of active.sections) addSetting(content, s.title, s.desc, s.button);
  }
  if (active?.buttons?.length) addSpreadRows(content, active.buttons, perRow);

  return [picker, content];
}

// Uma seta por opção: nome e descrição na linha fechada, o botão aparece ao abrir
function addArrows(container, list, open) {
  addCollapsible(
    container,
    list.map((s) => ({
      label: s.title,
      description: s.desc,
      expanded: Boolean(open) && s.button.data.custom_id === open,
      components: [new ActionRowBuilder().addComponents(s.button)],
    }))
  );
  return container;
}

module.exports = { addArrows, group, addSetting, addSpreadRows, addDivider, stateTag, tabsGroup };
