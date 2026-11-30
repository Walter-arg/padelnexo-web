// Regresion para "el armado automatico nunca debe dejar un partido sin
// horario": antes, cuando no encontraba un horario ideal (cancha y parejas
// libres, dentro de la disponibilidad cargada), simplemente no agendaba ese
// partido (quedaba con recuadro rojo, sin horario). Ahora SIEMPRE asigna
// algo, con 3 niveles de prioridad (ver pickScheduleSlotForMatch en
// tournamentZones.ts): ideal -> libre ignorando disponibilidad -> el de
// menos choques si no hay ningun horario libre.

import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAutoMatchSchedules,
  buildAutoMatchSchedulesAcrossZones,
  parseTimeToMinutes,
  type ZonePlanningZone,
  type ZoneVenueSchedule,
} from "../tournamentZones.ts";

function makeZone(id: string, label: string, registrationIds: string[]): ZonePlanningZone {
  return { id, label, registrationIds, matchSchedules: {} };
}

function makeVenueSchedule(dayKey: string, from: string, to: string, courts = 1): ZoneVenueSchedule {
  return {
    id: `s-${dayKey}-${from}`, venueId: "v1", venueName: "Club Central", dayKey, from, to,
    courts, selectedCourtIndices: Array.from({ length: courts }, (_, i) => i + 1),
    useForZones: true, useForBracket: false,
  };
}

test("buildAutoMatchSchedules: con disponibilidad amplia, todos los partidos quedan agendados sin advertencias", () => {
  const registrationsById = new Map<string, any>([
    ["p1", { availability: {} }], ["p2", { availability: {} }], ["p3", { availability: {} }], ["p4", { availability: {} }],
  ]);
  const zones = [makeZone("zone-a", "Zona A", ["p1", "p2", "p3", "p4"])];
  const venueSchedules = [makeVenueSchedule("2026-03-06", "09:00", "23:00", 2)];

  const { zones: scheduled, unassignedCount, needsReviewCount } = buildAutoMatchSchedules(zones, registrationsById, venueSchedules, 75);

  assert.equal(unassignedCount, 0);
  assert.equal(needsReviewCount, 0);
  const matchSchedules = scheduled[0].matchSchedules;
  for (const matchKey of ["1 vs 2", "3 vs 4"]) {
    assert.ok(matchSchedules[matchKey]?.dayKey, `${matchKey} deberia tener dayKey`);
    assert.ok(matchSchedules[matchKey]?.startTime, `${matchKey} deberia tener startTime`);
    assert.ok(matchSchedules[matchKey]?.venueId, `${matchKey} deberia tener venueId`);
  }
});

test("buildAutoMatchSchedules: si las dos parejas cargaron disponibilidad que nunca coincide, el partido se agenda igual (nivel 2) y queda contado como needsReview", () => {
  const registrationsById = new Map<string, any>([
    // p1 solo de mañana, p2 solo de noche: nunca coinciden en el mismo horario.
    ["p1", { availability: { "2026-03-06": { quickSlots: ["morning"], customSlots: [] } } }],
    ["p2", { availability: { "2026-03-06": { quickSlots: ["night"], customSlots: [] } } }],
  ]);
  const zones = [makeZone("zone-a", "Zona A", ["p1", "p2"])];
  const venueSchedules = [makeVenueSchedule("2026-03-06", "09:00", "23:00", 1)];

  const { zones: scheduled, unassignedCount, needsReviewCount } = buildAutoMatchSchedules(zones, registrationsById, venueSchedules, 75);

  assert.equal(unassignedCount, 0);
  assert.equal(needsReviewCount, 1);
  const match = scheduled[0].matchSchedules["1 vs 2"];
  assert.ok(match?.dayKey && match?.startTime && match?.venueId, "el partido tiene que quedar agendado igual, sin horario vacio");
});

test("buildAutoMatchSchedules: si no queda NINGUN horario con cancha libre, el ultimo partido se agenda igual (nivel 3, menos conflicto)", () => {
  const registrationsById = new Map<string, any>([
    ["p1", { availability: {} }], ["p2", { availability: {} }],
    ["p3", { availability: {} }], ["p4", { availability: {} }],
  ]);
  // Una sola cancha, un solo horario posible (75 min exactos): el primer
  // partido de la zona ocupa el unico slot que existe; el segundo no tiene
  // ningun horario libre para elegir.
  const zones = [makeZone("zone-a", "Zona A", ["p1", "p2", "p3", "p4"])];
  const venueSchedules = [makeVenueSchedule("2026-03-06", "09:00", "10:15", 1)];

  const { zones: scheduled, unassignedCount, needsReviewCount } = buildAutoMatchSchedules(zones, registrationsById, venueSchedules, 75);

  assert.equal(unassignedCount, 0, "unassignedCount siempre tiene que ser 0: ya no se deja ningun partido sin horario");
  assert.ok(needsReviewCount >= 1, "al menos un partido tuvo que caer en el nivel de menos conflicto");
  const matchSchedules = scheduled[0].matchSchedules;
  for (const matchKey of ["1 vs 2", "3 vs 4"]) {
    assert.ok(matchSchedules[matchKey]?.dayKey && matchSchedules[matchKey]?.startTime, `${matchKey} tiene que tener un horario asignado, aunque choque con otro partido`);
  }
});

// ── "G vs G" / "P vs P" (zona de 4): antes se salteaban directo (no
// matcheaban el regex "\d+ vs \d+" de pareja numerica), as que nunca
// recibian horario/cancha aunque todavia no se supiera que pareja especifica
// jugaba ahi. Ahora se agendan apenas "1 vs 2" y "3 vs 4" ya tienen horario:
// arrancan justo cuando termina el mas tardio de esos dos (hace falta el
// resultado de ambos), y P vs P arranca justo cuando termina G vs G, cada
// uno a exactamente matchDurationMinutes del anterior (zona corrida, sin
// huecos entre partidos).

test("buildAutoMatchSchedules: zona de 4 con disponibilidad amplia agenda G vs G y P vs P en secuencia, pegados a los partidos numericos", () => {
  const registrationsById = new Map<string, any>([
    ["p1", { availability: {} }], ["p2", { availability: {} }], ["p3", { availability: {} }], ["p4", { availability: {} }],
  ]);
  const zones = [makeZone("zone-a", "Zona A", ["p1", "p2", "p3", "p4"])];
  const venueSchedules = [makeVenueSchedule("2026-03-06", "09:00", "23:00", 2)];
  const durationMinutes = 75;

  const { zones: scheduled, needsReviewCount } = buildAutoMatchSchedules(zones, registrationsById, venueSchedules, durationMinutes);

  const matchSchedules = scheduled[0].matchSchedules;
  for (const matchKey of ["1 vs 2", "3 vs 4", "G vs G", "P vs P"]) {
    assert.ok(matchSchedules[matchKey]?.dayKey && matchSchedules[matchKey]?.startTime && matchSchedules[matchKey]?.venueId, `${matchKey} deberia tener horario y sede asignados`);
  }

  const endMinutesOf = (matchKey: string) => parseTimeToMinutes(matchSchedules[matchKey].startTime) + durationMinutes;
  const anchorEnd = Math.max(endMinutesOf("1 vs 2"), endMinutesOf("3 vs 4"));
  const gvgStart = parseTimeToMinutes(matchSchedules["G vs G"].startTime);
  const pvpStart = parseTimeToMinutes(matchSchedules["P vs P"].startTime);

  assert.equal(gvgStart, anchorEnd, "G vs G tiene que arrancar justo cuando termina el mas tardio de 1 vs 2 / 3 vs 4");
  assert.equal(pvpStart, gvgStart + durationMinutes, "P vs P tiene que arrancar justo cuando termina G vs G");
  assert.equal(needsReviewCount, 0, "con disponibilidad amplia y cancha libre, los 4 partidos entran sin advertencias");
});

test("buildAutoMatchSchedulesAcrossZones: tambien agenda G vs G y P vs P en una zona de 4 compartida entre categorias", () => {
  const registrationsById = new Map<string, any>([
    ["p1", { availability: {} }], ["p2", { availability: {} }], ["p3", { availability: {} }], ["p4", { availability: {} }],
  ]);
  const zones = [{ ...makeZone("zone-a", "Zona A", ["p1", "p2", "p3", "p4"]), __tournamentId: "cat-a" }];
  const venueSchedules = [makeVenueSchedule("2026-03-06", "09:00", "23:00", 2)];

  const { zones: scheduled } = buildAutoMatchSchedulesAcrossZones(zones, registrationsById, venueSchedules, 75);

  const matchSchedules = scheduled[0].matchSchedules;
  for (const matchKey of ["G vs G", "P vs P"]) {
    assert.ok(matchSchedules[matchKey]?.dayKey && matchSchedules[matchKey]?.startTime && matchSchedules[matchKey]?.venueId, `${matchKey} deberia tener horario y sede asignados`);
  }
});

test("buildAutoMatchSchedules: zona de 2 (sin G vs G ni P vs P) no agrega esas claves", () => {
  const registrationsById = new Map<string, any>([["p1", { availability: {} }], ["p2", { availability: {} }]]);
  const zones = [makeZone("zone-a", "Zona A", ["p1", "p2"])];
  const venueSchedules = [makeVenueSchedule("2026-03-06", "09:00", "23:00", 1)];

  const { zones: scheduled } = buildAutoMatchSchedules(zones, registrationsById, venueSchedules, 75);

  assert.equal(scheduled[0].matchSchedules["G vs G"], undefined);
  assert.equal(scheduled[0].matchSchedules["P vs P"], undefined);
});

test("buildAutoMatchSchedulesAcrossZones: tambien agenda siempre, incluso sin disponibilidad compatible entre categorias", () => {
  const registrationsById = new Map<string, any>([
    ["p1", { availability: { "2026-03-06": { quickSlots: ["morning"], customSlots: [] } } }],
    ["p2", { availability: { "2026-03-06": { quickSlots: ["night"], customSlots: [] } } }],
  ]);
  const zones = [{ ...makeZone("zone-a", "Zona A", ["p1", "p2"]), __tournamentId: "cat-a" }];
  const venueSchedules = [makeVenueSchedule("2026-03-06", "09:00", "23:00", 1)];

  const { zones: scheduled, unassignedCount, needsReviewCount } = buildAutoMatchSchedulesAcrossZones(zones, registrationsById, venueSchedules, 75);

  assert.equal(unassignedCount, 0);
  assert.equal(needsReviewCount, 1);
  const match = scheduled[0].matchSchedules["1 vs 2"];
  assert.ok(match?.dayKey && match?.startTime && match?.venueId);
});
