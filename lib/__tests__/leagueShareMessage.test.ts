// GEMELO: d:\PROYECTO-APP\padel-amateur-app\src\utils\__tests__\leagueShareMessage.test.js

import test from "node:test";
import assert from "node:assert/strict";
import { buildLeagueShareMessage, buildLeagueScheduleLabel } from "../leagueShareMessage.ts";

test("buildLeagueScheduleLabel: dia fijo con horarios", () => {
  const label = buildLeagueScheduleLabel({ mode: "fixed_day", dayKey: "tuesday", timeSlots: ["19:00", "20:30"] });
  assert.equal(label, "Martes 19:00 / 20:30");
});

test("buildLeagueScheduleLabel: coordinacion semanal sin horarios", () => {
  assert.equal(buildLeagueScheduleLabel({ mode: "weekly_coordination", timeSlots: [] }), "A coordinar semana a semana");
});

test("buildLeagueShareMessage: pareja, incluye sede y link", () => {
  const league = {
    nombre: "Liga Martes",
    teamType: "pair",
    categoria: "6ta",
    complejoNombre: "Club Norte",
    scheduleConfig: { mode: "fixed_day", dayKey: "tuesday", timeSlots: ["19:00"] },
  };
  const message = buildLeagueShareMessage(league, "https://www.padelnexo.com.ar/inscripcion-liga/abc");
  assert.match(message, /Liga Martes/);
  assert.match(message, /En pareja/);
  assert.match(message, /6ta/);
  assert.match(message, /Martes 19:00/);
  assert.match(message, /Club Norte/);
  assert.match(message, /inscripcion-liga\/abc/);
});

test("buildLeagueShareMessage: individual sin sede cargada", () => {
  const league = {
    nombre: "Liga Individual",
    teamType: "individual",
    categoria: "Libre",
    complejoNombre: "",
    scheduleConfig: { mode: "weekly_coordination", timeSlots: [] },
  };
  const message = buildLeagueShareMessage(league, "https://www.padelnexo.com.ar/inscripcion-liga/xyz");
  assert.match(message, /Individual/);
  assert.doesNotMatch(message, /undefined/);
});
