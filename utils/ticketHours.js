// Horário de atendimento dos tickets
const DEFAULT_HOURS = { on: false, start: "09:00", end: "18:00", tz: "America/Sao_Paulo", block: true, noSat: false, noSun: false };
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

const minutes = (value) => {
  const m = String(value).trim().match(TIME);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

const validZone = (tz) => {
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

// Turnos que atravessam a madrugada contam no dia em que começaram
function isOpen(hours, date = new Date()) {
  if (!hours?.on) return true;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: hours.tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  const now = Number(parts.hour) * 60 + Number(parts.minute);
  let day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  const start = minutes(hours.start);
  const end = minutes(hours.end);
  let inside;
  if (start === end) inside = true;
  else if (start < end) inside = now >= start && now < end;
  else {
    inside = now >= start || now < end;
    if (now < end) day = (day + 6) % 7;
  }
  return inside && !(hours.noSat && day === 6) && !(hours.noSun && day === 0);
}

module.exports = { DEFAULT_HOURS, minutes, validZone, isOpen };
