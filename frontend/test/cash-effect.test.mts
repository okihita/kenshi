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

test("getCashEffect detects exact operating inflow and outflow including sub-accounts", () => {
  assert.deepEqual(
    getCashEffect({
      amount: 500_000,
      lines: [
        { account_code: "1-1101", debit: 500_000, credit: 0, memo: "" },
        { account_code: "4-1000", debit: 0, credit: 500_000, memo: "" },
      ],
    }),
    { kind: "in", amount: 500_000, exact: true, flow: "operating" },
  );
  assert.deepEqual(
    getCashEffect({
      amount: 7_500_000,
      lines: [
        { account_code: "6-1000", debit: 7_500_000, credit: 0, memo: "" },
        { account_code: "1-1002", debit: 0, credit: 7_500_000, memo: "" },
      ],
    }),
    { kind: "out", amount: 7_500_000, exact: true, flow: "operating" },
  );
});

test("getCashEffect classifies loans, capital, and owner draws as financing", () => {
  assert.deepEqual(
    getCashEffect({
      amount: 50_000_000,
      lines: [
        { account_code: "1-1100", debit: 50_000_000, credit: 0, memo: "" },
        { account_code: "2-3000", debit: 0, credit: 50_000_000, memo: "" },
      ],
    }),
    { kind: "in", amount: 50_000_000, exact: true, flow: "financing", label: "Pinjaman" },
  );
  assert.deepEqual(
    getCashEffect({
      amount: 5_000_000,
      lines: [
        { account_code: "2-3000", debit: 5_000_000, credit: 0, memo: "" },
        { account_code: "1-1100", debit: 0, credit: 5_000_000, memo: "" },
      ],
    }),
    { kind: "out", amount: 5_000_000, exact: true, flow: "financing", label: "Cicilan pokok" },
  );
  assert.deepEqual(
    getCashEffect({
      amount: 10_000_000,
      lines: [
        { account_code: "1-1100", debit: 10_000_000, credit: 0, memo: "" },
        { account_code: "3-1000", debit: 0, credit: 10_000_000, memo: "" },
      ],
    }),
    { kind: "in", amount: 10_000_000, exact: true, flow: "financing", label: "Modal" },
  );
  assert.deepEqual(
    getCashEffect({
      amount: 2_000_000,
      lines: [
        { account_code: "3-2000", debit: 2_000_000, credit: 0, memo: "" },
        { account_code: "1-1100", debit: 0, credit: 2_000_000, memo: "" },
      ],
    }),
    { kind: "out", amount: 2_000_000, exact: true, flow: "financing", label: "Prive" },
  );
});

test("getCashEffect keeps mixed principal and interest split as operating", () => {
  assert.deepEqual(
    getCashEffect({
      amount: 5_500_000,
      lines: [
        { account_code: "2-3000", debit: 5_000_000, credit: 0, memo: "" },
        { account_code: "6-8000", debit: 500_000, credit: 0, memo: "" },
        { account_code: "1-1100", debit: 0, credit: 5_500_000, memo: "" },
      ],
    }),
    { kind: "out", amount: 5_500_000, exact: true, flow: "operating" },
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
    { kind: "transfer", amount: 0, exact: false, flow: "transfer", label: "Mutasi kas" },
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
    { kind: "out", amount: 400_000, exact: false, flow: "operating" },
  );
});
