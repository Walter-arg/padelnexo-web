// Inscripcion publica a ligas via link, sin login. Mismo patron que
// lib/publicRegistration.ts (torneos): usa las Cloud Functions
// getPublicLeagueInfo / submitPublicLeagueRegistration, que validan todo
// server-side (nunca via Firestore rules directo desde el cliente).

const GET_PUBLIC_LEAGUE_INFO_URL =
  "https://southamerica-east1-padelnexo-7e4d5.cloudfunctions.net/getPublicLeagueInfo";
const SUBMIT_PUBLIC_LEAGUE_REGISTRATION_URL =
  "https://southamerica-east1-padelnexo-7e4d5.cloudfunctions.net/submitPublicLeagueRegistration";

export type PublicLeagueInfo = {
  id: string;
  nombre: string;
  teamType: "pair" | "individual";
  categoria: string;
  modalidadCategoria: string;
  scheduleLabel: string;
  venueName: string;
  roundPricePerPlayer: number;
  organizerName: string;
  organizerLogoUrl: string;
  status: string;
  open: boolean;
  reason: string;
};

export type PublicLeaguePlayerInput = {
  nombre: string;
  apellido: string;
  categoria?: string;
  telefono: string;
  email?: string;
};

export async function fetchPublicLeagueInfo(leagueId: string): Promise<PublicLeagueInfo> {
  const params = new URLSearchParams({ leagueId });
  const response = await fetch(`${GET_PUBLIC_LEAGUE_INFO_URL}?${params.toString()}`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data?.error || "No pudimos cargar la liga.");
  }

  return data as PublicLeagueInfo;
}

export async function submitPublicLeagueRegistration(payload: {
  leagueId: string;
  player1: PublicLeaguePlayerInput;
  player2?: PublicLeaguePlayerInput | null;
  notes: string;
}): Promise<{ id?: string; status: string }> {
  const response = await fetch(SUBMIT_PUBLIC_LEAGUE_REGISTRATION_URL, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data?.error || "No pudimos enviar la inscripcion.");
  }

  return data;
}
