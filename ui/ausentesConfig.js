const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  RoleSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  StringSelectMenuBuilder,
  ChannelType,
} = require("discord.js");
const { addBackButton } = require("./backButton");
const { group, addSetting, addSpreadRows, stateTag } = require("./quickRows");
const { textLabel, modal } = require("./modalHelpers");

// Painéis do menu: Comunidade e interação → Canal de ausentes

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));
const btn = (id, label, style = ButtonStyle.Secondary, disabled = false) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style).setDisabled(disabled);
const yesNo = (value) => (value ? "Sim" : "Não");

const mentionRoles = (list) => (list.length ? list.map((id) => `<@&${id}>`).join(" ") : "`Nenhum`");

const NATIVE_TIMEOUTS = [
  { value: "60", label: "1 minuto" },
  { value: "300", label: "5 minutos" },
  { value: "900", label: "15 minutos" },
  { value: "1800", label: "30 minutos" },
  { value: "3600", label: "1 hora" },
];

// ---------- Painel principal ----------

// info = { inside, issues, log: { channelId, enabled, master } }
function buildAusentesHome(guild, cfg, info) {
  const channel = cfg.channelId ? guild.channels.cache.get(cfg.channelId) : null;

  const header = new ContainerBuilder().addTextDisplayComponents(
    text("### Canal de ausentes"),
    text("-# Quem entra no canal de voz de ausentes (AFK) fica sem falar e/ou sem ouvir na call."),
    text(`-# Sistema: **${cfg.enabled ? "ativado" : "desativado"}**${cfg.enabled ? "" : " · ninguém está sendo bloqueado"}`)
  );

  const lines = [
    `**Canal de ausentes:** ${channel ? `<#${channel.id}>` : cfg.channelId ? "`Canal apagado`" : "`Não definido`"}`,
    `**Microfone bloqueado:** ${yesNo(cfg.blockMic)} · **Áudio bloqueado:** ${yesNo(cfg.blockAudio)}`,
    `**Desconectar após:** ${cfg.disconnectAfter ? `\`${cfg.disconnectAfter} min\`` : "`Nunca`"}`,
    `**Cargos isentos:** ${mentionRoles(cfg.exemptRoles.filter((id) => guild.roles.cache.has(id)))}`,
    `**Administradores isentos:** ${yesNo(cfg.exemptAdmins)}`,
    `**Registrar entradas:** ${yesNo(cfg.logJoin)} · **Registrar saídas:** ${yesNo(cfg.logLeave)}`,
    `**Canal dos logs:** ${info.log.channelId ? `<#${info.log.channelId}>` : "`Não definido`"} (em Logs e registros)`,
    `**Pessoas no canal agora:** \`${info.inside}\``,
    `**Permissões do bot:** ${info.issues.length ? `faltando **${info.issues.join(", ")}**` : "`Tudo certo`"}`,
  ];

  const notes = [];
  if (!cfg.channelId) notes.push("-# Escolha o canal de voz abaixo para o sistema começar a funcionar.");
  if (cfg.channelId && !cfg.blockMic && !cfg.blockAudio) {
    notes.push("-# Microfone e áudio estão liberados: entrar no canal não bloqueia ninguém.");
  }
  if (!info.log.master) notes.push("-# Os logs estão desativados no painel Logs e registros (botão geral).");
  else if ((cfg.logJoin || cfg.logLeave) && (!info.log.channelId || !info.log.enabled)) {
    notes.push("-# Para receber os registros, defina e ative o canal em Logs e registros › Logs de ausentes.");
  }
  notes.push("-# Bots não são bloqueados. O bloqueio é do servidor: a pessoa não consegue desfazer sozinha.");

  const status = new ContainerBuilder().addTextDisplayComponents(
    text("**Situação atual**"),
    text([...lines, ...notes].join("\n"))
  );

  const channelSelect = new ChannelSelectMenuBuilder()
    .setCustomId("ausentes_channel")
    .setPlaceholder("Selecione o canal de voz de ausentes")
    .setChannelTypes(ChannelType.GuildVoice)
    .setMinValues(1)
    .setMaxValues(1);
  if (channel) channelSelect.setDefaultChannels(channel.id);

  const picker = new ContainerBuilder()
    .addTextDisplayComponents(
      text("**Canal de voz de ausentes**\n-# Escolha o canal que vai ser o AFK. Quem entrar nele é bloqueado até sair.")
    )
    .addActionRowComponents(new ActionRowBuilder().addComponents(channelSelect));

  const quick = group("Ajustes rápidos", "Os controles principais do canal, cada um na sua linha.");
  addSetting(quick, "Canal de ausentes", `Agora: ${stateTag(cfg.enabled)}. Liga ou desliga o bloqueio.`, btn("ausentes_toggle", cfg.enabled ? "Desativar" : "Ativar", cfg.enabled ? ButtonStyle.Danger : ButtonStyle.Success));

  const options = group("Bloqueios, logs e isenções", "Cada botão mostra se a opção está ligada (Sim) ou desligada (Não).");
  addSpreadRows(options, [
    btn("ausentes_mic", `Microfone: ${yesNo(cfg.blockMic)}`),
    btn("ausentes_audio", `Áudio: ${yesNo(cfg.blockAudio)}`),
    btn("ausentes_logjoin", `Log de entrada: ${yesNo(cfg.logJoin)}`),
    btn("ausentes_logleave", `Log de saída: ${yesNo(cfg.logLeave)}`),
    btn("ausentes_admins", `Admins isentos: ${yesNo(cfg.exemptAdmins)}`),
  ], 3);

  const more = group("Mais configurações", "Cargos isentos, tempo no canal, ferramentas e restauração.");
  addSpreadRows(more, [
    btn("ausentes_page:roles", "Cargos isentos"),
    btn("ausentes_edit", "Tempo no canal"),
    btn("ausentes_page:tools", "Ferramentas"),
    btn("ausentes_clear", "Remover canal", ButtonStyle.Danger, !cfg.channelId),
    btn("ausentes_reset", "Restaurar padrão", ButtonStyle.Danger),
  ], 3);
  addBackButton(more, "back_comunidade");

  return [header, status, picker, quick, options, more];
}

// ---------- Cargos isentos ----------

function buildAusentesRoles(guild, cfg) {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("### Cargos isentos"),
    text("-# Quem tiver um destes cargos entra no canal de ausentes sem ser bloqueado.")
  );

  const select = new RoleSelectMenuBuilder()
    .setCustomId("ausentes_roles")
    .setPlaceholder("Selecione os cargos isentos")
    .setMinValues(0)
    .setMaxValues(25);
  const defaults = cfg.exemptRoles.filter((id) => guild.roles.cache.has(id)).slice(0, 25);
  if (defaults.length) select.setDefaultRoles(...defaults);

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      text("**Cargos que não são bloqueados**"),
      text(
        cfg.exemptAdmins
          ? "-# Administradores e o dono também estão isentos (botão \"Admins isentos\" da tela anterior)."
          : "-# Administradores e o dono continuam sendo bloqueados. Ative \"Admins isentos\" na tela anterior para isentá-los."
      )
    )
    .addActionRowComponents(new ActionRowBuilder().addComponents(select));
  addBackButton(container, "ausentes_home");

  return [header, container];
}

// ---------- Ferramentas ----------

// native = { channelId, timeout } (AFK nativo do Discord) · perms = bloqueio de fala no canal (permissões)
function buildAusentesTools(guild, cfg, info) {
  const channel = cfg.channelId ? guild.channels.cache.get(cfg.channelId) : null;
  const nativeChannel = guild.afkChannelId ? guild.channels.cache.get(guild.afkChannelId) : null;

  const header = new ContainerBuilder().addTextDisplayComponents(
    text("### Ferramentas"),
    text("-# Recursos extras: AFK nativo do Discord, permissões do canal e reaplicar o bloqueio.")
  );

  const timeoutSelect = new StringSelectMenuBuilder()
    .setCustomId("ausentes_nativetimeout")
    .setPlaceholder("Tempo parado até ir para o AFK")
    .addOptions(
      NATIVE_TIMEOUTS.map((option) => ({
        label: option.label,
        value: option.value,
        default: Number(option.value) === guild.afkTimeout,
      }))
    );

  const native = new ContainerBuilder()
    .addTextDisplayComponents(
      text("**AFK nativo do Discord**"),
      text(
        [
          "-# O Discord move sozinho para o canal AFK quem fica parado na call. Use o canal de ausentes como esse canal.",
          `**Canal AFK nativo:** ${nativeChannel ? `<#${nativeChannel.id}>` : "`Não definido`"} · **Tempo:** \`${Math.round(guild.afkTimeout / 60)} min\``,
        ].join("\n")
      )
    )
    .addActionRowComponents(new ActionRowBuilder().addComponents(timeoutSelect))
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        btn("ausentes_nativeset", "Usar canal de ausentes", ButtonStyle.Secondary, !channel),
        btn("ausentes_nativeclear", "Remover AFK nativo", ButtonStyle.Danger, !guild.afkChannelId)
      )
    );

  const perms = new ContainerBuilder()
    .addTextDisplayComponents(
      text("**Permissões do canal**"),
      text(
        "-# Nega Falar, Transmitir, Soundboard e Atividades para @everyone no canal de ausentes. Funciona mesmo com o bot offline e vale junto com o bloqueio do bot."
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        btn("ausentes_permapply", "Aplicar no canal", ButtonStyle.Secondary, !channel),
        btn("ausentes_permclear", "Limpar do canal", ButtonStyle.Secondary, !channel)
      )
    );

  const apply = new ContainerBuilder()
    .addTextDisplayComponents(
      text("**Aplicar agora**"),
      text(
        `-# Pessoas no canal agora: \`${info.inside}\`. Reaplica o bloqueio com a configuração atual, ou libera todo mundo que o sistema bloqueou (inclusive quem ainda vai entrar em outra call).`
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        btn("ausentes_resync", "Reaplicar bloqueio", ButtonStyle.Secondary, !channel),
        btn("ausentes_release", "Liberar todos", ButtonStyle.Danger)
      )
    );
  addBackButton(apply, "ausentes_home");

  return [header, native, perms, apply];
}

// ---------- Modal: tempo no canal ----------

function buildTimeModal(cfg) {
  return modal(
    "ausentes_modal:time",
    "Tempo no canal de ausentes",
    textLabel({
      id: "minutes",
      label: "Desconectar após (minutos)",
      description: "0 = nunca desconecta. Máximo: 1440 (24 horas).",
      max: 4,
      value: String(cfg.disconnectAfter),
      placeholder: "0",
    })
  );
}

module.exports = { buildAusentesHome, buildAusentesRoles, buildAusentesTools, buildTimeModal };
