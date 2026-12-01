// A published holiday table, transcribed by hand, used as real data to test the
// rules in holidays.ts against.
//
// Source: Federal Reserve Financial Services, "Holiday Schedules",
// https://www.frbservices.org/about/holiday-schedules (read 2026-11-30).
// The table lists 2026-2030. Its footnotes:
//   "*For holidays falling on Saturday, Federal Reserve Banks and Branches will be open the preceding Friday."
//   "**For holidays falling on Sunday, Federal Reserve Banks and Branches will be closed the following Monday."
//
// Each cell is the holiday's date as printed, with its footnote mark. The marks
// are part of the test: the module's weekday function must agree with them.

export type Mark = "" | "*" | "**";

export interface PublishedCell {
  readonly holiday: string;
  readonly year: number;
  readonly date: string; // YYYY-MM-DD as printed
  readonly mark: Mark;
}

const ROWS: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
  ["New Year's Day", ["01-01", "01-01", "01-01*", "01-01", "01-01"]],
  ["Martin Luther King Jr. Day", ["01-19", "01-18", "01-17", "01-15", "01-21"]],
  ["Washington's Birthday", ["02-16", "02-15", "02-21", "02-19", "02-18"]],
  ["Memorial Day", ["05-25", "05-31", "05-29", "05-28", "05-27"]],
  ["Juneteenth National Independence Day", ["06-19", "06-19*", "06-19", "06-19", "06-19"]],
  ["Independence Day", ["07-04*", "07-04**", "07-04", "07-04", "07-04"]],
  ["Labor Day", ["09-07", "09-06", "09-04", "09-03", "09-02"]],
  ["Columbus Day", ["10-12", "10-11", "10-09", "10-08", "10-14"]],
  ["Veterans Day", ["11-11", "11-11", "11-11*", "11-11**", "11-11"]],
  ["Thanksgiving Day", ["11-26", "11-25", "11-23", "11-22", "11-28"]],
  ["Christmas Day", ["12-25", "12-25*", "12-25", "12-25", "12-25"]],
];

export const PUBLISHED_YEARS = [2026, 2027, 2028, 2029, 2030] as const;

export const PUBLISHED_TABLE: readonly PublishedCell[] = ROWS.flatMap(([holiday, cells]) =>
  cells.map((cell, i) => {
    const mark = (cell.endsWith("**") ? "**" : cell.endsWith("*") ? "*" : "") as Mark;
    const md = cell.replace(/\*+$/, "");
    return { holiday, year: PUBLISHED_YEARS[i], date: `${PUBLISHED_YEARS[i]}-${md}`, mark };
  }),
);
