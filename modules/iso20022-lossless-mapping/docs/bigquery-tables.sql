-- Illustrative BigQuery DDL for the design in Article 29.
-- NOT EXECUTED: no cloud project was used to build this module. Treat it as a
-- sketch of the table shapes, not as tested production DDL.

-- 1. The original, exactly as received. One row per distinct message.
--    raw is STRING, not JSON: a JSON value does not keep whitespace, member
--    order or duplicate keys (see ADR-001).
CREATE TABLE payments.iso_original (
  msg_sha256   STRING    NOT NULL,  -- hex SHA-256 of raw; the key everywhere else
  received_at  TIMESTAMP NOT NULL,
  uetr         STRING,
  msg_type     STRING,              -- e.g. pacs.008.001.08
  raw          STRING    NOT NULL   -- the bytes as received, UTF-8
)
PARTITION BY DATE(received_at);

-- 2. One row per message per target: the decision and the mapped form.
CREATE TABLE payments.iso_mapping (
  msg_sha256   STRING    NOT NULL,
  target       STRING    NOT NULL,  -- LEGACY | CORE | ...
  mapped_at    TIMESTAMP NOT NULL,
  decision     STRING    NOT NULL,  -- ACCEPT | ACCEPT_WITH_RECORD | REJECT
  policy       STRING    NOT NULL,  -- policy name and version
  contract     STRING    NOT NULL,  -- mapping-contract version used by the detector
  mapped       STRING               -- NULL when rejected
)
PARTITION BY DATE(mapped_at);

-- 3. One row per lost element. Empty for a lossless mapping.
CREATE TABLE payments.iso_loss (
  msg_sha256   STRING    NOT NULL,
  target       STRING    NOT NULL,
  mapped_at    TIMESTAMP NOT NULL,
  policy       STRING    NOT NULL,  -- as in iso_mapping
  contract     STRING    NOT NULL,  -- as in iso_mapping
  path         STRING    NOT NULL,  -- e.g. CdtTrfTxInf/UltmtCdtr/Nm
  kind         STRING    NOT NULL,  -- FOLDED | TRUNCATED | ALTERED | DROPPED
  severity     STRING    NOT NULL   -- REJECT | RECORD
)
PARTITION BY DATE(mapped_at)
CLUSTER BY target, path;

-- Writes are MERGE statements keyed on (msg_sha256, target, policy, contract) for
-- iso_mapping, and on (msg_sha256, target, policy, contract, path) for iso_loss,
-- so a redelivered Pub/Sub message replaces rather than duplicates its rows,
-- while a resubmission after a fix (a new policy or contract version) writes new
-- rows next to the old ones. iso_original is keyed on msg_sha256 alone: the
-- bytes do not change when the mapping does.
