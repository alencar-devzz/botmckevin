const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  ThumbnailBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ActionRowBuilder,
} = require("discord.js");
const { addBackButton, buildBackButton } = require("./backButton");
const {
  ACTIVITY_TYPES,
  PRESENCE_STATUS,
  CFG_KEY,
  STATUS_TEXT_MAX,
  activeKind,
  statusFields,
  missingFields,
} = require("../utils/botPresence");

// Mesmos ícones dos painéis de Tickets
const EMOJI = {
  edit: { name: "pencil4", id: "1579704719960580226" },
  gallery: { name: "galery2", id: "1579704882741514280" },
  trash: { name: "trash", id: "1576686145683718164" },
  back: { name: "return", id: "1576686097830781123" },
  home: { name: "home", id: "1576686016629051475" },
  categories: { name: "left2", id: "1576686022643814480" },
};

const DEFAULT_AVATAR = "https://cdn.discordapp.com/embed/avatars/0.png";

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));
const sep = () => new SeparatorBuilder();
const yesNo = (value) => (value ? "Definido" : "Não definido");

// Texto curto e seguro para mostrar dentro de `crase`
function short(value, max = 60) {
  if (!value) return "Não definido";
  const clean = String(value).replaceAll("`", "'").replaceAll("\n", " ");
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function button(customId, label, { style = ButtonStyle.Secondary, disabled = false } = {}) {
  return new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style).setDisabled(disabled);
}

function iconButton(customId, emoji, { style = ButtonStyle.Secondary, disabled = false } = {}) {
  return new ButtonBuilder().setCustomId(customId).setEmoji({ ...emoji }).setStyle(style).setDisabled(disabled);
}

// Linha de configuração: texto à esquerda, botão só com ícone à direita
function item(lines, customId, { emoji = EMOJI.edit, ...opts } = {}) {
  return new SectionBuilder()
    .addTextDisplayComponents(text(lines.join("\n")))
    .setButtonAccessory(iconButton(customId, emoji, opts));
}

// Texto à esquerda, foto à direita
function itemWithThumb(lines, url) {
  return new SectionBuilder()
    .addTextDisplayComponents(...lines.map(text))
    .setThumbnailAccessory(new ThumbnailBuilder().setURL(url || DEFAULT_AVATAR));
}

// ---------- Painel único da aparência ----------
//
// Uma embed só (um container) com o resumo no topo e, embaixo, um menu expansível (Collapsible, tipo 24) com
// todos os sistemas: Avatar e Banner, Prefixo, Nome e Status. Nada abre outra página: cada ação atualiza este mesmo
// painel e `open` mantém aberto o item que acabou de ser usado.
// O discord.js 14 ainda não tem builder para o Collapsible: o JSON entra no fim do container (mesmo método de ui/ticket.js).
// Docs: https://docs.discord.com/developers/components/reference#collapsible
//
// Limite do Discord: 40 componentes por mensagem (o Collapsible e o conteúdo dos itens contam). Pior caso (Status ativo
// com 3 campos): ~32. Confira a contagem antes de acrescentar botões.

const COLLAPSIBLE_TYPE = 24;

function withCollapsible(container, items) {
  const toJSON = container.toJSON.bind(container);
  container.toJSON = (...args) => {
    const json = toJSON(...args);
    json.components = [...(json.components ?? []), { type: COLLAPSIBLE_TYPE, items }];
    return json;
  };
  return container;
}

const collapsibleItem = (label, description, components, expanded) => ({
  label: label.slice(0, 100),
  description: String(description).replaceAll("`", "").slice(0, 100),
  expanded: Boolean(expanded),
  components: components.map((c) => c.toJSON()),
});

const row = (...components) => new ActionRowBuilder().addComponents(...components);

function avatarItem({ hasAvatar, hasBanner }, open) {
  return collapsibleItem(
    "Avatar e Banner",
    `Avatar: ${yesNo(hasAvatar)} · Banner: ${yesNo(hasBanner)}`,
    [
      text(`**Foto de perfil e capa do bot**\n-# png, jpg, gif ou webp (arquivo ou link). O Discord limita trocas frequentes.`),
      row(
        button("apar_avatar_set", "Definir avatar", { disabled: hasAvatar }),
        button("apar_avatar_del", "Remover avatar", { style: ButtonStyle.Danger, disabled: !hasAvatar }),
        button("apar_banner_set", "Definir banner", { disabled: hasBanner }),
        button("apar_banner_del", "Remover banner", { style: ButtonStyle.Danger, disabled: !hasBanner })
      ),
    ],
    open === "avatar"
  );
}

function prefixoItem({ prefix }, open) {
  const p = short(prefix, 5);
  return collapsibleItem(
    "Prefixo",
    `Atual: ${p}`,
    [
      item(
        [
          "**Prefixo dos comandos de texto**",
          `-# Atual: \`${p}\` · exemplos: \`${p}menu\` · \`${p}limpar\` · \`${p}regras\``,
          "-# Até 5 caracteres, sem espaços. Vale para este servidor.",
        ],
        "apar_prefixo_set"
      ),
    ],
    open === "prefixo"
  );
}

function nomeItem({ name }, open) {
  return collapsibleItem(
    "Nome",
    `Atual: ${short(name, 32)}`,
    [
      item(
        [
          "**Nome de exibição do bot**",
          `-# Atual: \`${short(name, 32)}\` · de 2 a 32 caracteres. O Discord limita trocas de nome com frequência.`,
        ],
        "apar_nome_set"
      ),
    ],
    open === "nome"
  );
}

// Status: um seletor escolhe o tipo (ou desativa); só um fica ativo por vez. Os campos são editados no próprio painel,
// sem modal: o botão pede para enviar o valor no chat (veja handlers/aparenciaHandlers.js).
function statusItem({ cfg, statusText, waiting }, open) {
  const active = activeKind(cfg);
  const lines = ["**Atividade exibida abaixo do nome**", `-# Só um status fica ativo por vez. Atual: \`${short(statusText)}\``];

  const components = [];
  if (active) {
    const fields = statusFields(active);
    lines.push(`-# ${ACTIVITY_TYPES[active].hint}`);
    lines.push(fields.map((f) => `**${f.label}:** \`${short(cfg[CFG_KEY[f.field]])}\``).join(" · "));
    const missing = missingFields(cfg);
    if (missing.length) lines.push(`-# Defina o(s) campo(s) pendente(s) para o status aparecer: **${missing.join(", ")}**.`);
    const waitingField = fields.find((f) => f.field === waiting);
    if (waitingField) {
      lines.push(`-# Envie no chat ${waitingField.ask} (até ${STATUS_TEXT_MAX} caracteres). Você tem 60s · digite \`cancelar\` para sair.`);
    }
  }
  components.push(text(lines.join("\n")));

  components.push(
    row(
      new StringSelectMenuBuilder()
        .setCustomId("apar_status_tipo")
        .setPlaceholder("Tipo de status")
        .addOptions([
          { label: "Sem status", description: "Desativa o status do bot", value: "none", default: !active },
          ...Object.entries(ACTIVITY_TYPES).map(([value, info]) => ({
            label: info.label,
            description: info.hint.slice(0, 100),
            value,
            default: value === active,
          })),
        ])
    )
  );

  if (active) {
    components.push(
      row(
        ...statusFields(active).map((f) =>
          button(`apar_st_edit:${f.field}`, f.label, { style: waiting === f.field ? ButtonStyle.Primary : ButtonStyle.Secondary })
        )
      )
    );
    components.push(
      row(
        new StringSelectMenuBuilder()
          .setCustomId("apar_status_presenca")
          .setPlaceholder("Presença do bot")
          .addOptions(
            Object.entries(PRESENCE_STATUS).map(([value, pr]) => ({
              label: pr.label,
              description: pr.description,
              value,
              default: value === (cfg.presenceStatus || "online"),
            }))
          )
      )
    );
  }

  return collapsibleItem("Status", `${active ? ACTIVITY_TYPES[active].label : "Sem status"} · ${short(statusText, 50)}`, components, open === "status");
}

// state: { prefix, name, statusText, avatarURL, hasAvatar, hasBanner, cfg }
// opts:  { open: "avatar" | "prefixo" | "nome" | "status", waiting: campo esperando texto no chat }
function buildAparenciaPanel(state, { open = null, waiting = null } = {}) {
  const { prefix, name, statusText, avatarURL, hasAvatar, hasBanner } = state;
  const ctx = { ...state, waiting };

  const panel = new ContainerBuilder()
    .addTextDisplayComponents(
      text("## Aparência do bot"),
      text("-# Personalize a identidade do bot: avatar, banner, prefixo, nome e status. Abra um item abaixo para editar.")
    )
    .addSeparatorComponents(sep())
    .addSectionComponents(
      itemWithThumb(
        [
          [
            "**Visão geral**",
            `**Nome:** \`${short(name)}\` · **Prefixo:** \`${short(prefix)}\``,
            `**Status:** \`${short(statusText)}\``,
            `**Avatar:** \`${yesNo(hasAvatar)}\` · **Banner:** \`${yesNo(hasBanner)}\``,
          ].join("\n"),
        ],
        avatarURL
      )
    );

  withCollapsible(panel, [avatarItem(ctx, open), prefixoItem(ctx, open), nomeItem(ctx, open), statusItem(ctx, open)]);

  // Fora do container: Home (menu principal, com o botão Funções) e ⬅️ (aba de categorias)
  const nav = new ActionRowBuilder().addComponents(iconButton("back_main", EMOJI.home), iconButton("back_sistemas", EMOJI.categories));

  return [panel, nav];
}

module.exports = { buildAparenciaPanel };
