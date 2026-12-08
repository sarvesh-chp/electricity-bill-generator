import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CFG, buildMessage, migrateConfig } from './calc.js';

const parsed = {
  d: 25,
  mo: 10,
  y: 2026,
  old: { rajkumar: 10 },
  neu: { rajkumar: 10 },
};

function config(oldBillProcessingFee, newBillProcessingFee) {
  return {
    ...DEFAULT_CFG,
    phone: '1234567890',
    fixedStd: 0,
    taxRate: 0,
    oldBillProcessingFee,
    newBillProcessingFee,
    people: [{ key: 'rajkumar', hi: 'राजकुमार', fixed: 0, tax: 0 }],
  };
}

function generate(oldBillProcessingFee, newBillProcessingFee) {
  return buildMessage(parsed, config(oldBillProcessingFee, newBillProcessingFee), {
    old: 500,
    new: 500,
    water: 0,
  }).text;
}

test('default processing fees are five each', () => {
  assert.equal(DEFAULT_CFG.oldBillProcessingFee, 5);
  assert.equal(DEFAULT_CFG.newBillProcessingFee, 5);
});

test('default fees are included in per-unit rates and per-person allocations', () => {
  const withFees = generate(5, 5);
  const withoutFees = generate(0, 0);

  assert.match(withFees, /जमा करना है____\n₹ 505 \+ 505\n~ ₹ 1010/);
  assert.match(withoutFees, /जमा करना है____\n₹ 500 \+ 500\n~ ₹ 1000/);
  assert.match(withFees, /@₹ 50\.50\/यूनिट\n@₹ 50\.50\/यूनिट/);
  assert.match(withFees, /राजकुमार \(10 & 10 यूनिट\)\n₹ 505 \+ ₹ 505\n\+ ₹ 0 \+ ₹ 0\nटोटल ~ ₹ 1010/);
  assert.match(withoutFees, /@₹ 50\.00\/यूनिट\n@₹ 50\.00\/यूनिट/);
  assert.match(withoutFees, /राजकुमार \(10 & 10 यूनिट\)\n₹ 500 \+ ₹ 500\n\+ ₹ 0 \+ ₹ 0\nटोटल ~ ₹ 1000/);
  assert.doesNotMatch(withFees, /processing fee|transaction fee/i);
});

test('custom fees are included in per-unit and per-person amounts exactly once', () => {
  assert.match(generate(12, 8), /जमा करना है____\n₹ 512 \+ 508\n~ ₹ 1020/);
});

test('decimal processing fees are rounded to currency precision', () => {
  const output = generate(12.25, 8.75);
  assert.match(output, /जमा करना है____\n₹ 512\.25 \+ 508\.75\n~ ₹ 1021/);
  assert.match(output, /राजकुमार \(10 & 10 यूनिट\)\n₹ 512\.25 \+ ₹ 508\.75/);
});

test('final member total is rounded to the nearest rupee', () => {
  const memberConfig = {
    ...config(0, 0),
    people: [{ key: 'rajkumar', hi: 'राजकुमार', fixed: 1153.83, tax: 0 }],
  };
  const output = buildMessage(parsed, memberConfig, { old: 500, new: 500, water: 0 }).text;

  assert.match(output, /टोटल ~ ₹ 2154\/-/);
});

test('fees are fully allocated across households despite per-person rounding', () => {
  const people = DEFAULT_CFG.people.map((person) => ({ ...person, fixed: 0, tax: 0 }));
  const units = Object.fromEntries(people.map((person) => [person.key, 100]));
  const parsedMessage = { ...parsed, old: units, neu: units };
  const bills = { old: 500, new: 500, water: 0 };
  const makeOutput = (oldBillProcessingFee, newBillProcessingFee) => buildMessage(parsedMessage, {
    ...config(oldBillProcessingFee, newBillProcessingFee),
    people,
  }, bills).text;
  const before = makeOutput(0, 0);
  const after = makeOutput(5, 4);
  const extractDeposit = (output) => {
    const [, first, second, total] = output.match(/जमा करना है____\n₹ ([\d.]+) \+ ([\d.]+)\n~ ₹ ([\d.]+)/);
    return [Number(first), Number(second), Number(total)];
  };
  const beforeDeposit = extractDeposit(before);
  const afterDeposit = extractDeposit(after);

  assert.equal(afterDeposit[0] - beforeDeposit[0], 5);
  assert.equal(afterDeposit[1] - beforeDeposit[1], 4);
  assert.equal(afterDeposit[2] - beforeDeposit[2], 9);
  const rowTotals = [...after.matchAll(/टोटल ~ ₹ ([\d.]+)\/-/g)].map((match) => Number(match[1]));
  assert.ok(rowTotals.every(Number.isInteger));
  assert.equal(rowTotals.reduce((sum, total) => sum + total, 0), afterDeposit[2]);
});

test('legacy saved settings receive default processing fees', () => {
  const legacy = { phone: '1234567890', people: DEFAULT_CFG.people };
  const migrated = migrateConfig(legacy);

  assert.equal(migrated.oldBillProcessingFee, 5);
  assert.equal(migrated.newBillProcessingFee, 5);
  assert.equal(migrated.phone, legacy.phone);
});

test('saved settings with a wrong number of people are rejected', () => {
  assert.equal(migrateConfig({ people: [] }), null);
});
