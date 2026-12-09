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
  ChannelSelectMenuBuilder,
  ChannelType,
  ActionRowBuilder,
  StringSelectMenuBuilder,
} = require("discord.js");
const { EMOJIS, emojiMarkup, resolveEmoji } = require("../utils/post/emojis");
const {
  KEYS,
  DEFAULT_BUTTONS,
  DEFAULT_ORDER,
  DEFAULT_COMMENT_DELETE_PLACEHOLDER,
  DEFAULT_COMMENT_DELETE_TEXT,
} = require("../utils/post/store");

const BUTTON_LABELS = {
  like: "Curtir",
  comment: "Comentar",
  view: "Ver comentários/curtidas",
  delete: "Excluir",
};
const STYLE_LABELS = {
  secondary: "Cinza (sem cor)",
  primary: "Azul",
  success: "Verde",
  danger: "Vermelho",
};
const STYLE_MAP = {
  secondary: ButtonStyle.Secondary,
  primary: ButtonStyle.Primary,
  success: ButtonStyle.Success,
  danger: ButtonStyle.Danger,
};
const POSITION_LABELS = {
  top: "Topo (canto direito da embed)",
  bottom: "Rodapé (linha de botões)",
};

// Config padrão usada quando nenhuma é passada
const FALLBACK_CFG = {
  buttons: DEFAULT_BUTTONS,
  order: DEFAULT_ORDER,
  rowPosition: "below",
  commentDelete: { enabled: true, placeholder: null, text: null, emoji: null },
};

const PER_PAGE = 3; // comentários/curtidas por página
const DEFAULT_AVATAR = "https://cdn.discordapp.com/embed/avatars/0.png";

const text = (content) => new TextDisplayBuilder().setContent(content);
const clip = (value, max) => String(value ?? "").slice(0, max);

// ---------- Painel de configuração (Comunidade e interação → Posts e Instagram) ----------

const ON = { name: "on4", id: "1579996428456034514" };
const OFF = { name: "off4", id: "1579996465475100862" };
const GEAR = { name: "settings2", id: "1579714999436185761" };
const RELOAD = { name: "reload2", id: "1576686116386381984" };
const TRASH = { name: "trash", id: "1576686145683718164" };
const mk = (e) => `<:${e.name}:${e.id}>`;
const dot = (on) => mk(on ? ON : OFF);

const TEMPLATE_LABELS = { container: "container", text: "texto" };

function feedState(feed) {
  if (!feed.channelId) return "Sem canal";
  return feed.enabled ? "Ativo" : "Desativado";
}

function navRow(backId, refreshId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(backId).setLabel("Voltar").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(refreshId).setEmoji({ ...RELOAD }).setStyle(ButtonStyle.Secondary)
  );
}

// ---------- Tela 1: Feeds do Instagram (lista) ----------

function buildFeedsPanel(guild, cfg, maxFeeds = 10) {
  const count = cfg.feeds.length;

  const header = new ContainerBuilder()
    .addTextDisplayComponents(text("## Feeds do Instagram"))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text(`**${count} feed(s)** · cada painel possui canal, regras e publicação próprios.`)
    );

  const mine = new ContainerBuilder().addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text("### Seus feeds\nEscolha um painel ou crie outro feed independente."))
      .setButtonAccessory(
        new ButtonBuilder()
          .setCustomId("pcfg_create")
          .setLabel("Criar")
          .setStyle(ButtonStyle.Success)
          .setDisabled(count >= maxFeeds)
      )
  );
  if (count) {
    mine.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId("pcfg_feed")
          .setPlaceholder("Escolha um feed para gerenciar...")
          .addOptions(
            cfg.feeds.slice(0, 25).map((feed) => {
              const channel = feed.channelId ? guild.channels.cache.get(feed.channelId) : null;
              return {
                label: clip(feed.name, 100),
                description: clip(`${feedState(feed)}${channel ? ` · #${channel.name}` : ""}`, 100),
                value: feed.id,
              };
            })
          )
      )
    );
  } else {
    mine.addTextDisplayComponents(text("-# Nenhum feed criado ainda. Toque em Criar para começar."));
  }

  const del = cfg.commentDelete;
  const look = new ContainerBuilder()
    .addTextDisplayComponents(
      text("### Aparência dos posts\nBotões e menu de comentário. Vale para todos os feeds.")
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId("pcfg_pick")
          .setPlaceholder("Editar um botão do post...")
          .addOptions(
            KEYS.map((key) => ({
              label: BUTTON_LABELS[key],
              description: `Cor: ${STYLE_LABELS[cfg.buttons[key].style]} · ${
                cfg.buttons[key].position === "top" ? "Topo" : "Rodapé"
              }`,
              value: key,
            }))
          )
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId("pcfg_look")
          .setPlaceholder("Ajustar linha de botões e menu...")
          .addOptions(
            {
              label: `Linha de botões: ${cfg.rowPosition === "above" ? "acima" : "abaixo"} da mídia`,
              description: "Toque para mover a linha para o outro lado.",
              value: "row",
            },
            {
              label: `Menu de remover comentário: ${del.enabled ? "ativo" : "desativado"}`,
              description: del.enabled ? "Toque para desativar." : "Toque para ativar.",
              value: "cdel_toggle",
            },
            { label: "Personalizar menu de comentário", description: "Texto do menu, aviso e emoji.", value: "cdel_edit" },
            { label: "Restaurar aparência padrão", description: "Botões, posição e menu de comentário.", value: "reset" }
          )
      )
    );

  return [header, mine, look, navRow("back_comunidade", "pcfg_refresh")];
}

// ---------- Tela 2: painel de um feed ----------

function buildFeedPanel(guild, feed) {
  const ready = Boolean(feed.channelId);
  const active = ready && feed.enabled;

  const header = new ContainerBuilder()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`## ${clip(feed.name, 60)}`))
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId(`pcfg_ftoggle:${feed.id}`)
            .setEmoji({ ...(active ? ON : OFF) })
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(!ready)
        )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`pcfg_fnav:${feed.id}`)
          .setPlaceholder("Visão geral")
          .addOptions(
            { label: "Visão geral", value: "overview", default: true },
            { label: "Voltar aos feeds", value: "list" }
          )
      )
    );

  const roles = feed.modRoleIds.length;
  const state = new ContainerBuilder().addTextDisplayComponents(
    text(
      [
        "### Estado do feed",
        `• ${dot(active)} **Feed** · ${active ? "ativado" : "desativado"}`,
        `• ${dot(ready)} **Destino** · ${ready ? `<#${feed.channelId}>` : "pendente"}`,
        `• ${dot(feed.approval)} **Aprovação** · ${feed.approval ? "ligada" : "desligada"}`,
        `• ${mk(GEAR)} **Formato** · ${TEMPLATE_LABELS[feed.template] ?? "container"}`,
        `• ${dot(roles > 0)} **Cargos de moderação** · ${roles ? `${roles} cargo(s)` : "nenhum"}`,
      ].join("\n")
    )
  );

  const channelSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`pcfg_fchan:${feed.id}`)
    .setPlaceholder("Canal do feed")
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(0)
    .setMaxValues(1);
  if (feed.channelId && guild.channels.cache.has(feed.channelId)) channelSelect.setDefaultChannels(feed.channelId);

  const modSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`pcfg_fmod:${feed.id}`)
    .setPlaceholder("Canal de moderação (opcional)")
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(0)
    .setMaxValues(1);
  if (feed.moderationChannelId && guild.channels.cache.has(feed.moderationChannelId)) {
    modSelect.setDefaultChannels(feed.moderationChannelId);
  }

  const channels = new ContainerBuilder()
    .addTextDisplayComponents(
      text("### Canais deste feed\nUm destino por painel; as fotos e vídeos enviados nele viram posts.")
    )
    .addActionRowComponents(new ActionRowBuilder().addComponents(channelSelect))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(text("**Moderação**\nDestino das aprovações deste painel."))
    .addActionRowComponents(new ActionRowBuilder().addComponents(modSelect));

  const rules = new ContainerBuilder()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text("**Regras do feed**\nAprovação, formato e cargos moderadores."))
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId(`pcfg_frules:${feed.id}`)
            .setEmoji({ ...GEAR })
            .setStyle(ButtonStyle.Secondary)
        )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`pcfg_fmanage:${feed.id}`)
          .setPlaceholder("Gerenciar este feed...")
          .addOptions(
            { label: "Regras do feed", description: "Aprovação, formato e cargos de moderação.", value: "rules" },
            { label: "Renomear feed", description: "Muda o nome deste painel.", value: "rename" },
            { label: "Excluir feed", description: "Apaga a configuração deste painel.", value: "delete" }
          )
      )
    );

  return [header, state, channels, rules, navRow("pcfg_list", `pcfg_frefresh:${feed.id}`)];
}

// ---------- Confirmação de exclusão ----------

function buildFeedDeleteConfirm(feed) {
  return [
    new ContainerBuilder()
      .addTextDisplayComponents(
        text(`### Excluir ${clip(feed.name, 60)}?\nApaga a configuração deste feed. Os posts já publicados continuam no canal.`)
      )
      .addActionRowComponents(
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`pcfg_fdel_yes:${feed.id}`)
            .setLabel("Excluir")
            .setEmoji({ ...TRASH })
            .setStyle(ButtonStyle.Danger),
          new ButtonBuilder()
            .setCustomId(`pcfg_fdel_no:${feed.id}`)
            .setLabel("Cancelar")
            .setStyle(ButtonStyle.Secondary)
        )
      ),
  ];
}

// ---------- Painel de um botão (emoji / cor / posição) ----------

function previewOf(cfg) {
  const render = (key) => emojiMarkup(resolveEmoji(cfg.buttons[key].emoji, EMOJIS[key])).trim();
  const top = KEYS.find((key) => cfg.buttons[key].position === "top");
  const row = cfg.order.filter((key) => cfg.buttons[key].position === "bottom").map(render);
  return [
    `Topo: ${top ? render(top) : "`nenhum`"}`,
    `Rodapé (${cfg.rowPosition === "above" ? "acima" : "abaixo"} da mídia): ${
      row.length ? row.join("  ") : "`nenhum`"
    }`,
  ].join("\n");
}

function buildPostButtonPanel(cfg, key) {
  const button = cfg.buttons[key];
  const emoji = resolveEmoji(button.emoji, EMOJIS[key]);
  const bottomKeys = cfg.order.filter((k) => cfg.buttons[k].position === "bottom");
  const index = bottomKeys.indexOf(key);

  const header = new ContainerBuilder()
    .addTextDisplayComponents(text(`## Botão: ${BUTTON_LABELS[key]}`))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text(
        [
          `**Emoji** · ${emojiMarkup(emoji).trim()}${button.emoji ? "" : " (padrão)"}`,
          `**Cor** · ${STYLE_LABELS[button.style]}`,
          `**Posição** · ${POSITION_LABELS[button.position]}`,
        ].join("\n")
      )
    );

  const body = new ContainerBuilder()
    .addTextDisplayComponents(text("### Prévia da posição"), text(previewOf(cfg)))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text("### Cor"),
      text("-# Escolha \"Cinza\" para remover a cor do botão.")
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`pcfg_color:${key}`)
          .setPlaceholder("Cor do botão")
          .addOptions(
            Object.entries(STYLE_LABELS).map(([value, label]) => ({
              label,
              value,
              default: button.style === value,
            }))
          )
      )
    )
    .addTextDisplayComponents(
      text("### Posição"),
      text("-# Só um botão cabe no topo: ao escolher topo, o que estava lá volta para o rodapé.")
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`pcfg_pos:${key}`)
          .setPlaceholder("Posição do botão")
          .addOptions(
            Object.entries(POSITION_LABELS).map(([value, label]) => ({
              label,
              value,
              default: button.position === value,
            }))
          )
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`pcfg_emoji:${key}`)
          .setLabel("Alterar emoji")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`pcfg_left:${key}`)
          .setLabel("Esquerda")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(button.position !== "bottom" || index <= 0),
        new ButtonBuilder()
          .setCustomId(`pcfg_right:${key}`)
          .setLabel("Direita")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(button.position !== "bottom" || index === -1 || index >= bottomKeys.length - 1),
        new ButtonBuilder()
          .setCustomId(`pcfg_resetbtn:${key}`)
          .setLabel("Restaurar")
          .setStyle(ButtonStyle.Danger)
      )
    );
  const nav = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("pcfg_back").setLabel("Voltar").setStyle(ButtonStyle.Secondary)
  );

  return [header, body, nav];
}

// ---------- O post (container sem cor) ----------

// post: { authorId, content, likes: [], comments: [] }
// mediaUrls: urls (ou attachment://nome) das fotos/vídeos
function buildPostButton(key, post, cfg) {
  const conf = cfg.buttons[key];
  const button = new ButtonBuilder()
    .setCustomId(`post_${key}`)
    .setEmoji(resolveEmoji(conf.emoji, EMOJIS[key]))
    .setStyle(STYLE_MAP[conf.style] ?? ButtonStyle.Secondary);

  if (key === "like") button.setLabel(String(post.likes.length));
  if (key === "comment") button.setLabel(String(post.comments.length));
  return button;
}

function buildPostContainer(post, mediaUrls, cfg = FALLBACK_CFG) {
  const container = new ContainerBuilder();
  const authorLine = text(`${emojiMarkup(EMOJIS.instagram)}<@${post.authorId}>`);

  // Botão do topo: canto direito, em cima da embed (padrão: ver comentários/curtidas)
  const topKey = KEYS.find((key) => cfg.buttons[key].position === "top");
  if (topKey) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(authorLine)
        .setButtonAccessory(buildPostButton(topKey, post, cfg))
    );
  } else {
    container.addTextDisplayComponents(authorLine);
  }

  if (post.content && post.content.trim()) {
    container.addTextDisplayComponents(text(clip(post.content, 3500)));
  }

  // Linha de botões do rodapé (na ordem configurada)
  const rowKeys = cfg.order.filter((key) => cfg.buttons[key].position === "bottom");
  const row = rowKeys.length
    ? new ActionRowBuilder().addComponents(rowKeys.map((key) => buildPostButton(key, post, cfg)))
    : null;

  container.addSeparatorComponents(new SeparatorBuilder());
  if (row && cfg.rowPosition === "above") container.addActionRowComponents(row);
  container.addMediaGalleryComponents(
    new MediaGalleryBuilder().addItems(
      mediaUrls.map((url) => new MediaGalleryItemBuilder().setURL(url))
    )
  );
  if (row && cfg.rowPosition !== "above") {
    container.addSeparatorComponents(new SeparatorBuilder());
    container.addActionRowComponents(row);
  }

  return container;
}

// ---------- O post no formato "Texto" (sem container) ----------

function buildPostText(post, mediaUrls, cfg = FALLBACK_CFG) {
  const out = [];
  const authorLine = text(`${emojiMarkup(EMOJIS.instagram)}<@${post.authorId}>`);

  const topKey = KEYS.find((key) => cfg.buttons[key].position === "top");
  if (topKey) {
    out.push(
      new SectionBuilder()
        .addTextDisplayComponents(authorLine)
        .setButtonAccessory(buildPostButton(topKey, post, cfg))
    );
  } else {
    out.push(authorLine);
  }

  if (post.content && post.content.trim()) out.push(text(clip(post.content, 3500)));

  const rowKeys = cfg.order.filter((key) => cfg.buttons[key].position === "bottom");
  const row = rowKeys.length
    ? new ActionRowBuilder().addComponents(rowKeys.map((key) => buildPostButton(key, post, cfg)))
    : null;

  out.push(new SeparatorBuilder());
  if (row && cfg.rowPosition === "above") out.push(row);
  out.push(
    new MediaGalleryBuilder().addItems(mediaUrls.map((url) => new MediaGalleryItemBuilder().setURL(url)))
  );
  if (row && cfg.rowPosition !== "above") {
    out.push(new SeparatorBuilder());
    out.push(row);
  }
  return out;
}

// Escolhe o formato do feed: "container" (padrão) ou "text"
function buildPostComponents(post, mediaUrls, cfg, template = "container") {
  if (template === "text") return buildPostText(post, mediaUrls, cfg);
  return [buildPostContainer(post, mediaUrls, cfg)];
}

// ---------- Aprovação no canal de moderação ----------

function buildApprovalContainer({ feed, authorId, channelId, content, mediaUrls }) {
  const container = new ContainerBuilder().addTextDisplayComponents(
    text(
      `### Aprovação de post\n-# Feed: **${clip(feed.name, 60)}** · Autor: <@${authorId}> · Canal: <#${channelId}>`
    )
  );
  if (content && content.trim()) container.addTextDisplayComponents(text(clip(content, 1500)));
  container.addMediaGalleryComponents(
    new MediaGalleryBuilder().addItems(mediaUrls.map((url) => new MediaGalleryItemBuilder().setURL(url)))
  );
  container
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("post_approve").setLabel("Aprovar").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("post_reject").setLabel("Recusar").setStyle(ButtonStyle.Danger)
      )
    );
  return container;
}

function buildApprovalResult({ approved, userId, authorId, feed }) {
  return new ContainerBuilder().addTextDisplayComponents(
    text(
      `### ${approved ? "Post aprovado" : "Post recusado"}\n-# Feed: **${clip(feed?.name ?? "Feed", 60)}** · Autor: <@${authorId}> · ${
        approved ? "Aprovado" : "Recusado"
      } por <@${userId}>`
    )
  );
}

// ---------- Comentários / Curtidas (resposta efêmera) ----------

function paginate(list, page) {
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const current = Math.min(Math.max(1, Number(page) || 1), pages);
  return {
    items: list.slice((current - 1) * PER_PAGE, current * PER_PAGE),
    page: current,
    pages,
  };
}

// view: "c" = comentários, "l" = curtidas
// avatars: Map(userId -> url da foto)
// own: comentários de quem está vendo (para o menu de remover); deleteCfg: cfg.commentDelete
function buildInteractionsView({
  messageId,
  post,
  view,
  page,
  pages,
  items,
  avatars,
  own = [],
  deleteCfg = FALLBACK_CFG.commentDelete,
}) {
  const isLikes = view === "l";
  const total = isLikes ? post.likes.length : post.comments.length;

  const toggle = new ButtonBuilder()
    .setCustomId(`post_switch:${messageId}:${isLikes ? "c" : "l"}`)
    .setLabel(isLikes ? "Comentários" : "Curtidas")
    .setEmoji(isLikes ? EMOJIS.comment : EMOJIS.like)
    .setStyle(ButtonStyle.Secondary);

  const container = new ContainerBuilder().addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(
        text(isLikes ? "### Curtidas" : "### Comentários"),
        text(
          isLikes
            ? `-# ${total} ${total === 1 ? "curtida" : "curtidas"} neste post.`
            : `-# ${total} ${total === 1 ? "comentário" : "comentários"} neste post.`
        )
      )
      .setButtonAccessory(toggle)
  );

  container.addSeparatorComponents(new SeparatorBuilder());

  if (total === 0) {
    container.addTextDisplayComponents(
      text(
        isLikes
          ? "Ninguém curtiu este post ainda. Seja a primeira pessoa a curtir!"
          : "Ainda não há comentários neste post. Seja a primeira pessoa a comentar!"
      )
    );
    return [container];
  }

  for (const item of items) {
    const userId = isLikes ? item : item.userId;
    const body = isLikes
      ? `**Usuário:** <@${userId}> · curtiu este post`
      : `**Autor:** <@${userId}> · ${item.text}`;

    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(body))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(avatars.get(userId) ?? DEFAULT_AVATAR))
    );
  }

  container
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(text(`-# Página atual: ${page}`))
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`post_nav:${messageId}:${view}:${page - 1}`)
          .setLabel("Voltar")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(page <= 1),
        new ButtonBuilder()
          .setCustomId("post_page")
          .setLabel(`${page}/${pages}`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true),
        new ButtonBuilder()
          .setCustomId(`post_nav:${messageId}:${view}:${page + 1}`)
          .setLabel("Avançar")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(page >= pages)
      )
    );

  // Menu de remover o próprio comentário: só aparece para quem tem comentário neste post
  if (!isLikes && deleteCfg.enabled && own.length) {
    const select = new StringSelectMenuBuilder()
      .setCustomId(`post_delcmt:${messageId}:${page}`)
      .setPlaceholder(clip(deleteCfg.placeholder || DEFAULT_COMMENT_DELETE_PLACEHOLDER, 150))
      .setMinValues(1)
      .setMaxValues(1);
    // Opções de select aceitam só o formato { name, id, animated }
    const resolved = deleteCfg.emoji ? resolveEmoji(deleteCfg.emoji) : null;
    const emoji = typeof resolved === "string" ? { name: resolved } : resolved;

    select.addOptions(
      own.slice(-25).map((comment) => {
        const option = {
          label: clip(String(comment.text).replace(/\s+/g, " ").trim() || "Comentário", 100),
          description: clip(
            new Date(comment.createdAt).toLocaleString("pt-BR", {
              timeZone: "America/Sao_Paulo",
              dateStyle: "short",
              timeStyle: "short",
            }),
            100
          ),
          value: String(new Date(comment.createdAt).getTime()),
        };
        if (emoji) option.emoji = emoji;
        return option;
      })
    );

    container
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(text(`-# ${clip(deleteCfg.text || DEFAULT_COMMENT_DELETE_TEXT, 200)}`))
      .addActionRowComponents(new ActionRowBuilder().addComponents(select));
  }

  return [container];
}

function buildPostMissing() {
  return [
    new ContainerBuilder().addTextDisplayComponents(
      text("### Post indisponível"),
      text("-# Este post não existe mais.")
    ),
  ];
}

module.exports = {
  buildFeedsPanel,
  buildFeedPanel,
  buildFeedDeleteConfirm,
  buildPostComponents,
  buildApprovalContainer,
  buildApprovalResult,
  buildPostButtonPanel,
  buildPostContainer,
  buildInteractionsView,
  buildPostMissing,
  paginate,
};
