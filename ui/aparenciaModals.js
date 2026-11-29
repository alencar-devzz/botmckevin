const { textLabel, uploadLabel, modal } = require("./modalHelpers");

// Avatar / banner: upload de imagem OU link
function buildImageModal(kind) {
  const title = kind === "avatar" ? "Avatar do bot" : "Banner do bot";
  return modal(
    `apar_modal_${kind}`,
    title,
    uploadLabel({
      id: "file",
      label: "Enviar imagem",
      description: "Escolha uma imagem da sua galeria (png, jpg, gif ou webp).",
    }),
    textLabel({
      id: "link",
      label: "Ou envie o link de uma imagem",
      description: "Use só se não enviou um arquivo acima.",
      max: 500,
      placeholder: "https://exemplo.com/imagem.png",
    })
  );
}

function buildPrefixoModal(current) {
  return modal(
    "apar_modal_prefixo",
    "Prefixo do bot",
    textLabel({
      id: "prefixo",
      label: "Novo prefixo",
      description: "Até 5 caracteres, sem espaços.",
      max: 5,
      required: true,
      value: current,
      placeholder: "Ex: n!",
    })
  );
}

function buildNomeModal(current) {
  return modal(
    "apar_modal_nome",
    "Nome do bot",
    textLabel({
      id: "nome",
      label: "Novo nome do bot",
      description: "Entre 2 e 32 caracteres.",
      max: 32,
      required: true,
      value: current,
    })
  );
}

module.exports = {
  buildImageModal,
  buildPrefixoModal,
  buildNomeModal,
};
