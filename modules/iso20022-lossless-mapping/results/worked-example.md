# Worked example

*Simulated result.* One synthetic message, fixed by hand in `src/corpus.ts` (`workedExample`).

## Original (pacs.008-shaped, synthetic)

```xml
<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.008.001.08">
  <FIToFICstmrCdtTrf>
    <GrpHdr>
      <MsgId>SYN-20270213-042</MsgId>
      <CreDtTm>2027-02-13T09:30:00</CreDtTm>
      <NbOfTxs>1</NbOfTxs>
      <SttlmInf>
        <SttlmMtd>INDA</SttlmMtd>
      </SttlmInf>
    </GrpHdr>
    <CdtTrfTxInf>
      <PmtId>
        <InstrId>SI-20270213-042</InstrId>
        <EndToEndId>SYN-E2E-INV-2027-000418</EndToEndId>
        <UETR>6f1c2a9e-3b7d-4c2e-9a51-0d4e8b7c2f10</UETR>
      </PmtId>
      <IntrBkSttlmAmt Ccy="EUR">48250.00</IntrBkSttlmAmt>
      <IntrBkSttlmDt>2027-02-13</IntrBkSttlmDt>
      <ChrgBr>SHAR</ChrgBr>
      <Dbtr>
        <Nm>Synthetic Cobalt Tooling Ltd 214</Nm>
        <PstlAdr>
          <StrtNm>Example Street</StrtNm>
          <BldgNb>17</BldgNb>
          <PstCd>10115</PstCd>
          <TwnNm>Sampletown</TwnNm>
          <Ctry>DE</Ctry>
        </PstlAdr>
        <Id>
          <OrgId>
            <LEI>SYNTHLEI7Q4K2M9X3RXX</LEI>
          </OrgId>
        </Id>
      </Dbtr>
      <DbtrAcct>
        <Id>
          <Othr>
            <Id>SYNACCTQ7M2K4P9</Id>
          </Othr>
        </Id>
      </DbtrAcct>
      <DbtrAgt>
        <FinInstnId>
          <BICFI>SYNAXX01</BICFI>
        </FinInstnId>
      </DbtrAgt>
      <CdtrAgt>
        <FinInstnId>
          <BICFI>SYNJXX02</BICFI>
        </FinInstnId>
      </CdtrAgt>
      <Cdtr>
        <Nm>Synthetic Société Ceramics 088</Nm>
        <PstlAdr>
          <StrtNm>Fictional Quay</StrtNm>
          <BldgNb>4</BldgNb>
          <PstCd>69002</PstCd>
          <TwnNm>Exampleburg</TwnNm>
          <Ctry>FR</Ctry>
        </PstlAdr>
      </Cdtr>
      <CdtrAcct>
        <Id>
          <Othr>
            <Id>SYNACCTR3T8W6Z2</Id>
          </Othr>
        </Id>
      </CdtrAcct>
      <UltmtCdtr>
        <Nm>Synthetic Beneficial Willow Trust 031</Nm>
      </UltmtCdtr>
      <RmtInf>
        <Ustrd>Synthetic invoice batch 418</Ustrd>
        <Ustrd>Settles purchase orders 771204 771205 771219 and credit note 330918 for the quarter</Ustrd>
        <Strd>
          <RfrdDocInf>
            <Nb>INV-2027-0418</Nb>
          </RfrdDocInf>
          <RfrdDocAmt>
            <DuePyblAmt Ccy="EUR">30150.00</DuePyblAmt>
          </RfrdDocAmt>
        </Strd>
        <Strd>
          <RfrdDocInf>
            <Nb>INV-2027-0419</Nb>
          </RfrdDocInf>
          <RfrdDocAmt>
            <DuePyblAmt Ccy="EUR">18100.00</DuePyblAmt>
          </RfrdDocAmt>
        </Strd>
      </RmtInf>
    </CdtTrfTxInf>
  </FIToFICstmrCdtTrf>
</Document>
```

## LEGACY

```
:MSG_REF:SYN-20270213-042
:CREATED:2027-02-13T09:30:00
:TX_COUNT:1
:SETTLEMENT:INDA
:SENDER_REF:SI-20270213-042
:END_TO_END:SYN-E2E-INV-202+
:UETR:6f1c2a9e-3b7d-4c2e-9a51-0d4e8b7c2f10
:VALUE_DATE:2027-02-13
:CURRENCY:EUR
:AMOUNT:48250.00
:CHARGES:SHAR
:ORDERING_ACCOUNT:SYNACCTQ7M2K4P9
:ORDERING_CUSTOMER:Synthetic Cobalt Tooling Ltd 214
Example Street 17
10115 Sampletown
DE
:ORDERING_INSTITUTION:SYNAXX01
:ACCOUNT_WITH_INSTITUTION:SYNJXX02
:BENEFICIARY_ACCOUNT:SYNACCTR3T8W6Z2
:BENEFICIARY:Synthetic Societe Ceramics 088
Fictional Quay 4
69002 Exampleburg
FR
:REMITTANCE:Synthetic invoice batch 418
Settles purchase orders 771204 7712
05 771219 and credit note 330918 fo
r the quarter+
```

Translator self-report: TRFR; code-only decision: REJECT.

| kind | element | value |
|---|---|---|
| TRUNCATED | PmtId/EndToEndId | SYN-E2E-INV-2027-000418 |
| FOLDED | Dbtr/PstlAdr/StrtNm | Example Street |
| FOLDED | Dbtr/PstlAdr/BldgNb | 17 |
| FOLDED | Dbtr/PstlAdr/PstCd | 10115 |
| FOLDED | Dbtr/PstlAdr/TwnNm | Sampletown |
| FOLDED | Dbtr/PstlAdr/Ctry | DE |
| DROPPED | Dbtr/Id/OrgId/LEI | SYNTHLEI7Q4K2M9X3RXX |
| ALTERED | Cdtr/Nm | Synthetic Société Ceramics 088 |
| FOLDED | Cdtr/PstlAdr/StrtNm | Fictional Quay |
| FOLDED | Cdtr/PstlAdr/BldgNb | 4 |
| FOLDED | Cdtr/PstlAdr/PstCd | 69002 |
| FOLDED | Cdtr/PstlAdr/TwnNm | Exampleburg |
| FOLDED | Cdtr/PstlAdr/Ctry | FR |
| DROPPED | UltmtCdtr/Nm | Synthetic Beneficial Willow Trust 031 |
| DROPPED | RmtInf/Strd[1]/RfrdDocInf/Nb | INV-2027-0418 |
| DROPPED | RmtInf/Strd[1]/RfrdDocAmt/DuePyblAmt/@Ccy | EUR |
| DROPPED | RmtInf/Strd[1]/RfrdDocAmt/DuePyblAmt | 30150.00 |
| DROPPED | RmtInf/Strd[2]/RfrdDocInf/Nb | INV-2027-0419 |
| DROPPED | RmtInf/Strd[2]/RfrdDocAmt/DuePyblAmt/@Ccy | EUR |
| DROPPED | RmtInf/Strd[2]/RfrdDocAmt/DuePyblAmt | 18100.00 |

STRICT: REJECT (PmtId/EndToEndId, Cdtr/Nm, UltmtCdtr/Nm)
LENIENT: REJECT (PmtId/EndToEndId)

## CORE

```
{"msg_id":"SYN-20270213-042","created_at":"2027-02-13T09:30:00","tx_count":"1","settlement_method":"INDA","instr_ref":"SI-20270213-042","e2e_ref":"SYN-E2E-INV-2027-000418","uetr":"6f1c2a9e-3b7d-4c2e-9a51-0d4e8b7c2f10","value_date":"2027-02-13","ccy":"EUR","amount":"48250.00","charge_bearer":"SHAR","payer_name":"Synthetic Cobalt Tooling Ltd 214","payer_address":"Example Street 17, 10115 Sampletown, DE","payer_lei":"SYNTHLEI7Q4K2M9X3RXX","payer_account":"SYNACCTQ7M2K4P9","payer_bank":"SYNAXX01","payee_bank":"SYNJXX02","payee_name":"Synthetic Société Ceramics 088","payee_address":"Fictional Quay 4, 69002 Exampleburg, FR","payee_account":"SYNACCTR3T8W6Z2","remittance":"Synthetic invoice batch 418 / Settles purchase orders 771204 771205 771219 and credit note 330918 for the quarter / /INV/INV-2027-0418/EUR30"}
```

Translator self-report: none; code-only decision: ACCEPT.

| kind | element | value |
|---|---|---|
| FOLDED | Dbtr/PstlAdr/StrtNm | Example Street |
| FOLDED | Dbtr/PstlAdr/BldgNb | 17 |
| FOLDED | Dbtr/PstlAdr/PstCd | 10115 |
| FOLDED | Dbtr/PstlAdr/TwnNm | Sampletown |
| FOLDED | Dbtr/PstlAdr/Ctry | DE |
| FOLDED | Cdtr/PstlAdr/StrtNm | Fictional Quay |
| FOLDED | Cdtr/PstlAdr/BldgNb | 4 |
| FOLDED | Cdtr/PstlAdr/PstCd | 69002 |
| FOLDED | Cdtr/PstlAdr/TwnNm | Exampleburg |
| FOLDED | Cdtr/PstlAdr/Ctry | FR |
| DROPPED | UltmtCdtr/Nm | Synthetic Beneficial Willow Trust 031 |
| FOLDED | RmtInf/Strd[1]/RfrdDocInf/Nb | INV-2027-0418 |
| FOLDED | RmtInf/Strd[1]/RfrdDocAmt/DuePyblAmt/@Ccy | EUR |
| TRUNCATED | RmtInf/Strd[1]/RfrdDocAmt/DuePyblAmt | 30150.00 |
| DROPPED | RmtInf/Strd[2]/RfrdDocInf/Nb | INV-2027-0419 |
| DROPPED | RmtInf/Strd[2]/RfrdDocAmt/DuePyblAmt/@Ccy | EUR |
| DROPPED | RmtInf/Strd[2]/RfrdDocAmt/DuePyblAmt | 18100.00 |

STRICT: REJECT (UltmtCdtr/Nm)
LENIENT: ACCEPT_WITH_RECORD

