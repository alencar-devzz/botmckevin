// Junta todos os botões de "Restaurar" de uma tela num menu de três pontos (Overflow Menu, tipo 25)
// com as opções em vermelho, fora do container e sempre em último lugar.
// Os custom_id continuam os mesmos, então os handlers não mudam.
// O clique no item chega como botão (events/overflowMenuCompat.js).

// Todas saem com o emoji da borracha e uma descrição.
const ERASER = { name: "eraser", id: "1585404066010505226" };
const DANGER = 2; // estilo do item de menu: 2 = vermelho

// [padrão do custom_id, nome da opção, descrição]. As confirmações (_yes, _ok) ficam de fora de propósito.
const RESETS = [
  [/^tcfg_tbreset:/, "Restaurar padrão", "Volta esta parte do painel ao padrão."],
  [/^tcfg_i_chanreset:/, "Usar o canal do painel", "Os tickets voltam a abrir no canal do painel."],
  [/^tcfg_r_reset:[^:]+:attend/, "Restaurar cargos de atendimento", "Volta aos cargos de atendimento padrão."],
  [/^tcfg_r_reset:[^:]+:mention/, "Restaurar cargos marcados", "Volta aos cargos marcados padrão."],
  [/^tcfg_o_rolesreset:/, "Usar os cargos do painel", "Esta opção volta a usar os cargos do painel."],
  [/^tcfg_sp_catreset:/, "Restaurar categoria", "Volta à categoria padrão."],
  [/^chcfg_reset$/, "Restaurar tudo", "Volta todo o gerenciador de calls ao padrão."],
  [/^chcfg_clear:text$/, "Restaurar texto", "Volta o texto ao padrão."],
  [/^chcfg_reset_ui$/, "Restaurar aparência", "Volta textos, botões e cor ao padrão."],
  [/^chcfg_buttons_reset$/, "Restaurar botões", "Volta nomes e cores dos botões ao padrão."],
  [/^chcfg_reset_msgs$/, "Restaurar mensagens", "Volta todas as respostas ao padrão."],
  [/^chcfg_reset_behavior$/, "Restaurar comportamento", "Volta o comportamento ao padrão."],
  [/^bumpcfg_reset$/, "Restaurar padrão", "Volta todo o bump reminder ao padrão."],
  [/^bumpcfg_resetmsg(:|$)/, "Restaurar mensagem", "Volta texto e visual da mensagem ao padrão."],
  [/^clcfg_reset$/, "Restaurar padrão", "Volta todo o comando cl ao padrão."],
  [/^ausentes_reset$/, "Restaurar padrão", "Volta o canal de ausentes ao padrão."],
  [/^invcfg_reset$/, "Restaurar tudo", "Volta todos os ajustes de convites ao padrão."],
  [/^sptcfg_reset$/, "Restaurar padrão", "Volta todo o comando spotify ao padrão."],
  [/^sptcfg_resetcolors$/, "Restaurar cores", "Volta as cores do card ao padrão."],
  [/^sptcfg_resetshape$/, "Restaurar formato", "Volta o formato do card ao padrão."],
  [/^sptcfg_resetpos$/, "Restaurar posição", "Volta as posições do card ao padrão."],
  [/^sptcfg_resettexts$/, "Restaurar textos", "Volta os textos do card ao padrão."],
  [/^sptcfg_resetmsg$/, "Mensagem padrão", "Volta a mensagem ao texto padrão."],
  [/^nukecfg_reset$/, "Restaurar configurações", "Volta todas as configurações do nnuke ao padrão."],
  [/^nukecfg_resetmsg$/, "Restaurar mensagem", "Volta a mensagem do nnuke ao padrão."],
  [/^rmcfg_reset_rules$/, "Restaurar regras", "Volta as regras de cargos ao padrão."],
  [/^rmcfg_reset_ui$/, "Restaurar aparência", "Volta o visual do painel ao padrão."],
  [/^(bp|tp)_panel:.*:txt_reset$/, "Restaurar texto", "Volta o texto ao padrão."],
  [/^(bp|tp)_panel:.*:rp_reset$/, "Restaurar resposta", "Volta a resposta ao padrão."],
  [/^sr:dmr:/, "Restaurar texto da DM", "Volta o texto da DM ao modelo original."],
  [/^sr:wnx:/, "Restaurar padrão", "Volta esta parte ao padrão."],
  [/^sr:wntr:/, "Restaurar modelos", "Volta os modelos ao padrão."],
  [/^sr:ctr:/, "Restaurar modelo do bloco", "Volta o modelo do bloco ao padrão."],
  [/^pcfg_resetbtn:/, "Restaurar botão", "Volta o botão ao padrão."],
  [/^msg:send:reset$/, "Limpar rascunho", "Apaga o rascunho atual."],
];

const resetOf = (id) => RESETS.find(([re]) => re.test(id ?? ""));

const menuItem = (customId, label, description, disabled) => ({
  type: 26,
  style: DANGER,
  custom_id: customId,
  label,
  description,
  emoji: { ...ERASER },
  ...(disabled ? { disabled: true } : {}),
});
const TITLE = /restaur|padr[aã]o|limpar/i;

function resetToMenu(components) {
  const found = [];
  let postsLook = false;

  const take = (button) => {
    const reset = button?.type === 2 ? resetOf(button.custom_id) : null;
    if (!reset) return false;
    if (!found.some((i) => i.custom_id === button.custom_id)) {
      found.push(menuItem(button.custom_id, reset[1], reset[2], button.disabled));
    }
    return true;
  };

  const visit = (node) => {
    if (node.type === 3 && node.custom_id === "pcfg_look") postsLook = true;
    if (node.type === 9 && take(node.accessory)) {
      // seção que só servia para restaurar some inteira; se tinha outro texto, o texto fica
      return TITLE.test(String(node.components[0]?.content ?? "").split("\n")[0]) ? [] : node.components;
    }
    if (node.type === 1) {
      const rest = node.components.filter((c) => !take(c));
      return rest.length ? [{ ...node, components: rest }] : [];
    }
    if (node.type === 17) {
      const inner = node.components.flatMap(visit);
      while (inner.at(-1)?.type === 14) inner.pop();
      const clean = inner.filter((c, i) => !(c.type === 14 && inner[i - 1]?.type === 14));
      return clean.length ? [{ ...node, components: clean }] : [];
    }
    if (node.type === 24) {
      const items = node.items
        .map((item) => ({ ...item, components: item.components.flatMap(visit) }))
        .filter((item) => item.components.length);
      return items.length ? [{ ...node, items }] : [];
    }
    return [node];
  };

  const list = components.map((c) => (typeof c?.toJSON === "function" ? c.toJSON() : c));
  const result = list.flatMap(visit);
  if (postsLook) {
    found.push(menuItem("pcfg_lookreset", "Restaurar aparência padrão", "Volta o visual dos posts ao padrão."));
  }
  if (!found.length) return list;

  // até 8 opções por menu
  const menus = [];
  for (let i = 0; i < found.length; i += 8) menus.push({ type: 25, groups: [{ components: found.slice(i, i + 8) }] });

  const last = result.at(-1);
  const fits = last?.type === 1 && last.components.every((c) => c.type === 2 || c.type === 25) && last.components.length + menus.length <= 5;
  if (fits) result[result.length - 1] = { ...last, components: [...last.components, ...menus] };
  else result.push({ type: 1, components: menus });
  return result;
}

module.exports = { resetToMenu };
