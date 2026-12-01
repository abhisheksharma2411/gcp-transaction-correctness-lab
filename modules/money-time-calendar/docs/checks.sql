-- BigQuery checks for the design in Article 30. NOT RUN. Sketches only.
-- Tables are assumed to be exported from the Spanner schema in SCHEMA.sql.

-- 1. Every expected period has exactly one run (gaps and doubles).
--    The expected periods come from the calendar, never from CURRENT_DATE(),
--    which is the UTC date unless a time zone is given.
WITH expected AS (
  SELECT day AS period
  FROM UNNEST(GENERATE_DATE_ARRAY(@from_period, @to_period)) AS day
),
runs AS (
  SELECT Period, COUNT(*) AS n FROM ops.JobPeriods WHERE Job = @job GROUP BY Period
)
SELECT e.period, IFNULL(r.n, 0) AS runs
FROM expected e LEFT JOIN runs r ON r.Period = e.period
WHERE IFNULL(r.n, 0) != 1;

-- 2. Decisions made with a calendar version that was not in force at the time.
SELECT * FROM (
  SELECT p.PaymentId, p.CalendarVersion AS used,
    ARRAY_AGG(v.Version ORDER BY v.PublishedAt DESC LIMIT 1)[OFFSET(0)] AS in_force
  FROM ops.Payments p
  JOIN ops.CalendarVersions v ON v.Rail = p.Rail AND v.PublishedAt <= p.ReceivedAt
  WHERE p.ReceivedAt >= @since
  GROUP BY p.PaymentId, p.CalendarVersion
)
WHERE used != in_force;

-- 3. Business dates recomputed in the warehouse with the same zone rule.
--    DATE(timestamp, zone) gives the local date; the cut-off comparison and the
--    holiday walk still come from the calendar tables.
SELECT PaymentId, BusinessDate, DATE(ReceivedAt, 'America/New_York') AS local_date
FROM ops.Payments
WHERE DATE(ReceivedAt, 'America/New_York') > BusinessDate;   -- a business date before the local date is a defect
