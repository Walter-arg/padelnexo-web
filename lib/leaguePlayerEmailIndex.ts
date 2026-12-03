// GEMELO: d:\PROYECTO-APP\padel-amateur-app\src\utils\leaguePlayerEmailIndex.js
// (y de functions/emailLinking.js, computePendingLinkEmailsLower). Los 3
// tienen que quedar iguales: si cambia uno, revisar los otros dos.
//
// pendingLinkEmailsLower es el indice (top-level, en el doc de la liga) de
// los emails de jugadores "guest" (sin linkedUserId) todavia sin vincular a
// una cuenta, para poder encontrar con un query indexado ("array-contains")
// que ligas tienen un jugador pendiente de vincular por un email dado, sin
// recorrer todas las ligas (punto 10). Se recalcula ENTERO cada vez que se
// escribe league.players, para que nunca pueda desincronizarse del array
// real.

type PlayerLike = { email?: string; linkedUserId?: string };

export function computePendingLinkEmailsLower(players: PlayerLike[] = []): string[] {
  const emails = new Set<string>();

  (Array.isArray(players) ? players : []).forEach((player) => {
    const email = String(player?.email || "").trim().toLowerCase();

    if (email && !player?.linkedUserId) {
      emails.add(email);
    }
  });

  return [...emails];
}
