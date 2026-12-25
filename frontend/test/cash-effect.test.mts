import test from "node:test";
import assert from "node:assert/strict";
import { getCashEffect, isCashOrBankCode } from "../src/lib/cash-effect.ts";

test("isCashOrBankCode matches 1-10xx and 1-11xx prefixes", () => {
  assert.equal(isCashOrBankCode("1-1000"), true);
  assert.equal(isCashOrBankCode("1-1002"), true);
  assert.equal(isCashOrBankCode("1-1100"), true);
  assert.equal(isCashOrBankCode("1-1101"), true);
  assert.equal(isCashOrBankCode("1-1200"), false);
  assert.equal(isCashOrBankCode("2-1000"), false);
  assert.equal(isCashOrBankCode("6-1000"), false);
});

test("getCashEffect detects exact inflow and outflow including sub-accounts", () => {
  assert.deepEqual(
    getCashEffect({
      amount: 500_000,
      lines: [
        { account_code: "1-1101", debit: 500_000, credit: 0, memo: "" },
        { account_code: "4-1000", debit: 0, credit: 500_000, memo: "" },
      ],
    }),
    { kind: "in", amount: 500_000, exact: true },
  );
  assert.deepEqual(
    getCashEffect({
      amount: 7_500_000,
      lines: [
        { account_code: "6-1000", debit: 7_500_000, credit: 0, memo: "" },
        { account_code: "1-1002", debit: 0, credit: 7_500_000, memo: "" },
      ],
    }),
    { kind: "out", amount: 7_500_000, exact: true },
  );
});

test("getCashEffect treats cash-to-bank transfers as neutral and accruals as null", () => {
  assert.deepEqual(
    getCashEffect({
      amount: 1_000_000,
      lines: [
        { account_code: "1-1100", debit: 1_000_000, credit: 0, memo: "" },
        { account_code: "1-1000", debit: 0, credit: 1_000_000, memo: "" },
      ],
    }),
    { kind: "transfer", amount: 0, exact: false },
  );
  assert.equal(
    getCashEffect({
      amount: 250_000,
      lines: [
        { account_code: "6-7000", debit: 250_000, credit: 0, memo: "" },
        { account_code: "1-2100", debit: 0, credit: 250_000, memo: "" },
      ],
    }),
    null,
  );
});

test("getCashEffect marks partial-cash split journals as non-exact", () => {
  assert.deepEqual(
    getCashEffect({
      amount: 1_000_000,
      lines: [
        { account_code: "5-1000", debit: 1_000_000, credit: 0, memo: "" },
        { account_code: "1-1100", debit: 0, credit: 400_000, memo: "" },
        { account_code: "2-1000", debit: 0, credit: 600_000, memo: "" },
      ],
    }),
    { kind: "out", amount: 400_000, exact: false },
  );
});
