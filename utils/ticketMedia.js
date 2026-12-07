const TicketImage = require("../database/models/TicketImage");
const { MAX_IMAGES } = require("./ticketSettings");

const MAX_FILE_BYTES = 4 * 1024 * 1024; // por imagem
const MAX_TOTAL_BYTES = 8 * 1024 * 1024; // soma das imagens de uma mensagem (limite de upload do Discord)

const EXT_BY_TYPE = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

// Uma "fonte" de imagem é um link (http...) ou um envio guardado no MongoDB ("db:<id>")
const isStored = (source) => String(source).startsWith("db:");
const storedId = (source) => String(source).slice(3);

// Transforma as fontes em itens para a galeria + arquivos para anexar na mensagem.
// withData=false só resolve os nomes (não carrega os bytes do MongoDB).
async function loadMedia(sources, prefix, { withData = false } = {}) {
  const ids = sources.filter(isStored).map(storedId);
  let query = ids.length ? TicketImage.find({ _id: { $in: ids } }) : null;
  if (query && !withData) query = query.select("-data");
  const docs = query ? await query : [];
  const byId = new Map(docs.map((d) => [String(d._id), d]));

  const items = [];
  const files = [];
  sources.forEach((source, index) => {
    if (!isStored(source)) {
      items.push(source);
      return;
    }
    const doc = byId.get(storedId(source));
    if (!doc) return; // o envio foi removido do banco
    const name = `${prefix}-${index + 1}.${doc.ext}`;
    items.push(`attachment://${name}`);
    if (withData) files.push({ attachment: Buffer.from(doc.data), name });
  });

  return { items, files };
}

// Imagem de canto (miniatura): um link ou um envio guardado. Retorna { thumb, files }
async function loadThumb(source, prefix, { withData = false } = {}) {
  if (!source) return { thumb: null, files: [] };
  if (!isStored(source)) return { thumb: source, files: [] };

  let query = TicketImage.findById(storedId(source));
  if (!withData) query = query.select("-data");
  const doc = await query;
  if (!doc) return { thumb: null, files: [] }; // o envio foi removido do banco

  const name = `${prefix}-canto.${doc.ext}`;
  return {
    thumb: `attachment://${name}`,
    files: withData ? [{ attachment: Buffer.from(doc.data), name }] : [],
  };
}

// Imagens do painel externo e do ticket interno de uma vez (galeria + imagem de canto).
// Os arquivos da imagem de canto entram em `files`, junto das demais imagens.
async function loadTicketMedia(settings, options = {}) {
  const none = { items: [], files: [], thumb: null };
  // onlyInternal: o botão Assumir só usa as imagens do ticket; pular as do painel evita ler MBs do MongoDB à toa
  const [panelMain, panelThumb, internalMain, internalThumb] = await Promise.all([
    options.onlyInternal ? none : loadMedia(settings.panelImages, "painel", options),
    options.onlyInternal ? { thumb: null, files: [] } : loadThumb(settings.panelThumb, "painel", options),
    loadMedia(settings.internalImages, "ticket", options),
    loadThumb(settings.internalThumb, "ticket", options),
  ]);
  return {
    panel: { ...panelMain, files: [...panelMain.files, ...panelThumb.files], thumb: panelThumb.thumb },
    internal: { ...internalMain, files: [...internalMain.files, ...internalThumb.files], thumb: internalThumb.thumb },
  };
}

// Baixa e guarda as imagens enviadas no modal. Retorna os ids guardados e os motivos de recusa.
async function saveUploads({ guildId, panelId = null, scope, files, existingSources, room }) {
  const stored = [];
  const rejected = [];

  const existingIds = existingSources.filter(isStored).map(storedId);
  const existingDocs = existingIds.length
    ? await TicketImage.find({ _id: { $in: existingIds } }).select("size")
    : [];
  let total = existingDocs.reduce((sum, d) => sum + d.size, 0);

  for (const file of files) {
    const name = file.name ?? "imagem";
    const type = String(file.contentType ?? "").split(";")[0].toLowerCase();
    const ext = EXT_BY_TYPE[type];

    if (stored.length >= room) {
      rejected.push(`${name}: limite de ${MAX_IMAGES} imagens`);
      continue;
    }
    if (!ext) {
      rejected.push(`${name}: formato não suportado (use png, jpg, gif ou webp)`);
      continue;
    }
    if (file.size > MAX_FILE_BYTES || total + file.size > MAX_TOTAL_BYTES) {
      rejected.push(`${name}: muito pesada (máx. 4 MB por imagem e 8 MB no total)`);
      continue;
    }

    try {
      const response = await fetch(file.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = Buffer.from(await response.arrayBuffer());
      if (data.length > MAX_FILE_BYTES) {
        rejected.push(`${name}: muito pesada (máx. 4 MB por imagem)`);
        continue;
      }

      const doc = await TicketImage.create({
        guildId,
        panelId,
        scope,
        name,
        contentType: type,
        ext,
        size: data.length,
        data,
      });
      stored.push(String(doc._id));
      total += data.length;
    } catch (err) {
      console.error("[TICKET IMAGENS] Erro ao baixar imagem:", err.message);
      rejected.push(`${name}: não consegui baixar a imagem`);
    }
  }

  return { stored, rejected };
}

// Apaga do MongoDB os envios que estavam nessas fontes
async function deleteUploads(sources) {
  const ids = sources.filter(isStored).map(storedId);
  if (ids.length) await TicketImage.deleteMany({ _id: { $in: ids } });
}

// Copia os envios guardados (usado ao duplicar um painel). Links são mantidos como estão.
async function cloneUploads(sources, panelId, scope) {
  const result = [];
  for (const source of sources) {
    if (!isStored(source)) {
      result.push(source);
      continue;
    }
    const doc = await TicketImage.findById(storedId(source)).lean();
    if (!doc) continue;
    const { _id, ...rest } = doc;
    const copy = await TicketImage.create({ ...rest, panelId, scope });
    result.push(`db:${copy._id}`);
  }
  return result;
}

// Nome amigável de cada fonte (para listar nos selects dos modais de imagens)
async function describeSources(sources) {
  const ids = sources.filter(isStored).map(storedId);
  const docs = ids.length ? await TicketImage.find({ _id: { $in: ids } }).select("name size") : [];
  const byId = new Map(docs.map((d) => [String(d._id), d]));

  return sources.map((source, index) => {
    if (isStored(source)) {
      const doc = byId.get(storedId(source));
      return {
        label: `${index + 1}. ${doc?.name ?? "imagem enviada"}`.slice(0, 100),
        description: doc ? `Enviada · ${Math.max(1, Math.round(doc.size / 1024))} KB` : "Enviada (arquivo indisponível)",
      };
    }
    return {
      label: `${index + 1}. ${String(source).replace(/^https?:\/\//i, "")}`.slice(0, 100),
      description: "Link",
    };
  });
}

module.exports = {
  isStored,
  loadMedia,
  loadTicketMedia,
  loadThumb,
  saveUploads,
  deleteUploads,
  describeSources,
  cloneUploads,
};
