// Junta todos os botões de "Restaurar" de uma tela num menu de três pontos (Overflow Menu, tipo 25)
// com as opções em vermelho, fora do container e sempre em último lugar.
// Os custom_id continuam os mesmos, então os handlers não mudam.
// O clique no item chega como botão (events/overflowMenuCompat.js).

// [padrão do custom_id, nome da opção]. As confirmações (_yes, _ok) ficam de fora de propósito.
const RESETS = [
  [/^tcfg_tbreset:/, "Restaurar padrão"],
  [/^tcfg_i_chanreset:/, "Usar o canal do painel"],
  [/^tcfg_r_reset:[^:]+:attend/, "Restaurar cargos de atendimento"],
  [/^tcfg_r_reset:[^:]+:mention/, "Restaurar cargos marcados"],
  [/^tcfg_o_rolesreset:/, "Usar os cargos do painel"],
  [/^tcfg_sp_catreset:/, "Restaurar categoria"],
  [/^chcfg_reset$/, "Restaurar tudo"],
  [/^chcfg_clear:text$/, "Restaurar texto"],
  [/^chcfg_reset_ui$/, "Restaurar aparência"],
  [/^chcfg_buttons_reset$/, "Restaurar botões"],
  [/^chcfg_reset_msgs$/, "Restaurar mensagens"],
  [/^chcfg_reset_behavior$/, "Restaurar comportamento"],
  [/^bumpcfg_reset$/, "Restaurar padrão"],
  [/^bumpcfg_resetmsg(:|$)/, "Restaurar mensagem"],
  [/^clcfg_reset$/, "Restaurar padrão"],
  [/^ausentes_reset$/, "Restaurar padrão"],
  [/^invcfg_reset$/, "Restaurar tudo"],
  [/^sptcfg_reset$/, "Restaurar padrão"],
  [/^sptcfg_resetcolors$/, "Restaurar cores"],
  [/^sptcfg_resetshape$/, "Restaurar formato"],
  [/^sptcfg_resetpos$/, "Restaurar posição"],
  [/^sptcfg_resettexts$/, "Restaurar textos"],
  [/^sptcfg_resetmsg$/, "Mensagem padrão"],
  [/^nukecfg_reset$/, "Restaurar configurações"],
  [/^nukecfg_resetmsg$/, "Restaurar mensagem"],
  [/^rmcfg_reset_rules$/, "Restaurar regras"],
  [/^rmcfg_reset_ui$/, "Restaurar aparência"],
  [/^(bp|tp)_panel:.*:txt_reset$/, "Restaurar texto"],
  [/^(bp|tp)_panel:.*:rp_reset$/, "Restaurar resposta"],
  [/^sr:dmr:/, "Restaurar texto da DM"],
  [/^sr:wnx:/, "Restaurar padrão"],
  [/^sr:wntr:/, "Restaurar modelos"],
  [/^sr:ctr:/, "Restaurar modelo do bloco"],
  [/^pcfg_resetbtn:/, "Restaurar botão"],
  [/^msg:send:reset$/, "Limpar rascunho"],
];

const labelOf = (id) => RESETS.find(([re]) => re.test(id ?? ""))?.[1];
const TITLE = /restaur|padr[aã]o|limpar/i;

function resetToMenu(components) {
  const found = [];
  let postsLook = false;

  const take = (button) => {
    const label = button?.type === 2 ? labelOf(button.custom_id) : null;
    if (!label) return false;
    if (!found.some((i) => i.custom_id === button.custom_id)) {
      found.push({ type: 26, style: 2, custom_id: button.custom_id, label, ...(button.disabled ? { disabled: true } : {}) });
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
    found.push({ type: 26, style: 2, custom_id: "pcfg_lookreset", label: "Restaurar aparência padrão" });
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
