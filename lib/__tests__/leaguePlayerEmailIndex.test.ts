// GEMELO: d:\PROYECTO-APP\padel-amateur-app\src\utils\__tests__\leaguePlayerEmailIndex.test.js

import test from "node:test";
import assert from "node:assert/strict";
import { computePendingLinkEmailsLower } from "../leaguePlayerEmailIndex.ts";

test("computePendingLinkEmailsLower: solo guest con email, normalizado y sin duplicados", () => {
  const result = computePendingLinkEmailsLower([
    { email: "Ana@Gmail.com", linkedUserId: "" },
    { email: "ANA@gmail.com ", linkedUserId: "" },
    { email: "luz@test.com", linkedUserId: "uid-1" },
    { email: "", linkedUserId: "" },
  ]);
  assert.deepEqual(result, ["ana@gmail.com"]);
});

test("computePendingLinkEmailsLower: sin jugadores da []", () => {
  assert.deepEqual(computePendingLinkEmailsLower([]), []);
});
