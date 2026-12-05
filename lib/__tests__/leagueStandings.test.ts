import test from "node:test";
import assert from "node:assert/strict";
import { buildStandings } from "../leagueStandings.ts";

function buildPairMatch(teamAId: string, teamBId: string, winner: "teamA" | "teamB", sets: { own: string; rival: string }[]) {
  return {
    teamA: { id: teamAId, label: teamAId },
    teamB: { id: teamBId, label: teamBId },
    result: { winner, sets },
  };
}

test("buildStandings: liga por parejas, ganador suma puntos y diferencia de sets", () => {
  const liga = {
    teamType: "pair",
    scoringSettings: { pointsWin: 3, pointsLoss: 1 },
    fixture: {
      rounds: [
        { matches: [buildPairMatch("team-A", "team-B", "teamA", [{ own: "6", rival: "2" }, { own: "6", rival: "3" }])] },
      ],
    },
  };

  const rows = buildStandings(liga);
  const teamA = rows.find((r) => r.id === "team-A");
  const teamB = rows.find((r) => r.id === "team-B");

  assert.equal(teamA?.pts, 3);
  assert.equal(teamA?.pg, 1);
  assert.equal(teamB?.pts, 0); // perdio 0 sets, pointsLoss se multiplica por los sets que SI gano (0)
  assert.equal(rows[0].id, "team-A");
});

test("buildStandings: walkover usa pointsWalkoverWin si esta configurado", () => {
  const liga = {
    teamType: "pair",
    scoringSettings: { pointsWin: 3, pointsLoss: 1, pointsWalkoverWin: 2 },
    fixture: {
      rounds: [
        {
          matches: [
            {
              teamA: { id: "team-A", label: "A" },
              teamB: { id: "team-B", label: "B" },
              result: { winner: "teamA", reason: "walkover", sets: [] },
            },
          ],
        },
      ],
    },
  };

  const rows = buildStandings(liga);
  const teamA = rows.find((r) => r.id === "team-A");
  const teamB = rows.find((r) => r.id === "team-B");

  assert.equal(teamA?.pts, 2);
  assert.equal(teamA?.pg, 1);
  assert.equal(teamB?.pp, 1);
  assert.equal(teamB?.pts, 0);
});

test("buildStandings: liga individual acumula por jugador, no por equipo", () => {
  const liga = {
    teamType: "individual",
    scoringSettings: { pointsWin: 3, pointsLoss: 1 },
    fixture: {
      rounds: [
        {
          matches: [
            {
              teamA: { players: [{ id: "p1", nombre: "Ana", apellido: "Diaz" }] },
              teamB: { players: [{ id: "p2", nombre: "Luz", apellido: "Perez" }] },
              result: { winner: "teamA", sets: [{ own: "6", rival: "1" }, { own: "6", rival: "2" }] },
            },
          ],
        },
      ],
    },
  };

  const rows = buildStandings(liga);
  assert.equal(rows.find((r) => r.id === "p1")?.pts, 3);
  assert.equal(rows.find((r) => r.id === "p1")?.nombre, "Ana Diaz");
});

test("buildStandings: penaliza reemplazos por encima de la cuota permitida", () => {
  const liga = {
    teamType: "pair",
    scoringSettings: { pointsWin: 3, pointsLoss: 1, replacementPenalty: 1, replacementQuota: 1 },
    fixture: {
      rounds: [
        {
          matches: [
            {
              teamA: { id: "team-A", label: "A" },
              teamB: { id: "team-B", label: "B" },
              result: { winner: "teamA", sets: [{ own: "6", rival: "0" }, { own: "6", rival: "0" }] },
              replacements: {
                "teamA:p1": { requested: true, replacement: { id: "sub1" } },
                "teamA:p2": { requested: true, replacement: { id: "sub2" } },
              },
            },
          ],
        },
      ],
    },
  };

  const rows = buildStandings(liga);
  const teamA = rows.find((r) => r.id === "team-A");

  assert.equal(teamA?.reps, 2);
  assert.equal(teamA?.pen, 1); // (2 - cuota 1) * penalty 1
  assert.equal(teamA?.pts, 2); // 3 (ganador) - 1 (penalizacion)
});

test("buildStandings: liga por parejas, las parejas sin partidos jugados tambien aparecen en la tabla", () => {
  const liga = {
    teamType: "pair",
    scoringSettings: { pointsWin: 3, pointsLoss: 1 },
    players: [
      { id: "p1", nombre: "Ana", apellido: "Diaz", pairNumber: 1 },
      { id: "p2", nombre: "Luz", apellido: "Perez", pairNumber: 1 },
      { id: "p3", nombre: "Mia", apellido: "Ruiz", pairNumber: 2 },
      { id: "p4", nombre: "Lia", apellido: "Sosa", pairNumber: 2 },
      { id: "p5", nombre: "Noa", apellido: "Vera", pairNumber: 3 },
      { id: "p6", nombre: "Zoe", apellido: "Diaz", pairNumber: 3 },
    ],
    fixture: {
      rounds: [
        { matches: [buildPairMatch("pair-team-1", "pair-team-2", "teamA", [{ own: "6", rival: "2" }, { own: "6", rival: "3" }])] },
      ],
    },
  };

  const rows = buildStandings(liga);

  assert.equal(rows.length, 3);
  assert.ok(rows.find((r) => r.id === "pair-team-3"));
  assert.equal(rows.find((r) => r.id === "pair-team-3")?.pts, 0);
  assert.equal(rows.find((r) => r.id === "pair-team-3")?.pj, 0);
});

test("buildStandings: liga individual, los jugadores sin partidos jugados tambien aparecen en la tabla", () => {
  const liga = {
    teamType: "individual",
    scoringSettings: { pointsWin: 3, pointsLoss: 1 },
    players: [
      { id: "p1", nombre: "Ana", apellido: "Diaz" },
      { id: "p2", nombre: "Luz", apellido: "Perez" },
      { id: "p3", nombre: "Mia", apellido: "Ruiz" },
    ],
    fixture: {
      rounds: [
        {
          matches: [
            {
              teamA: { players: [{ id: "p1", nombre: "Ana", apellido: "Diaz" }] },
              teamB: { players: [{ id: "p2", nombre: "Luz", apellido: "Perez" }] },
              result: { winner: "teamA", sets: [{ own: "6", rival: "1" }, { own: "6", rival: "2" }] },
            },
          ],
        },
      ],
    },
  };

  const rows = buildStandings(liga);

  assert.equal(rows.length, 3);
  assert.equal(rows.find((r) => r.id === "p3")?.pts, 0);
  assert.equal(rows.find((r) => r.id === "p3")?.pj, 0);
});

test("buildStandings: partidos sin resultado todavia no suman nada", () => {
  const liga = {
    teamType: "pair",
    scoringSettings: {},
    fixture: {
      rounds: [{ matches: [{ teamA: { id: "team-A" }, teamB: { id: "team-B" }, result: {} }] }],
    },
  };

  assert.deepEqual(buildStandings(liga), []);
});
