-- DESIGN DOCUMENT. NEVER RUN AGAINST A SPANNER INSTANCE.
-- GoogleSQL dialect. Every statement here is unverified; treat it as a sketch of
-- the shape the TypeScript model in src/ assumes, not as working DDL.
--
-- The subledger: one row per posting, every posting names an owner AND a bank.
-- Journals, double entry and balance projections are Article 14's subject and
-- are not repeated here; this file adds only what custody across banks needs.

CREATE TABLE PartnerBanks (
  BankId       STRING(32) NOT NULL,
  DisplayName  STRING(128) NOT NULL,
) PRIMARY KEY (BankId);

CREATE TABLE Beneficiaries (
  BeneficiaryId      STRING(64) NOT NULL,
  ProgramId          STRING(64) NOT NULL,
  OwnershipCategory  STRING(16) NOT NULL,
) PRIMARY KEY (BeneficiaryId);

CREATE TABLE SubledgerPostings (
  BeneficiaryId  STRING(64) NOT NULL,
  PostingId      STRING(128) NOT NULL,   -- derived from the command, never generated in the body
  BankId         STRING(32) NOT NULL,
  BusinessDay    DATE NOT NULL,
  Kind           STRING(16) NOT NULL,    -- DEPOSIT, WITHDRAWAL, FEE, INTEREST, MOVE_OUT, MOVE_IN
  BankRef        STRING(128) NOT NULL,   -- what the bank line must carry
  AmountMinor    INT64 NOT NULL,
  RecordedAt     TIMESTAMP NOT NULL OPTIONS (allow_commit_timestamp = true),
  CONSTRAINT kind_known CHECK (Kind IN ('DEPOSIT','WITHDRAWAL','FEE','INTEREST','MOVE_OUT','MOVE_IN')),
  CONSTRAINT fk_bank FOREIGN KEY (BankId) REFERENCES PartnerBanks (BankId),
) PRIMARY KEY (BeneficiaryId, PostingId),
  INTERLEAVE IN PARENT Beneficiaries ON DELETE NO ACTION;

CREATE INDEX PostingsByBankDay ON SubledgerPostings (BankId, BusinessDay);

-- What a CHECK constraint cannot say: "the sum over all owners at this bank equals
-- the bank's cash". A check expression is per row and cannot contain a subquery.
-- That invariant lives in the daily reconciliation (daily-reconciliation.sql), not
-- in the schema.

-- A move between banks is two rows written in ONE read-write transaction:
--   (owner, MOVE_OUT, bank-a, -400.00, ref mv-...)
--   (owner, MOVE_IN,  bank-b, +400.00, ref mv-...)
-- Both legs carry the same BankRef, which is the wire reference each bank's
-- statement must show. The transaction makes the two legs atomic in the ledger.
-- It cannot make the money move: that is the bank's statement's job to prove.
