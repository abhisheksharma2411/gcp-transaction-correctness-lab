// Time zones. Fixed examples come from BigQuery's documentation of how it reads
// civil times on daylight-saving days. The property checks resolveLocal against
// a brute-force inverse of toLocal, with a fixed seed.

import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, civilFromDays, daysFromCivil, parseDate, sameDate } from "../src/civil.ts";
import { rng } from "../src/prng.ts";
import {
  AUCKLAND,
  fmtInstant,
  instant,
  localToInstant,
  LOS_ANGELES,
  MS_PER_MINUTE,
  NEW_YORK,
  resolveLocal,
  STOCKHOLM,
  toLocal,
  transitions,
  ZONES,
  type LocalDateTime,
  type Zone,
} from "../src/zones.ts";

const at = (s: string, minute: number): LocalDateTime => ({ date: parseDate(s), minute });

test("Z01 BigQuery example: 2:30 and 3:30 on 10 March 2024 in Los Angeles are the same instant", () => {
  assert.equal(fmtInstant(localToInstant(LOS_ANGELES, at("2024-03-10", 150))), "2024-03-10T10:30:00Z");
  assert.equal(fmtInstant(localToInstant(LOS_ANGELES, at("2024-03-10", 210))), "2024-03-10T10:30:00Z");
  assert.equal(resolveLocal(LOS_ANGELES, at("2024-03-10", 150)).kind, "gap");
});

test("Z02 BigQuery example: 1:30 on 3 November 2024 in Los Angeles is the earlier instance", () => {
  assert.equal(fmtInstant(localToInstant(LOS_ANGELES, at("2024-11-03", 90))), "2024-11-03T08:30:00Z");
  assert.equal(fmtInstant(localToInstant(LOS_ANGELES, at("2024-11-03", 150))), "2024-11-03T10:30:00Z");
  const r = resolveLocal(LOS_ANGELES, at("2024-11-03", 90));
  assert.equal(r.kind, "overlap");
  if (r.kind === "overlap") assert.equal(r.later - r.earlier, 60 * MS_PER_MINUTE);
});

test("Z03 New Zealand reached 29 February 2024 at 11:00 UTC on the 28th", () => {
  assert.equal(fmtInstant(localToInstant(AUCKLAND, at("2024-02-29", 0))), "2024-02-28T11:00:00Z");
  assert.equal(toLocal(AUCKLAND, instant("2024-02-28T11:00Z")).offsetMin, 780);
});

test("Z04 Sweden reached 29 February 2024 at 23:00 UTC on the 28th", () => {
  assert.equal(fmtInstant(localToInstant(STOCKHOLM, at("2024-02-29", 0))), "2024-02-28T23:00:00Z");
});

test("Z05 Auckland: daylight time in January, standard time in July", () => {
  assert.equal(toLocal(AUCKLAND, instant("2027-01-15T00:00Z")).offsetMin, 780);
  assert.equal(toLocal(AUCKLAND, instant("2027-07-15T00:00Z")).offsetMin, 720);
});

test("Z06 New York 2027 transitions: 14 March 07:00 UTC and 7 November 06:00 UTC", () => {
  assert.deepEqual(transitions(NEW_YORK, 2027).map(fmtInstant), ["2027-03-14T07:00:00Z", "2027-11-07T06:00:00Z"]);
  assert.deepEqual(transitions(STOCKHOLM, 2027).map(fmtInstant), ["2027-03-28T01:00:00Z", "2027-10-31T01:00:00Z"]);
});

function bruteForce(zone: Zone, l: LocalDateTime): number[] {
  const localMs = daysFromCivil(l.date) * 86_400_000 + l.minute * MS_PER_MINUTE;
  const out: number[] = [];
  for (let off = -15 * 60; off <= 15 * 60; off++) {
    const t = localMs - off * MS_PER_MINUTE;
    const back = toLocal(zone, t);
    if (sameDate(back.date, l.date) && back.minute === l.minute) out.push(t);
  }
  return out.sort((a, b) => a - b);
}

test("Z07 property (seed 7, 600 cases): resolveLocal finds exactly the instants a brute-force scan finds", () => {
  const r = rng(7);
  for (let i = 0; i < 600; i++) {
    const zone = r.pick(ZONES);
    const year = r.int(2020, 2032);
    const tr = transitions(zone, year);
    let date;
    if (tr.length && r.chance(0.7)) date = addDays(civilFromDays(Math.floor(r.pick(tr) / 86_400_000)), r.int(-1, 1));
    else date = civilFromDays(daysFromCivil({ y: year, m: 1, d: 1 }) + r.int(0, 364));
    const l = { date, minute: r.int(0, 1439) };
    const want = bruteForce(zone, l);
    const got = resolveLocal(zone, l);
    if (got.kind === "unique") assert.deepEqual(want, [got.instant], `${zone.id} ${JSON.stringify(l)}`);
    else if (got.kind === "overlap") assert.deepEqual(want, [got.earlier, got.later], `${zone.id} ${JSON.stringify(l)}`);
    else assert.deepEqual(want, [], `${zone.id} ${JSON.stringify(l)}`);
  }
});

test("Z08 every zone has exactly one 60-minute gap and one 60-minute overlap a year, 2020-2032", () => {
  for (const zone of ZONES) {
    if (!zone.dst) continue;
    for (let y = 2020; y <= 2032; y++) {
      let gaps = 0;
      let overlaps = 0;
      for (const t of transitions(zone, y)) {
        const d = toLocal(zone, t).date;
        for (let m = 0; m < 1440; m++) {
          const k = resolveLocal(zone, { date: d, minute: m }).kind;
          if (k === "gap") gaps++;
          if (k === "overlap") overlaps++;
        }
      }
      assert.equal(gaps, 60, `${zone.id} ${y} gaps`);
      assert.equal(overlaps, 60, `${zone.id} ${y} overlaps`);
    }
  }
});
