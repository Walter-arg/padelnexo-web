// Extraido de app/dashboard/ligas/[id]/page.tsx (buildStandings) para poder
// reutilizarlo tambien en la pagina publica de seguimiento
// (app/liga/[leagueId], punto 11). Puro: solo lee liga.scoringSettings,
// liga.teamType y liga.fixture.rounds - nunca telefono ni email, asi que es
// seguro pasarle el payload sanitizado que devuelve getPublicLeagueInfo.
// Sin JSX a proposito (a diferencia de components/LeagueStandingsTable.tsx)
// para poder testearlo con el test runner nativo de Node.

export type StandingsRow = {
  id: string;
  nombre: string;
  pj: number;
  pg: number;
  pp: number;
  sf: number;
  sc2: number;
  gf: number;
  gc: number;
  pts: number;
  pen: number;
  reps: number;
};

export function buildStandings(liga: any): StandingsRow[] {
  const sc = liga.scoringSettings ?? {};
  const pointsWin    = sc.pointsWin  ?? 3;
  const pointsLoss   = sc.pointsLoss ?? 1;
  const threeSetWinPenalty = sc.threeSetWinPenalty ?? 0;
  const penaltyPts   = sc.replacementPenalty ?? 1;
  const penaltyQuota = sc.replacementQuota   ?? 0;
  const isInd = liga.teamType === "individual";

  const table: Record<string, any> = {};
  const init = (id: string, nombre: string) => {
    if (!table[id]) table[id] = { id, nombre, pj:0, pg:0, pp:0, sf:0, sc2:0, gf:0, gc:0, pts:0, pen:0, reps:0 };
  };
  const formatPlayerShortName = (p: any) => {
    const firstName = String(p?.nombre ?? "").trim();
    const lastName = String(p?.apellido ?? "").trim();
    if (lastName && firstName) return `${lastName} ${firstName.charAt(0).toUpperCase()}.`;
    return firstName || "Jugador";
  };

  // Precargar a todos los jugadores/parejas inscriptos en la liga, aunque
  // todavia no jugaron ningun partido con resultado cargado: antes, el
  // jugador o la pareja solo aparecia en la tabla una vez que su primer
  // partido tenia un resultado reportado, asi que con una sola fecha
  // jugada la tabla publica mostraba unicamente a esos 2 (o 2 parejas) en
  // vez de a todos los inscriptos con 0 puntos.
  const rosterPlayers: any[] = Array.isArray(liga.players) ? liga.players : [];
  if (isInd) {
    rosterPlayers.forEach((p) => {
      if (!p?.id) return;
      init(p.id, formatPlayerShortName(p));
    });
  } else {
    const pairs: Record<number, any[]> = {};
    rosterPlayers.forEach((p) => {
      const pairNumber = Number(p?.pairNumber || 0);
      if (pairNumber > 0) {
        (pairs[pairNumber] ??= []).push(p);
      }
    });
    Object.entries(pairs).forEach(([pairNumber, teamPlayers]) => {
      if (teamPlayers.length < 2) return;
      const id = `pair-team-${pairNumber}`;
      const label = teamPlayers.slice(0, 2).map(formatPlayerShortName).filter(Boolean).join(" / ");
      init(id, label || id);
    });
  }
  const addResult = (id: string, won: boolean, sf: number, sc2: number, gf: number, gc: number, isWO: boolean) => {
    table[id].pj++;
    if (isWO) {
      if (won) { table[id].pg++; table[id].pts += sc.pointsWalkoverWin ?? pointsWin; }
      else { table[id].pp++; }
    } else {
      if (won) {
        table[id].pg++;
        // sc2 acá es la cantidad de sets que se llevó el rival (el perdedor): si
        // ganó justo 1, el partido se cerro en el set/tiebreak decisivo.
        const winPoints = sc2 === 1 && threeSetWinPenalty > 0
          ? Math.max(0, pointsWin - threeSetWinPenalty)
          : pointsWin;
        table[id].pts += winPoints;
      } else {
        table[id].pp++;
        table[id].pts += sf * pointsLoss;
      }
      table[id].sf += sf; table[id].sc2 += sc2; table[id].gf += gf; table[id].gc += gc;
    }
  };

  (liga.fixture?.rounds ?? []).forEach((round: any) => {
    (round.matches ?? []).forEach((m: any) => {
      // Remplazos
      Object.keys(m.replacements ?? {}).forEach(k => {
        const teamKey = k.startsWith("teamA") ? "teamA" : "teamB";
        if (isInd) {
          const playerId = k.split(":")[1];
          if (playerId) {
            if (!table[playerId]) {
              const player = (m[teamKey]?.players ?? []).find((p:any) => p.id === playerId);
              init(playerId, player ? `${player.nombre ?? ""} ${player.apellido ?? ""}`.trim() : playerId);
            }
            table[playerId].reps++;
          }
        } else {
          const tid = m[teamKey]?.id;
          if (tid) {
            if (!table[tid]) init(tid, m[teamKey]?.label ?? tid);
            table[tid].reps++;
          }
        }
      });

      const res = m.result;
      if (!res?.winner || res.winner === "") return;

      // Sets / games
      let asets=0, bsets=0, ag=0, bg=0;
      (res.sets ?? []).forEach((s: any) => {
        const o = parseInt(s.own??"0"), r2 = parseInt(s.rival??"0");
        if (res.winner==="teamA") { ag+=o; bg+=r2; if(o>r2)asets++; else bsets++; }
        else { bg+=o; ag+=r2; if(o>r2)bsets++; else asets++; }
      });
      if (!res.sets?.length && res.score) {
        res.score.split(" ").forEach((set: string) => {
          const [p1,p2] = set.split("-").map(Number);
          if(!isNaN(p1)&&!isNaN(p2)){ ag+=p1; bg+=p2; if(p1>p2)asets++; else bsets++; }
        });
      }
      const isWO = res.reason==="walkover" || res.winner==="walkover";
      const aWon = res.winner === "teamA";

      if (isInd) {
        // Liga individual: acumular por jugador (ID de Firebase, estable entre fechas)
        const allSlots = [
          ...(m.teamA?.players ?? []).map((p:any) => ({ p, won: aWon  })),
          ...(m.teamB?.players ?? []).map((p:any) => ({ p, won: !aWon })),
        ];
        allSlots.forEach(({ p, won }) => {
          if (!p?.id) return;
          init(p.id, `${p.nombre ?? ""} ${p.apellido ?? ""}`.trim() || "Jugador");
          addResult(p.id, won, won ? asets : bsets, won ? bsets : asets, won ? ag : bg, won ? bg : ag, isWO);
        });
      } else {
        // Liga por parejas: acumular por equipo (pair-team-N, estable)
        const aId = m.teamA?.id ?? "A";
        const bId = m.teamB?.id ?? "B";
        init(aId, m.teamA?.label ?? "A");
        init(bId, m.teamB?.label ?? "B");
        addResult(aId,  aWon, asets, bsets, ag, bg, isWO);
        addResult(bId, !aWon, bsets, asets, bg, ag, isWO);
      }
    });
  });

  Object.values(table).forEach((row: any) => {
    if (row.reps > penaltyQuota) {
      row.pen = (row.reps - penaltyQuota) * penaltyPts;
      row.pts = Math.max(0, row.pts - row.pen);
    }
  });

  return Object.values(table).sort((a: any, b: any) =>
    b.pts - a.pts ||
    (b.sf - b.sc2) - (a.sf - a.sc2) ||
    b.sf - a.sf ||
    (b.gf - b.gc) - (a.gf - a.gc) ||
    (a.nombre ?? "").localeCompare(b.nombre ?? "")
  ) as StandingsRow[];
}
