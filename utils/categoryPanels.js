const { buildGeralPanel } = require("../ui/geral");
const { buildComunidadePanel } = require("../ui/comunidade");
const { buildModeracaoPanel } = require("../ui/moderacao");
const { buildSelfPanel } = require("../ui/self");
const { buildOutrosPanel } = require("../ui/outros");
const { getSystemStates } = require("./categoryStatus");

const BUILDERS = {
  geral: buildGeralPanel,
  comunidade: buildComunidadePanel,
  moderacao: buildModeracaoPanel,
  self: buildSelfPanel,
  outros: buildOutrosPanel,
};

// Monta o painel de uma categoria já com o emoji on/off de cada sistema.
// group = "geral" | "comunidade" | "moderacao" | "self" | "outros"
async function categoryPanel(group, guildId, page = 0) {
  const states = await getSystemStates(guildId, group);
  return (BUILDERS[group] ?? buildComunidadePanel)(page, states);
}

module.exports = { categoryPanel };
