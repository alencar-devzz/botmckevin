const { MessageFlags } = require("discord.js");
const {
  getRoleManageConfig,
  updateRoleManageConfig,
  resetRoleManageConfig,
  isManager,
  isConfigAdmin,
  canManageRole,
  collectRoles,
  searchRoles,
  ensureMembers,
  encodeState,
  decodeState,
} = require("../utils/roleManage");
const { TEXT_KEYS, DEFAULT_TEXTS } = require("../utils/roleManageDefaults");
const { getPrefix } = require("../utils/getPrefix");
const { accessVerdict } = require("../utils/access");
const { COLORS } = require("../utils/msgBuilder/store");
const { suppressRoleChange, unsuppressRoleChange } = require("../utils/logs/suppress");
const { logPanelRoleChange } = require("../utils/logs/panelRoles");
const { buildRolePanel, buildSearchModal, buildNotice } = require("../ui/grolesPanel");
const {
  buildRoleManageHome,
  buildRoleManageEditor,
  ED_KEYS,
  buildRuleEditor,
  buildTextsModal,
  buildColorModal,
  buildThumbModal,
  buildOtherModal,
  MODAL_FIELDS,
  MAX_RULES,
} = require("../ui/grolesConfig");

const V2 = MessageFlags.IsComponentsV2;
const EPHEMERAL = MessageFlags.Ephemeral;

const clean = (value) => String(value ?? "").trim();
const noMentions = { parse: [] };

// Aviso efêmero em Components V2 (serve antes ou depois do deferUpdate)
async function deny(interaction, content) {
  const payload = { components: buildNotice(content), flags: V2 | EPHEMERAL };
  if (interaction.deferred || interaction.replied) return interaction.followUp(payload).catch(() => {});
  return interaction.reply(payload).catch(() => {});
}

// Painel antigo (de antes de uma atualização) ou com botão inválido: antes saía em silêncio
const staleNotice = (interaction) =>
  deny(interaction, "Esse painel é de uma versão antiga ou está inválido. Use o comando de novo para abrir um painel novo.");

// ======================= Painel do comando groles =======================

// Monta os componentes do painel para um estado (usado pelo comando e pelas interações)
async function renderRolePanel({ guild, executor, state, results = null }) {
  const cfg = await getRoleManageConfig(guild.id);
  // Carregar todos os membros pode levar até 20s; o painel não espera por isso (só uns instantes).
  // A contagem de membros por cargo se completa assim que o carregamento termina em segundo plano.
  await Promise.race([ensureMembers(guild), new Promise((resolve) => setTimeout(resolve, 2000))]);

  const target = state.t ? await guild.members.fetch(state.t).catch(() => null) : null;
  const role = state.r ? guild.roles.cache.get(state.r) ?? null : null;

  const items = state.v === "l" ? collectRoles(guild, cfg, executor, target, state.f) : [];
  const holders =
    state.v === "h" && role
      ? [...role.members.values()].sort((a, b) =>
          a.displayName.localeCompare(b.displayName, "pt-BR", { sensitivity: "base" })
        )
      : [];

  return buildRolePanel({ cfg, guild, executor, target, role, state, results, items, holders });
}

// Só quem abriu o painel mexe nele, e só enquanto ainda tiver permissão
async function guardPanel(interaction, state) {
  if (interaction.user.id !== state.a) {
    await deny(interaction, "Só quem abriu este painel pode usá-lo.");
    return null;
  }
  const cfg = await getRoleManageConfig(interaction.guild.id);
  if (!cfg.enabled || !isManager(cfg, interaction.member)) {
    await deny(interaction, "Você não tem permissão para usar este painel.");
    return null;
  }
  return cfg;
}

async function show(interaction, state, results = null) {
  const components = await renderRolePanel({
    guild: interaction.guild,
    executor: interaction.member,
    state,
    results,
  });
  // editReply com allowedMentions travava, então edita a mensagem do painel direto (aceita allowedMentions:
  // as menções de cargo nunca pingam). Não existe mais reserva que possa pingar: se falhar, avisa e pronto.
  try {
    await Promise.race([
      interaction.message.edit({ components, allowedMentions: noMentions }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("tempo esgotado")), 10000)),
    ]);
  } catch (err) {
    console.error("[GROLES] Não consegui editar o painel:", err);
    await deny(interaction, "Não consegui atualizar o painel. Abra um novo com o comando e tente de novo.");
  }
}

async function applyChange(interaction, state, kind) {
  await interaction.deferUpdate();

  const { guild } = interaction;
  const cfg = await getRoleManageConfig(guild.id);
  const executor = interaction.member;
  const role = state.r ? guild.roles.cache.get(state.r) : null;
  const targetId = state.x ?? state.t;
  const target = targetId ? await guild.members.fetch(targetId).catch(() => null) : null;
  const next = { ...state, x: null };

  if (!role) {
    await deny(interaction, "Esse cargo não existe mais.");
  } else if (!target) {
    await deny(interaction, "Essa pessoa não está mais no servidor.");
  } else if (!canManageRole(cfg, executor, role.id)) {
    await deny(interaction, `Você não tem permissão para gerenciar o cargo <@&${role.id}>.`);
  } else if (!role.editable) {
    await deny(
      interaction,
      "Não consigo gerenciar esse cargo. Confira se eu tenho a permissão Gerenciar Cargos e se o cargo está abaixo do meu cargo mais alto."
    );
  } else {
    const has = target.roles.cache.has(role.id);
    if (kind === "rem" && !has) {
      await deny(interaction, "Essa pessoa não tem mais esse cargo.");
    } else if (kind === "add" && has) {
      await deny(interaction, "Essa pessoa já tem esse cargo.");
    } else {
      const reason = `Gerenciamento de cargos por ${interaction.user.username} (${interaction.user.id})`;
      // Marca antes de alterar: o log genérico de cargos ignora essa mudança e o painel envia o log próprio
      suppressRoleChange(guild.id, target.id, role.id, kind);
      let changed = false;
      try {
        if (kind === "add") await target.roles.add(role, reason);
        else await target.roles.remove(role, reason);
        changed = true;
      } catch (err) {
        unsuppressRoleChange(guild.id, target.id, role.id, kind);
        console.error("[GROLES] Erro ao alterar cargo:", err);
        await deny(interaction, "Não consegui alterar o cargo dessa pessoa.");
      }
      if (changed) {
        logPanelRoleChange({ guild, executor: interaction.user, target, role, kind }).catch((err) =>
          console.error("[GROLES] Erro ao registrar log:", err)
        );
      }
      // O cache do membro só atualiza quando o evento do gateway chega; força a leitura para o painel já sair certo
      await guild.members.fetch({ user: target.id, force: true }).catch(() => {});
    }
  }

  return show(interaction, next);
}

async function handleRoleManageButton(interaction) {
  const [, action, raw] = interaction.customId.split(":");
  const state = decodeState(raw);
  if (!state) return staleNotice(interaction);

  const cfg = await guardPanel(interaction, state);
  if (!cfg) return;

  if (action === "noop") return interaction.deferUpdate();

  if (action === "srch") {
    return interaction.showModal(buildSearchModal({ guild: interaction.guild, state }));
  }

  if (action === "rem" || action === "add") return applyChange(interaction, state, action);

  // Navegação (flt, pg, hold, back, det): o botão já carrega o estado de destino
  if (["flt", "pg", "hold", "back", "det"].includes(action)) {
    await interaction.deferUpdate();
    return show(interaction, state);
  }

  return staleNotice(interaction);
}

async function handleRoleManageSelect(interaction) {
  const [, action, raw] = interaction.customId.split(":");
  const state = decodeState(raw);
  if (!state) return staleNotice(interaction);

  const cfg = await guardPanel(interaction, state);
  if (!cfg) return;

  await interaction.deferUpdate();

  if (action === "pick") {
    const next = { ...state, t: interaction.values[0], x: null, p: 0 };
    if (next.v === "h" || next.v === "s") next.v = "d";
    return show(interaction, next);
  }

  if (action === "sel") {
    return show(interaction, { ...state, r: interaction.values[0], v: "d", x: null, p: 0 });
  }
}

// Lê o cargo escolhido no select do modal (select de cargos, ou select comum no fallback)
function readSelectedRole(fields, id) {
  try {
    const roles = fields.getSelectedRoles?.(id, false);
    if (roles?.size) return roles.first().id;
  } catch {}
  try {
    const values = fields.getStringSelectValues?.(id);
    if (values?.length) return values[0];
  } catch {}
  return null;
}

async function handleRoleManageModal(interaction) {
  const [, raw] = interaction.customId.split(":");
  const state = decodeState(raw);
  if (!state) return staleNotice(interaction);

  const cfg = await guardPanel(interaction, state);
  if (!cfg) return;

  if (!interaction.isFromMessage()) return deny(interaction, "Abra a busca pelo botão do painel.");
  await interaction.deferUpdate();

  const { guild } = interaction;
  let query = "";
  try {
    query = clean(interaction.fields.getTextInputValue("q"));
  } catch {}
  const selectedId = readSelectedRole(interaction.fields, "sel");

  let matches = [];
  if (selectedId) {
    const role = guild.roles.cache.get(selectedId);
    if (role && role.id !== guild.id && !role.managed) matches = [role];
  } else if (query) {
    matches = searchRoles(guild, query);
  } else {
    return deny(interaction, "Digite o nome ou o ID do cargo, ou escolha um cargo na lista.");
  }

  if (!matches.length) {
    const shown = (selectedId ? "o cargo escolhido" : `\`${query.replaceAll("`", "'").slice(0, 60)}\``);
    return deny(interaction, `Nenhum cargo encontrado para ${shown}.`);
  }

  if (matches.length === 1) {
    return show(interaction, { ...state, v: "d", r: matches[0].id, x: null, p: 0 });
  }
  return show(interaction, { ...state, v: "s", r: null, x: null, p: 0 }, matches);
}

// ======================= Configuração (n!menu → Moderação → Gerenciamento de cargos) =======================

async function guardConfig(interaction) {
  const cfg = await getRoleManageConfig(interaction.guild.id);
  // Liberados neste sistema no /menu > Acesso entram sempre; bloqueados nunca (o dono não é bloqueado)
  const verdict = await accessVerdict(interaction.member, "cargos");
  if (verdict === "owner" || verdict === "allow") return cfg;
  if (verdict !== "deny" && isConfigAdmin(cfg, interaction.member)) return cfg;
  await deny(interaction, "Você não tem permissão para configurar o gerenciamento de cargos.");
  return null;
}

async function homePanel(guild, tab) {
  const [cfg, prefix] = await Promise.all([getRoleManageConfig(guild.id), getPrefix(guild.id)]);
  return buildRoleManageHome(guild, cfg, prefix, tab);
}

async function openRoleManagePanel(interaction) {
  if (!(await guardConfig(interaction))) return;
  return interaction.update({ components: await homePanel(interaction.guild) });
}

// Editor da aparência do painel (estilo /mensagem): sempre lido do banco na hora
const editorPanel = async (guild, part) => buildRoleManageEditor(await getRoleManageConfig(guild.id), part);

// Prévia: o painel como aparece para quem usa, com todos os botões e selects desativados
function freezeComponents(list) {
  const walk = (node) => {
    if (!node || typeof node !== "object") return node;
    const copy = { ...node };
    if ([2, 3, 5, 6, 7, 8].includes(copy.type)) copy.disabled = true;
    if (Array.isArray(copy.components)) copy.components = copy.components.map(walk);
    if (copy.accessory) copy.accessory = walk(copy.accessory);
    if (Array.isArray(copy.items)) copy.items = copy.items.map(walk); // itens do menu expansível
    return copy;
  };
  return list.map((c) => walk(typeof c?.toJSON === "function" ? c.toJSON() : c));
}

const findRule = (cfg, id) => cfg.rules.find((rule) => rule.managerId === id);
const saveRules = (guildId, rules) => updateRoleManageConfig(guildId, { rules });

async function handleRoleManageConfigSelect(interaction) {
  const cfg = await guardConfig(interaction);
  if (!cfg) return;
  const { guild } = interaction;
  const [action, managerId] = interaction.customId.split(":");

  // Cor da barra pronta (valor "none" ou a chave da cor)
  if (action === "rmcfg_colorpick") {
    const picked = interaction.values[0] === "none" ? null : COLORS[interaction.values[0]]?.value;
    if (picked === undefined) return;
    await updateRoleManageConfig(guild.id, { color: picked });
    return interaction.update({ components: buildRoleManageEditor(await getRoleManageConfig(guild.id), "look") });
  }

  // Troca de seção da home (Regras / Avisos e aparência do painel)
  if (action === "rmcfg_tab") {
    if (interaction.values[0] === "open:editor") return interaction.update({ components: buildRoleManageEditor(cfg, "home") });
    return interaction.update({ components: await homePanel(guild, interaction.values[0]) });
  }

  // Seletor de parte do editor da aparência do painel
  if (action === "rmcfg_edpart") {
    const part = ED_KEYS.includes(interaction.values[0]) ? interaction.values[0] : "home";
    return interaction.update({ components: buildRoleManageEditor(cfg, part) });
  }

  // Escolheu uma regra existente para editar
  if (action === "rmcfg_pick") {
    const rule = findRule(cfg, interaction.values[0]);
    if (!rule) return interaction.update({ components: await homePanel(guild) });
    return interaction.update({ components: buildRuleEditor(guild, rule) });
  }

  // Adicionou um cargo gerenciador novo
  if (action === "rmcfg_addmgr") {
    const role = guild.roles.cache.get(interaction.values[0]);
    if (!role || role.id === guild.id || role.managed) {
      return deny(interaction, "Esse cargo não pode ser usado como gerenciador.");
    }
    let rule = findRule(cfg, role.id);
    if (!rule) {
      if (cfg.rules.length >= MAX_RULES) {
        return deny(interaction, `O limite é de ${MAX_RULES} cargos gerenciadores.`);
      }
      rule = { managerId: role.id, blocked: [] };
      await saveRules(guild.id, [...cfg.rules, rule]);
    }
    return interaction.update({ components: buildRuleEditor(guild, rule) });
  }

  // Trocou a lista de cargos bloqueados de uma regra
  if (action === "rmcfg_blocked") {
    const rule = findRule(cfg, managerId);
    if (!rule) return interaction.update({ components: await homePanel(guild) });
    const blocked = interaction.values.filter((id) => id !== guild.id);
    const rules = cfg.rules.map((r) => (r.managerId === managerId ? { ...r, blocked } : r));
    await saveRules(guild.id, rules);
    return interaction.update({ components: buildRuleEditor(guild, { managerId, blocked }) });
  }
}

async function handleRoleManageConfigButton(interaction) {
  const cfg = await guardConfig(interaction);
  if (!cfg) return;
  const { guild } = interaction;
  const [action, key, part] = interaction.customId.split(":");

  switch (action) {
    // Editor da aparência: entrada pelo painel principal e setas entre as partes
    case "rmcfg_edgo":
      return interaction.update({ components: buildRoleManageEditor(cfg, key) });

    // Prévia só para quem clicou: nada é enviado para o canal
    case "rmcfg_edprev": {
      await interaction.deferReply({ flags: V2 | EPHEMERAL }); // montar o painel pode levar alguns segundos
      const state = { a: interaction.user.id, m: "u", v: "l", t: interaction.user.id, r: null, f: "a", p: 0, x: null };
      try {
        const components = await renderRolePanel({ guild, executor: interaction.member, state });
        return interaction.editReply({ components: freezeComponents(components), allowedMentions: noMentions });
      } catch (err) {
        console.error("[GROLES] Erro ao montar a prévia:", err);
        return interaction.editReply({ components: buildNotice("Não consegui montar a prévia agora. Tente de novo em instantes.") });
      }
    }

    case "rmcfg_home":
      return interaction.update({ components: await homePanel(guild, key) });

    case "rmcfg_toggle":
      await updateRoleManageConfig(guild.id, { enabled: !cfg.enabled });
      return interaction.update({ components: await homePanel(guild) });

    case "rmcfg_reset_rules":
      await resetRoleManageConfig(guild.id, ["rules"]);
      return interaction.update({ components: await homePanel(guild) });

    case "rmcfg_reset_ui":
      await resetRoleManageConfig(guild.id, [
        ...TEXT_KEYS.map((k) => `texts.${k}`),
        "color",
        "thumbnail",
        "perPage",
      ]);
      return interaction.update({ components: await homePanel(guild, "painel") });

    case "rmcfg_perpage": {
      const next = cfg.perPage >= 5 ? 3 : cfg.perPage + 1;
      await updateRoleManageConfig(guild.id, { perPage: next });
      // key = parte do editor (quando o clique veio dele); sem ela, volta ao painel principal
      if (key) return interaction.update({ components: await editorPanel(guild, key) });
      return interaction.update({ components: await homePanel(guild) });
    }

    case "rmcfg_clearblocked": {
      const rule = findRule(cfg, key);
      if (!rule) return interaction.update({ components: await homePanel(guild) });
      await saveRules(
        guild.id,
        cfg.rules.map((r) => (r.managerId === key ? { ...r, blocked: [] } : r))
      );
      return interaction.update({ components: buildRuleEditor(guild, { managerId: key, blocked: [] }) });
    }

    case "rmcfg_delrule":
      await saveRules(
        guild.id,
        cfg.rules.filter((r) => r.managerId !== key)
      );
      return interaction.update({ components: await homePanel(guild) });

    case "rmcfg_edit": {
      if (key === "other") return interaction.showModal(buildOtherModal(cfg));
      if (key === "color") return interaction.showModal(buildColorModal(cfg, part));
      if (key === "thumb") return interaction.showModal(buildThumbModal(cfg, part));
      if (MODAL_FIELDS[key]) return interaction.showModal(buildTextsModal(key, cfg, part));
      return;
    }
  }
}

function parseColor(raw) {
  const value = raw.toLowerCase();
  if (!value || ["nenhuma", "nenhum", "sem cor", "sem", "none"].includes(value)) return { ok: true, value: null };
  const match = value.match(/^#?([0-9a-f]{6})$/);
  return match ? { ok: true, value: parseInt(match[1], 16) } : { ok: false };
}

function parseThumbnail(raw) {
  const value = raw.toLowerCase();
  if (!value || value === "auto" || value === "automatica" || value === "automática") return { ok: true, value: null };
  if (["nenhuma", "nenhum", "none", "sem"].includes(value)) return { ok: true, value: "none" };
  if (["servidor", "server"].includes(value)) return { ok: true, value: "server" };
  if (/^https?:\/\/\S+$/i.test(raw)) return { ok: true, value: raw };
  return { ok: false };
}

async function handleRoleManageConfigModal(interaction) {
  const cfg = await guardConfig(interaction);
  if (!cfg) return;
  const { guild } = interaction;
  const [, kind, part] = interaction.customId.split(":");
  // null = o campo não veio neste modal (não mexe no valor salvo)
  const read = (id) => {
    try {
      return clean(interaction.fields.getTextInputValue(id));
    } catch {
      return null;
    }
  };
  const textPatch = (id, patch) => {
    const value = read(id);
    if (value === null) return;
    patch[`texts.${id}`] = value && value !== DEFAULT_TEXTS[id] ? value : null;
  };

  const patch = {};
  if (MODAL_FIELDS[kind]) {
    // Texto igual ao padrão (ou vazio) volta a ser "padrão", assim mudanças futuras do padrão valem para o servidor
    for (const [id] of MODAL_FIELDS[kind].fields) textPatch(id, patch);
  } else if (["other", "color", "thumb"].includes(kind)) {
    if (kind !== "thumb") {
      const color = parseColor(read("color") ?? "");
      if (!color.ok) return deny(interaction, "Cor inválida. Use o formato #RRGGBB (ex.: #5865F2) ou deixe vazio.");
      patch.color = color.value;
    }
    if (kind !== "color") {
      const thumb = parseThumbnail(read("thumbnail") ?? "");
      if (!thumb.ok) {
        return deny(interaction, "Miniatura inválida. Use um link http(s), \"nenhuma\", \"servidor\" ou deixe vazio.");
      }
      patch.thumbnail = thumb.value;
    }
    if (kind === "other") for (const id of ["footer", "emptyList", "detail"]) textPatch(id, patch);
  } else {
    return;
  }

  await updateRoleManageConfig(guild.id, patch);
  // part = parte do editor de onde o modal abriu; sem ela, o painel principal
  const components = ED_KEYS.includes(part) ? await editorPanel(guild, part) : await homePanel(guild);
  if (interaction.isFromMessage()) return interaction.update({ components });
  return interaction.reply({ components, flags: V2 | EPHEMERAL });
}

// Todo clique do painel passa por aqui: aparece no log da Render e, se algo falhar, a pessoa recebe um aviso
// (antes o erro era engolido e o botão parecia não fazer nada)
const safe = (kind, fn) => async (interaction) => {
  const parts = String(interaction.customId).split(":");
  const action = kind === "modal" ? "buscar" : parts[1];
  try {
    return await fn(interaction);
  } catch (err) {
    console.error(`[GROLES] Erro em ${kind}:${action}:`, err);
    return deny(interaction, "Não consegui atualizar o painel. Abra um novo com o comando e tente de novo.");
  }
};

module.exports = {
  renderRolePanel,
  handleRoleManageButton: safe("botao", handleRoleManageButton),
  handleRoleManageSelect: safe("select", handleRoleManageSelect),
  handleRoleManageModal: safe("modal", handleRoleManageModal),
  openRoleManagePanel,
  handleRoleManageConfigSelect,
  handleRoleManageConfigButton,
  handleRoleManageConfigModal,
};
