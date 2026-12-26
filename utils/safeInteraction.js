const { MessageFlags, MessageFlagsBitField } = require("discord.js");
const { ContainerBuilder, TextDisplayBuilder } = require("discord.js");

// O Discord só dá 3 segundos para a primeira resposta de uma interação. Depois de confirmada
// (deferUpdate/deferReply), o token vale 15 minutos. O painel do groles já funcionava assim; este
// arquivo dá o mesmo comportamento a TODOS os botões do bot:
//   1. Se o botão ainda não respondeu logo no clique, o bot confirma sozinho (deferUpdate),
//      ganhando até 15 minutos para terminar o trabalho (banco lento, API do Discord, etc.).
//   2. Depois disso, update/reply/editReply/followUp do próprio handler continuam funcionando
//      (são convertidos para o que o Discord aceita), então nenhum handler precisa mudar.
//   3. Se o handler falhar, a pessoa recebe um aviso em vez de "Esta interação falhou".
// Com AUTO_DEFER_MS = 0 o clique é confirmado na hora (os três pontinhos somem) e o handler responde depois.
// Botões que respondem sem esperar nada (banco, API) continuam respondendo direto.
// TODOS os botões passam por aqui, inclusive os que abrem modal (veja MODAL_AUTO_DEFER_MS).
const AUTO_DEFER_MS = Number(process.env.BOTAO_CONFIRMA_MS ?? 0);
// Botões que abrem modal precisam abrir a janela como PRIMEIRA resposta, então ganham uma folga maior antes da
// confirmação automática (o Discord corta aos 3s). Se um deles demorar mais que isso, ele é confirmado sozinho:
// se era mesmo um botão de modal, a pessoa recebe "clique de novo" em vez de "Esta interação falhou";
// se a lista abaixo estiver desatualizada e o botão não abre modal, ele é salvo pela confirmação.
const MODAL_AUTO_DEFER_MS = Number(process.env.BOTAO_CONFIRMA_MODAL_MS ?? 2600);
const EPHEMERAL = MessageFlags.Ephemeral;
const TESTE_ATRASO = Number(process.env.TESTE_ATRASO_BOTOES) || 0; // lida uma vez, não a cada clique

// Botões que abrem modal: o Discord só aceita o modal como primeira resposta, então eles NÃO podem ser
// confirmados cedo (deferUpdate/deferReply impediriam o modal). Eles esperam MODAL_AUTO_DEFER_MS em vez de
// AUTO_DEFER_MS. Ao criar um botão novo que abre modal, adicione o customId aqui.
const MODAL_BUTTONS = [
  /^menu_search$/, // /menu: botão Buscar
  /^help:search$/, // /help: botão Pesquisar
  /^sr:(new|ajn|ajm|pzx|rqpp|dme|cte|mdi|mdt|apc|btm|emo|wnte|wnah|wnai|wnat|wneb)(:|$)/, // /sorteio
  /^ar:al:(domAllow|domBlock|wrap|guilds|msg)$/, // anti-link
  /^apar_(avatar_set|banner_set|prefixo_set|nome_set|status_cfg|status_text)$/, // aparência
  /^bumpcfg_(timing|text|embed|media)(:|$)/, // bump
  /^chcfg_edit(:|$)/, // calls (configuração)
  /^pcall_edit$/, // presença em call: editar a rotação de status
  /^cpn_limit$/, // painel da call: limite de pessoas
  /^clcfg_edit(:|$)/, // comando cl
  /^nukecfg_(edit|text|color|media)(:|$)/, // comando nnuke
  /^msg:(txt:edit|med:(main|thumb)|look:hex|aud:set)$/, // criador de mensagens
  /^msg:btn:(add|edit)(:|$)/,
  /^msg:rsp:(txt|img|thumb|hex)(:|$)/,
  /^msg:rbtn:(add|edit)(:|$)/,
  /^port_(msg|color|img|thumb|delay|age)(:|$)/, // portaria
  /^pcfg_(emoji|cdel_edit)(:|$)/, // posts
  /^post_comment(:|$)/,
  /^ausentes_edit$/, // ausentes: tempo no canal
  /^bumpcfg_hex(:|$)/, // bump: cor em HEX
  /^invcfg_edit:fakedays$/, // convites: idade mínima
  /^msg:edit:(id|link)$/, // criador de mensagens: editar por ID ou link
  /^pcfg_(create|frules)(:|$)/, // posts: criar e regras
  /^rmcfg_edit:/, // groles (configuração)
  /^grl:srch(:|$)/, // groles: buscar
  /^sptcfg_edit:/, // spotify (configuração)
  /^tcfg_(tb|hours|off_text)(:|$)/, // ticket: botões de ação, horários e texto fora do horário
  /^tcfg_im:[^:]+:[a-z]+_(main|thumb)$/, // ticket: botões de imagem e imagem de canto
  /^ticket_open:/, // abre modal quando o painel pede motivo
  /^tstaff_act:[^:]+:mention$/, // Painel staff (menu de três pontos): Mencionar autor abre o modal do recado
  /^uba:(add|search)$/, // unbanall: banir pessoas e buscar banidos
  /^figs:(imp|add)$/, // /menu: Figurinhas
  /^emos:(imp|add)$/, // /menu: Emojis
  /^dup:[^:]+:(rename|filter)$/, // /duplicar-categoria: nomes da cópia e filtro por nome
  /^bp_token_set$/, // cargos por perfil: token
  /^bp_panel:[^:]+:(txt|img_main|img_thumb|hex|btn_main|btn_add|btn_edit:\d+|add_pattern|rp_txt|rp_hex|rp_img|rp_thumb|rp_link_add)$/, // cargos por perfil: editor
  /^tp_panel:[^:]+:(txt|img_main|img_thumb|hex|btn_main|btn_add|btn_edit:\d|rp_txt|rp_hex|rp_img|rp_thumb|rp_link_add)$/, // cargos por tag: editor
  /^tcfg_(new|a_text|a_color|a_images|m_mode|m_btn|m_ph|o_add|o_edit|o_emoji|o_rmopen|i_text|sp_edit|c_text|i_opttitle|i_arch|su_text|su_btn|cc_text|lim_text|color|g_limit|x_rename)(:|$)/, // ticket (configuração)
];

const opensModal = (customId) => MODAL_BUTTONS.some((re) => re.test(String(customId)));

const noticePayload = (content) => ({
  components: [new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(content))],
  flags: MessageFlags.IsComponentsV2 | EPHEMERAL,
});

// Se o Discord não responder (o webhook da interação trava neste servidor), registra em vez de ficar parado
function withTimeout(promise, label, ms = 10000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} sem resposta em ${ms / 1000}s`)), ms)),
  ]);
}

function withFlag(flags, flag) {
  return new MessageFlagsBitField(flags ?? 0).add(flag).bitfield;
}

function ephemeralOf(options) {
  if (!options) return false;
  if (options.ephemeral) return true;
  return options.flags != null && new MessageFlagsBitField(options.flags).has(EPHEMERAL);
}

async function editWebhookMessage(interaction, payload) {
  const { message } = interaction;
  const webhook = await interaction.client.fetchWebhook(message.webhookId);
  return webhook.editMessage(message.id, {
    allowedMentions: { parse: [] },
    ...payload,
    withComponents: true,
    ...(message.channel?.isThread?.() ? { threadId: message.channelId } : {}),
  });
}

// Instala, no próprio objeto da interação, versões dos métodos de resposta que se adaptam
// ao estado atual (ainda sem resposta / já confirmada pelo bot).
function instrument(interaction, deferMs = AUTO_DEFER_MS) {
  const native = {
    deferUpdate: interaction.deferUpdate.bind(interaction),
    deferReply: interaction.deferReply.bind(interaction),
    reply: interaction.reply.bind(interaction),
    update: interaction.update.bind(interaction),
    editReply: interaction.editReply.bind(interaction),
    followUp: interaction.followUp.bind(interaction),
    showModal: interaction.showModal?.bind(interaction),
  };

  let state = "none"; // none | update | reply | modal
  let ack = Promise.resolve();
  let auto = false; // a confirmação foi feita pelo wrapper (e não pelo handler)
  let pendingReply = null; // o handler pediu deferReply, mas já confirmamos com deferUpdate
  let replyMessage = null; // mensagem criada no lugar do "deferReply" convertido

  const afterAck = (fn) => ack.then(fn);

  interaction.deferUpdate = (options) => {
    if (state === "none") {
      state = "update";
      return (ack = native.deferUpdate(options));
    }
    return ack.then(() => undefined);
  };

  interaction.deferReply = (options) => {
    if (state === "none") {
      state = "reply";
      return (ack = native.deferReply(options));
    }
    if (auto && state === "update") {
      pendingReply = options ?? {};
      return ack.then(() => undefined);
    }
    return native.deferReply(options);
  };

  interaction.reply = (options) => {
    if (state === "none") {
      state = "reply";
      return (ack = native.reply(options));
    }
    return afterAck(() => withTimeout(native.followUp(options), "followUp"));
  };

  interaction.update = (options) => {
    if (state === "none") {
      state = "update";
      return (ack = native.update(options));
    }
    // Já confirmada: edita a mensagem do botão.
    // Mensagem pública: edita direto (message.edit), igual ao painel groles. Neste servidor as edições pelo
    // webhook da interação (editReply) travam sem erro, então só são usadas em mensagens efêmeras, que não
    // têm outro jeito de serem editadas.
    return afterAck(() => {
      const payload = typeof options === "string" ? { content: options } : { ...options };
      const message = interaction.message;
      if (message?.edit && !message.flags?.has(EPHEMERAL)) {
        // Mensagem de webhook (ex.: posts das Redes sociais): o bot não é o autor, só o webhook pode editar.
        // Respostas de interação também têm webhookId (o do próprio bot) e seguem pelo message.edit.
        if (message.webhookId && message.webhookId !== interaction.applicationId) return editWebhookMessage(interaction, payload);
        return message.edit(payload);
      }
      return withTimeout(native.editReply(options), "editReply");
    });
  };

  interaction.editReply = (options) =>
    afterAck(async () => {
      if (pendingReply) {
        const eph = ephemeralOf(pendingReply);
        pendingReply = null;
        const payload = typeof options === "string" ? { content: options } : { ...options };
        if (eph) payload.flags = withFlag(payload.flags, EPHEMERAL);
        replyMessage = await native.followUp(payload);
        return replyMessage;
      }
      if (replyMessage) return interaction.webhook.editMessage(replyMessage.id, options);
      return native.editReply(options);
    });

  interaction.followUp = (options) => afterAck(() => withTimeout(native.followUp(options), "followUp"));

  if (native.showModal) {
    interaction.showModal = (modal) => {
      if (state === "none") {
        state = "modal";
        return (ack = native.showModal(modal));
      }
      // O Discord não aceita modal depois que a interação já foi confirmada
      const err = new Error("Modal pedido depois da interação já ter sido confirmada (demorou demais).");
      err.code = "MODAL_TOO_LATE";
      return Promise.reject(err);
    };
  }

  const timer = setTimeout(() => {
    if (state !== "none") return;
    state = "update";
    auto = true;
    if (deferMs > 0) console.log(`[BOTAO] Confirmação automática (${deferMs}ms): ${interaction.customId}`);
    ack = native.deferUpdate().catch((err) => {
      console.error("[INTERACTION] Não consegui confirmar a interação:", err?.message ?? err);
    });
  }, deferMs);

  return () => clearTimeout(timer);
}

// Executa o handler de um botão com confirmação automática e aviso de erro.
// bubble: true = depois de limpar o timer, repassa o erro para quem chamou (usado pelos selects, que já tinham
// o aviso próprio do events/interactionCreate.js)
async function runProtected(interaction, handler, { deferMs, bubble = false } = {}) {
  const stop = instrument(interaction, deferMs);
  try {
    // Só para testar: defina TESTE_ATRASO_BOTOES=5000 (ms) nas variáveis de ambiente e todo botão protegido
    // passa a demorar esse tempo antes de responder. Remova a variável depois do teste.
    if (TESTE_ATRASO > 0) await new Promise((resolve) => setTimeout(resolve, TESTE_ATRASO));
    return await handler(interaction);
  } catch (err) {
    if (bubble) throw err;
    console.error(`[BOTAO] Erro em ${interaction.customId}:`, err);
    const content =
      err?.code === "MODAL_TOO_LATE"
        ? "Demorei para responder e não consegui abrir a janela. Clique no botão de novo."
        : "Não consegui concluir essa ação. Tente de novo; se continuar, abra o painel novamente.";
    const payload = noticePayload(content);
    // reply() do wrapper vira followUp se a interação já foi confirmada
    await interaction.reply(payload).catch(() => interaction.followUp(payload).catch(() => {}));
  } finally {
    stop();
  }
}

module.exports = { runProtected, opensModal, AUTO_DEFER_MS, MODAL_AUTO_DEFER_MS };
