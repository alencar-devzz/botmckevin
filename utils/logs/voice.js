const { activeCategory, deliver } = require("./send");
const { add, listLimited } = require("./batch");
const { userChip, channelChip, code, field, group } = require("./format");
const { getAusentesConfig } = require("../ausentes/store");

const members = (channel) => [...channel.members.values()];
const listUsers = (list) => (list.length ? list.map((m) => `<@${m.id}>`).join(", ") : code("ninguém"));

// Um evento sozinho continua com o log detalhado; vários seguidos viram um log único
async function flushVoice(guild, cfg, items) {
  if (items.length === 1) return deliver(guild, cfg, items[0].spec);

  const joins = items.filter((i) => i.kind === "join");
  const leaves = items.filter((i) => i.kind === "leave");
  const moves = items.filter((i) => i.kind === "move");
  const people = new Set(items.map((i) => i.userId));

  const nodes = [
    group("Resumo", [
      field("Total de eventos", code(items.length)),
      field("Pessoas envolvidas", code(people.size)),
      field("Entraram", code(joins.length)),
      field("Saíram", code(leaves.length)),
      field("Trocaram de call", code(moves.length)),
    ]),
  ];
  if (joins.length) nodes.push(group("Entraram", listLimited(joins.map((i) => `<@${i.userId}> → <#${i.toId}>`))));
  if (leaves.length) nodes.push(group("Saíram", listLimited(leaves.map((i) => `<@${i.userId}> ← <#${i.fromId}>`))));
  if (moves.length) {
    nodes.push(group("Trocaram de call", listLimited(moves.map((i) => `<@${i.userId}> <#${i.fromId}> → <#${i.toId}>`))));
  }

  return deliver(guild, cfg, { title: "Atividade em massa nas calls", items: nodes });
}

module.exports = [
  {
    name: "voiceStateUpdate",
    async execute(oldState, newState) {
      const member = newState.member ?? oldState.member;
      if (!member) return;
      if (oldState.channelId === newState.channelId) return; // mute, câmera etc. não entram

      // Entrada/saída do canal de ausentes tem log próprio (Logs do canal de ausentes): não duplica aqui
      const ausentes = await getAusentesConfig(newState.guild.id);
      if (
        ausentes.enabled &&
        ausentes.channelId &&
        (oldState.channelId === ausentes.channelId || newState.channelId === ausentes.channelId)
      ) {
        return;
      }

      const { guild } = newState;
      const cfg = await activeCategory(guild, "calls", member.user.bot);
      if (!cfg) return;

      const base = { thumbnail: member.displayAvatarURL() };
      let item;

      if (!oldState.channelId && newState.channelId) {
        // Entrou
        const inCall = members(newState.channel);
        item = {
          kind: "join",
          toId: newState.channelId,
          spec: {
            ...base,
            title: "Membro entrou na call",
            items: [
              group("Usuário", [userChip(member.user)]),
              group("Detalhes", [
                field("Canal", channelChip(newState.channel)),
                field(`Na call (${inCall.length})`, listUsers(inCall)),
              ]),
            ],
          },
        };
      } else if (oldState.channelId && !newState.channelId) {
        // Saiu
        const left = members(oldState.channel);
        item = {
          kind: "leave",
          fromId: oldState.channelId,
          spec: {
            ...base,
            title: "Membro saiu da call",
            items: [
              group("Usuário", [userChip(member.user)]),
              group("Detalhes", [
                field("Canal", channelChip(oldState.channel)),
                field(`Restam (${left.length})`, listUsers(left)),
              ]),
            ],
          },
        };
      } else {
        // Trocou de call
        const inNew = members(newState.channel);
        item = {
          kind: "move",
          fromId: oldState.channelId,
          toId: newState.channelId,
          spec: {
            ...base,
            title: "Membro trocou de call",
            items: [
              group("Usuário", [userChip(member.user)]),
              group("Detalhes", [
                field("De", channelChip(oldState.channel)),
                field("Para", channelChip(newState.channel)),
                field(`Na call (${inNew.length})`, listUsers(inNew)),
              ]),
            ],
          },
        };
      }

      item.userId = member.id;
      add(`voice:${guild.id}`, item, (items) => flushVoice(guild, cfg, items), { window: 2500, maxWait: 10000 });
    },
  },
];
