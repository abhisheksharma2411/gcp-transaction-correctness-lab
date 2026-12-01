-- DESIGN DOCUMENT. NEVER RUN AGAINST BIGQUERY.
-- A sketch of the cash check in src/reconcile.ts as a BigQuery scheduled query.
-- Table and connection names are placeholders. Unverified syntax.
--
-- Inputs:
--   recon.bank_lines        loaded from each bank's statement file (Cloud Storage)
--   recon.bank_closings     the bank's own closing balance per day
--   recon.app_items         the programme manager's daily export
--   EXTERNAL_QUERY(...)     the Spanner subledger, read at the close-of-business
--                           timestamp, ideally with Data Boost
--
-- Schedule it off the hour (for example 18:07, not 18:00): Google's scheduling
-- page warns that runs exactly on the hour might trigger more than once.
-- Write the output with MERGE keyed on (run_date, bank_id, ref, cause), so a
-- second run of the same day replaces rows instead of adding them.

DECLARE run_day DATE DEFAULT @run_date;

CREATE TEMP TABLE ledger AS
SELECT * FROM EXTERNAL_QUERY(
  'projects/PROJECT/locations/REGION/connections/subledger',
  '''SELECT BankId AS bank_id, BankRef AS ref, Kind AS kind, AmountMinor AS amount_minor,
            BeneficiaryId AS beneficiary_id, BusinessDay AS day
     FROM SubledgerPostings''');

-- Pair bank lines and ledger postings one-to-one by (bank, ref, amount).
CREATE TEMP TABLE paired AS
WITH l AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY bank_id, ref, amount_minor ORDER BY day) AS n
  FROM ledger WHERE day <= run_day
), b AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY bank_id, ref, amount_minor ORDER BY day) AS n
  FROM recon.bank_lines WHERE day <= run_day
)
SELECT l.bank_id AS l_bank, l.ref AS l_ref, l.kind AS l_kind, l.amount_minor AS l_amt, l.day AS l_day,
       l.beneficiary_id, b.bank_id AS b_bank, b.ref AS b_ref, b.kind AS b_kind, b.amount_minor AS b_amt
FROM l FULL OUTER JOIN b USING (bank_id, ref, amount_minor, n);

-- Name a cause for every unpaired row. Business-day age needs a calendar table;
-- DATE_DIFF below is a placeholder that counts calendar days.
SELECT
  COALESCE(l_bank, b_bank) AS bank_id,
  COALESCE(l_ref, b_ref) AS ref,
  CASE
    WHEN l_ref IS NULL AND b_kind = 'FEE' THEN 'FEE_NOT_ALLOCATED'
    WHEN l_ref IS NULL AND b_kind = 'INTEREST' THEN 'INTEREST_NOT_ALLOCATED'
    WHEN l_ref IS NULL AND b_kind = 'DEPOSIT'
         AND b_ref NOT IN (SELECT ref FROM ledger) THEN 'UNALLOCATED_CASH'
    WHEN l_ref IS NULL THEN 'BANK_ONLY_ITEM'
    WHEN b_ref IS NULL AND EXISTS (SELECT 1 FROM paired p2
         WHERE p2.l_ref = paired.l_ref AND p2.b_ref IS NOT NULL) THEN 'DUPLICATE_POSTING'
    WHEN b_ref IS NULL AND DATE_DIFF(run_day, l_day, DAY) < 2 THEN 'TIMING'
    WHEN b_ref IS NULL AND l_kind IN ('MOVE_OUT','MOVE_IN') THEN 'CROSS_BANK_MOVE_UNFUNDED'
    WHEN b_ref IS NULL THEN 'STALE_IN_TRANSIT'
  END AS cause,
  COALESCE(b_amt, 0) - COALESCE(l_amt, 0) AS cash_minus_ledger_minor
FROM paired
WHERE l_ref IS NULL OR b_ref IS NULL;

-- Then, per bank: closing minus ledger total minus SUM(cash_minus_ledger_minor)
-- must be zero. A non-zero value is UNEXPLAINED_RESIDUAL, raised as a break.
