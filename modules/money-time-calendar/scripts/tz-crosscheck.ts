// Compare the module's hand-written zone rules with the host's time zone
// database (through Intl). Outside `make verify` on purpose: the host database
// changes with the operating system and Node version, and a difference is
// information about the host, not a defect in the build.
//
//   node scripts/tz-crosscheck.ts

import { ZONES, offsetAt, transitions, fmtInstant, type Instant } from "../src/zones.ts";

function hostOffsetMinutes(zoneId: string, t: Instant): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zoneId, timeZoneName: "longOffset" }).formatToParts(new Date(t));
  const name = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  if (!m) return 0;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

// The module encodes each zone's current rule and applies it to every year. The
// host database also knows each zone's history, so early years are probed and
// reported separately: on the host this was written on, they differ before 2008.
function probe(fromYear: number, toYear: number): { probes: number; diffs: string[] } {
let probes = 0;
const diffs: string[] = [];
for (const zone of ZONES) {
  for (let y = fromYear; y <= toYear; y++) {
    const points: Instant[] = [];
    for (const tr of transitions(zone, y)) points.push(tr - 60_000, tr, tr + 3_600_000);
    for (let m = 0; m < 12; m++) points.push(Date.UTC(y, m, 15, 12));
    for (const t of points) {
      probes++;
      const mine = offsetAt(zone, t);
      const host = hostOffsetMinutes(zone.id, t);
      if (mine !== host) diffs.push(`${zone.id} ${fmtInstant(t)}: module ${mine}, host ${host}`);
    }
  }
}
return { probes, diffs };
}

console.log(`node ${process.version}, host tz database ${process.versions.tz ?? "unknown"}`);
const modern = probe(2008, 2040);
console.log(`tz-crosscheck 2008-2040: ${modern.probes} probes, ${modern.probes - modern.diffs.length} agree, ${modern.diffs.length} differ`);
for (const d of modern.diffs.slice(0, 40)) console.log("  " + d);
const old = probe(2000, 2007);
const zonesOld = [...new Set(old.diffs.map((d) => d.split(" ")[0]))].sort();
console.log(`tz-crosscheck 2000-2007 (expected to differ): ${old.probes} probes, ${old.diffs.length} differ, in ${zonesOld.join(", ") || "no zone"}`);
