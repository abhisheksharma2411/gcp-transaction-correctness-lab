-- Spanner (GoogleSQL) schema sketch for the design in Article 30.
-- NOT RUN. No Spanner instance was created. Shown to make the design concrete.

-- One row per published calendar version. Append-only: a correction is a new version.
CREATE TABLE CalendarVersions (
  Rail          STRING(64)  NOT NULL,
  Version       STRING(32)  NOT NULL,
  PublishedAt   TIMESTAMP   NOT NULL,   -- when the version became known (a business fact, set by the publisher).
                                        -- The publisher must refuse PublishedAt earlier than now: a backdated version
                                        -- would change which version was in force for decisions already made.
  ZoneId        STRING(64)  NOT NULL,   -- e.g. America/New_York
  CutoffLocal   STRING(5)   NOT NULL,   -- e.g. 16:45
  WeekendMask   STRING(7)   NOT NULL,   -- ISO weekdays closed, e.g. 0000011
  SourceUri     STRING(MAX),            -- where the holiday list came from
  RecordedAt    TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (Rail, Version);

CREATE TABLE CalendarClosedDays (
  Rail     STRING(64) NOT NULL,
  Version  STRING(32) NOT NULL,
  Day      DATE       NOT NULL,
  Reason   STRING(128),
) PRIMARY KEY (Rail, Version, Day),
  INTERLEAVE IN PARENT CalendarVersions ON DELETE NO ACTION;   -- append-only: a version is never deleted, so never cascade

-- Every money record keeps the instant (UTC), the business date it was assigned,
-- and the calendar version that assigned it.
CREATE TABLE Payments (
  PaymentId        STRING(36) NOT NULL,
  ReceivedAt       TIMESTAMP  NOT NULL,   -- the instant, from the request; not a commit timestamp
  Rail             STRING(64) NOT NULL,
  BusinessDate     DATE       NOT NULL,
  CalendarVersion  STRING(32) NOT NULL,
  RecordedAt       TIMESTAMP  NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (PaymentId);

-- One row per (job, period). Inserting an existing key fails, which is the
-- "exactly one run per period" guarantee. The commit timestamp is not in the key.
CREATE TABLE JobPeriods (
  Job             STRING(64) NOT NULL,
  Period          DATE       NOT NULL,
  ScheduleTime    TIMESTAMP  NOT NULL,   -- from X-CloudScheduler-ScheduleTime, for the record
  CalendarVersion STRING(32) NOT NULL,
  RecordedAt      TIMESTAMP  NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (Job, Period);
