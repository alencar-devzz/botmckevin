const { TextInputStyle } = require("discord.js");
const { textLabel, selectLabel, uploadLabel, modal, clip } = require("./modalHelpers");
const { parseHex } = require("../utils/msgBuilder/store");
const { LIMITS, TARGETS, COINS_LIMIT } = require("../utils/eventoMoedas/defaults");
const { formatShort } = require("../utils/eventoMoedas/time");

// Modais do Evento de Moedas. IDs: "em:modal:<ação>"
//   em:modal:emoji · em:modal:cmd · em:modal:reward · em:modal:tempos · em:modal:ed:<alvo>:<text|img|thumb|hex>

const PAGE_SIZE = 25; // limite de opções de um select

// Emojis do servidor em ordem alfabética (estáveis entre uma abertura e outra do modal)
const serverEmojis = (guild) =>
  [...guild.emojis.cache.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

const emojiMarkup = (e) => `<${e.animated ? "a" : ""}:${e.name}:${e.id}>`;

// Modal do emoji de reação: campo para o ID e select com os emojis do servidor
function buildEmojiModal(guild, page = 0) {
  const all = serverEmojis(guild);
  const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
  const slice = all.slice(Math.min(page, pages - 1) * PAGE_SIZE, Math.min(page, pages - 1) * PAGE_SIZE + PAGE_SIZE);

  const fields = [
    textLabel({
      id: "emoji",
      label: "ID do emoji",
      description: "ID de um emoji do servidor. Também aceita um emoji padrão, como 🪙.",
      max: 100,
      placeholder: "Ex.: 123456789012345678",
    }),
  ];

  if (slice.length) {
    fields.push(
      selectLabel({
        id: "server",
        label: "Emoji do servidor",
        description: "Ou escolha um emoji da lista. Se o ID acima estiver preenchido, ele vale mais.",
        placeholder: "Escolha um emoji do servidor",
        min: 0,
        required: false,
        options: slice.map((e) => ({
          label: clip(e.name, 100),
          value: emojiMarkup(e),
          description: `ID ${e.id}`,
          emoji: { id: e.id, name: e.name, animated: Boolean(e.animated) },
        })),
      })
    );
  }

  return modal("em:modal:emoji", "Emoji de reação", ...fields);
}

function buildCommandModal(current) {
  return modal(
    "em:modal:cmd",
    "Texto de participação",
    textLabel({
      id: "name",
      label: "O que digitar para participar",
      description: "Texto livre, sem prefixo. Vale a mensagem inteira.",
      max: LIMITS.command,
      required: true,
      value: current,
      placeholder: "Ex.: pegar",
    })
  );
}

// Recompensa: o mínimo e o máximo de moedas (máximo vazio = valor fixo)
function buildRewardModal(config) {
  const fixed = config.coinsMin === config.coinsMax;
  return modal(
    "em:modal:reward",
    "Moedas por evento",
    textLabel({
      id: "min",
      label: "Moedas (mínimo)",
      description: "Menor quantidade que a pessoa pode ganhar. Só números.",
      max: 10,
      required: true,
      value: String(config.coinsMin),
      placeholder: `Ex.: 100 (de ${COINS_LIMIT.min} a ${COINS_LIMIT.max})`,
    }),
    textLabel({
      id: "max",
      label: "Moedas (máximo)",
      description: "Maior quantidade. Deixe vazio para sempre dar o mesmo valor (valor fixo).",
      max: 10,
      required: false,
      value: fixed ? "" : String(config.coinsMax),
      placeholder: "Ex.: 300",
    })
  );
}

// Tempos da limpeza de mensagens. Campos vazios mantêm o valor atual.
function buildTimesModal(config) {
  const hint = "Ex.: 0 (na hora), 10s, 5m, 1h30m.";
  return modal(
    "em:modal:tempos",
    "Tempos",
    textLabel({
      id: "first",
      label: "Sortear o ganhador após o 1º comando",
      description: "Conta a partir de quem digitar primeiro. 0 = desligado (vale a janela inteira). Ex.: 10s.",
      max: 12,
      value: formatShort(config.closeAfterFirstMs),
      placeholder: "Ex.: 10s",
    }),
    textLabel({
      id: "embed",
      label: "Apagar a embed após",
      description: `Também vale para as mensagens ligadas a ela. ${hint}`,
      max: 12,
      value: formatShort(config.embedDeleteMs),
      placeholder: "Ex.: 10s",
    }),
    textLabel({
      id: "winsend",
      label: "Enviar o ganhador após",
      description: `Espera depois do fim do evento. ${hint}`,
      max: 12,
      value: formatShort(config.winSendDelayMs),
      placeholder: "Ex.: 5s",
    }),
    textLabel({
      id: "windel",
      label: "Apagar a mensagem do ganhador após",
      description: `Só vale com a exclusão da embed desligada. ${hint}`,
      max: 12,
      value: formatShort(config.winDeleteMs),
      placeholder: "Ex.: 1m",
    }),
    textLabel({
      id: "trigger",
      label: "Apagar mensagem de quem digitou após",
      description: `Só vale com a exclusão da embed desligada. ${hint}`,
      max: 12,
      value: formatShort(config.triggerDeleteMs),
      placeholder: "Ex.: 3s",
    })
  );
}

// Texto da mensagem (evento ou ganhador). Sem texto personalizado, já vem preenchido com o padrão para editar.
function buildTextModal(target, value) {
  const T = TARGETS[target];
  return modal(
    `em:modal:ed:${target}:text`,
    clip(`Texto: ${T.title}`, 45),
    textLabel({
      id: "text",
      label: "Texto",
      description: "Markdown aceito. Use [separador] ou [separador_largo] para dividir.",
      style: TextInputStyle.Paragraph,
      max: T.maxText,
      value: value || T.defaultText,
      placeholder: "Escreva o texto da mensagem",
    })
  );
}

// kind: "img" (imagem principal) ou "thumb" (miniatura)
function buildImageModal(target, kind) {
  return modal(
    `em:modal:ed:${target}:${kind}`,
    kind === "thumb" ? "Miniatura da mensagem" : "Imagem principal",
    uploadLabel({
      id: "file",
      label: "Enviar imagem",
      description: "Escolha uma imagem (png, jpg, gif ou webp) de até 4 MB.",
    }),
    textLabel({
      id: "link",
      label: "Ou use o link de uma imagem",
      description: "Só use se não enviou um arquivo acima.",
      max: 500,
      placeholder: "https://exemplo.com/imagem.png",
    })
  );
}

function buildHexModal(target, current) {
  return modal(
    `em:modal:ed:${target}:hex`,
    "Cor personalizada",
    textLabel({
      id: "hex",
      label: "Cor em HEX",
      description: "Use #RRGGBB ou a forma curta #RGB.",
      max: 7,
      required: true,
      value: parseHex(current) ?? "",
      placeholder: "#5865F2",
    })
  );
}

module.exports = { PAGE_SIZE, serverEmojis, buildEmojiModal, buildCommandModal, buildRewardModal, buildTimesModal, buildTextModal, buildImageModal, buildHexModal };
