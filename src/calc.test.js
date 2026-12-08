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

test('default fees increase the combined deposit without changing per-person allocations', () => {
  const withFees = generate(5, 5);
  const withoutFees = generate(0, 0);

  assert.match(withFees, /जमा करना है____\n₹ 505 \+ 505\n~ ₹ 1010/);
  assert.match(withoutFees, /जमा करना है____\n₹ 500 \+ 500\n~ ₹ 1000/);
  assert.equal(
    withFees.split('इसे कैलकुलेट करने पर')[1],
    withoutFees.split('इसे कैलकुलेट करने पर')[1],
  );
  assert.doesNotMatch(withFees, /processing fee|transaction fee/i);
});

test('custom fees are added to their corresponding deposit portions', () => {
  assert.match(generate(12, 8), /जमा करना है____\n₹ 512 \+ 508\n~ ₹ 1020/);
});

test('decimal processing fees are rounded to currency precision', () => {
  assert.match(generate(12.25, 8.75), /जमा करना है____\n₹ 512\.25 \+ 508\.75\n~ ₹ 1021/);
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
