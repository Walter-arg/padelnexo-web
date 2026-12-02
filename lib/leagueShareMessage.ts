// GEMELO: d:\PROYECTO-APP\padel-amateur-app\src\utils\leagueShareMessage.js
// Mismo mensaje de WhatsApp en los dos lados (boton "Compartir link" en la
// app, "Copiar link" en esta dashboard). Deliberadamente sin depender de
// nada de Firebase, para poder testearlo con el test runner nativo de Node.

const DAY_LABELS: Record<string, string> = {
  monday: "Lunes",
  tuesday: "Martes",
  wednesday: "Miercoles",
  thursday: "Jueves",
  friday: "Viernes",
  saturday: "Sabado",
  sunday: "Domingo",
};

type ScheduleConfig = {
  mode?: string;
  dayKey?: string;
  timeSlots?: string[];
};

type LeagueLike = {
  nombre?: string;
  teamType?: string;
  categoria?: string;
  complejoNombre?: string;
  scheduleConfig?: ScheduleConfig;
};

export function buildLeagueScheduleLabel(scheduleConfig: ScheduleConfig = {}): string {
  const timeSlots = Array.isArray(scheduleConfig?.timeSlots) ? scheduleConfig.timeSlots.filter(Boolean) : [];
  const timeLabel = timeSlots.join(" / ");

  if (scheduleConfig?.mode === "weekly_coordination") {
    return timeLabel ? `A coordinar - ${timeLabel}` : "A coordinar semana a semana";
  }

  const dayLabel = DAY_LABELS[scheduleConfig?.dayKey ?? ""] || "Dia a definir";
  return timeLabel ? `${dayLabel} ${timeLabel}` : dayLabel;
}

export function buildLeagueShareMessage(league: LeagueLike = {}, registrationUrl: string = ""): string {
  const teamTypeLabel = league?.teamType === "individual" ? "Individual" : "En pareja";
  const categoryLabel = league?.categoria || "Libre";
  const scheduleLabel = buildLeagueScheduleLabel(league?.scheduleConfig || {});
  const venueLabel = league?.complejoNombre || "";

  const lines = [
    `Inscribite a la liga "${league?.nombre || "la liga"}" en PadelNexo:`,
    `${teamTypeLabel} - ${categoryLabel}`,
    scheduleLabel,
  ];

  if (venueLabel) {
    lines.push(venueLabel);
  }

  lines.push(registrationUrl);

  return lines.join("\n");
}
