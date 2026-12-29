// Reserva publica de turnos via link, sin login ni app (ver
// turnosConfigs.onlineBookingEnabled, activable desde Preferencias en
// TurnosScreen.js). Mismo patron que lib/publicRegistration.ts (torneos) y
// lib/publicLeagueRegistration.ts (ligas): llama a Cloud Functions publicas
// que leen/escriben Firestore con el Admin SDK.

const GET_PUBLIC_TURNO_COMPLEX_INFO_URL =
  "https://southamerica-east1-padelnexo-7e4d5.cloudfunctions.net/getPublicTurnoComplexInfo";
const SUBMIT_PUBLIC_TURNO_RESERVATION_URL =
  "https://southamerica-east1-padelnexo-7e4d5.cloudfunctions.net/submitPublicTurnoReservation";
const CANCEL_PUBLIC_TURNO_RESERVATION_URL =
  "https://southamerica-east1-padelnexo-7e4d5.cloudfunctions.net/cancelPublicTurnoReservation";

export type PublicTurnoCourt = {
  id: string;
  name: string;
  environment: string;
  price60: number;
  price90: number;
  slotsByDate: Record<string, string[]>;
  reservedSlotsByDate: Record<string, string[]>;
};

export type PublicTurnoComplexInfo = {
  organizerId: string;
  organizerName: string;
  organizerLogoUrl: string;
  organizerWhatsAppNumber: string;
  complexKey: string;
  name: string;
  address: string;
  requiresOrganizerApproval: boolean;
  onlineBookingEnabled: boolean;
  courts: PublicTurnoCourt[];
};

export async function fetchPublicTurnoComplexInfo(
  organizerId: string,
  complexKey: string
): Promise<PublicTurnoComplexInfo> {
  const params = new URLSearchParams({ organizerId, complexKey });
  const response = await fetch(`${GET_PUBLIC_TURNO_COMPLEX_INFO_URL}?${params.toString()}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data?.error || "No pudimos cargar el complejo.");
  }

  return data as PublicTurnoComplexInfo;
}

export async function submitPublicTurnoReservation(payload: {
  organizerId: string;
  complexKey: string;
  courtId: string;
  dateMillis: number;
  time: string;
  durationMinutes: number;
  playerName: string;
  playerPhone: string;
}): Promise<{ id: string; status: string }> {
  const response = await fetch(SUBMIT_PUBLIC_TURNO_RESERVATION_URL, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data?.error || "No pudimos crear la reserva.");
  }

  return data;
}

export async function cancelPublicTurnoReservation(
  reservationId: string
): Promise<{ id: string; status: string }> {
  const response = await fetch(CANCEL_PUBLIC_TURNO_RESERVATION_URL, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ reservationId }),
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data?.error || "No pudimos cancelar el turno.");
  }

  return data;
}

// Mismo rango que HALF_HOUR_SLOTS en TurnosScreen.js (app) y
// app/dashboard/turnos/page.tsx (web): 8:00-23:30 y despues 24:00-26:30
// (madrugada siguiente, sin modulo 24) atados al dateMillis de la noche en
// la que empezaron.
function buildHalfHourSlots() {
  return Array.from({ length: 38 }, (_, index) => {
    const totalMinutes = 8 * 60 + index * 30;
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  });
}

// Pasa un horario interno de madrugada ("24:30") a su hora real de reloj
// ("00:30") para mostrarselo a una persona. Nunca usar el resultado para
// guardar, comparar o buscar en slotsByDate/reservedSlotsByDate.
export function formatSlotForDisplay(slot: string): string {
  const [hours, minutes] = String(slot || "")
    .split(":")
    .map((part) => Number.parseInt(part, 10));

  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return slot;
  }

  const totalMinutes = hours * 60 + minutes;
  const minutesInDay = ((totalMinutes % 1440) + 1440) % 1440;

  return `${String(Math.floor(minutesInDay / 60)).padStart(2, "0")}:${String(
    minutesInDay % 60
  ).padStart(2, "0")}`;
}

export function buildPublicTurnoDayOptions(daysAhead = 14): { dateMillis: number; label: string }[] {
  const days: { dateMillis: number; label: string }[] = [];
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);

  for (let index = 0; index < daysAhead; index += 1) {
    const date = new Date(cursor);
    date.setDate(cursor.getDate() + index);
    const raw = date.toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" });
    days.push({ dateMillis: date.getTime(), label: raw.charAt(0).toUpperCase() + raw.slice(1) });
  }

  return days;
}

export function getAvailableSlotsForCourt(court: PublicTurnoCourt, dateMillis: number): string[] {
  const configuredSlots = court.slotsByDate?.[String(dateMillis)] || [];
  const reservedSlots = new Set(court.reservedSlotsByDate?.[String(dateMillis)] || []);
  const allHalfHourSlots = buildHalfHourSlots();

  return configuredSlots
    .filter((slot) => allHalfHourSlots.includes(slot))
    .filter((slot) => !reservedSlots.has(slot))
    .sort();
}

export function isDurationAvailableForCourt(
  court: PublicTurnoCourt,
  dateMillis: number,
  slot: string,
  durationMinutes: number
): boolean {
  const reservedSlots = new Set(court.reservedSlotsByDate?.[String(dateMillis)] || []);
  const [hours, minutes] = slot.split(":").map((part) => Number.parseInt(part, 10));
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return false;

  const startMinutes = hours * 60 + minutes;
  const blockCount = Math.max(1, Math.ceil(durationMinutes / 30));

  for (let index = 0; index < blockCount; index += 1) {
    const blockMinutes = startMinutes + index * 30;
    const blockHours = Math.floor(blockMinutes / 60);
    const blockMins = blockMinutes % 60;
    const blockSlot = `${String(blockHours).padStart(2, "0")}:${String(blockMins).padStart(2, "0")}`;
    if (reservedSlots.has(blockSlot)) return false;
  }

  return true;
}
