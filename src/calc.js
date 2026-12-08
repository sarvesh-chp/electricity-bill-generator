export const DEFAULT_CFG = {
  phone: '', fixedStd: 203.05, taxRate: 0.716, dueDay: 10,
  oldBillProcessingFee: 5, newBillProcessingFee: 5,
  people: [
    { key: 'rajkumar', hi: 'राजकुमार', fixed: 203.05, tax: 880 },
    { key: 'sanjay', hi: 'संजय', fixed: 203.05, tax: 701 },
    { key: 'nakul', hi: 'नकुल', fixed: 203.05, tax: 443 },
    { key: 'vikash', hi: 'विकास', fixed: 114.93, tax: 423 },
    { key: 'harshit', hi: 'हर्षित', fixed: 114.93, tax: 400 },
    { key: 'shyamsundar', hi: 'श्यामसुंदर', fixed: 203.05, tax: 768 },
    { key: 'jitendar', hi: 'जितेन्द्र', fixed: 203.05, tax: 808 },
    { key: 'mahendra', hi: 'महेंद्र', fixed: 203.05, tax: 322 },
  ],
};

export function migrateConfig(config) {
  if (!config || !Array.isArray(config.people) || config.people.length !== DEFAULT_CFG.people.length) return null;
  return {
    ...DEFAULT_CFG,
    ...config,
    people: config.people,
    oldBillProcessingFee: config.oldBillProcessingFee ?? DEFAULT_CFG.oldBillProcessingFee,
    newBillProcessingFee: config.newBillProcessingFee ?? DEFAULT_CFG.newBillProcessingFee,
  };
}

const ALIASES = { rajkumar: 'rajkumar', sanjay: 'sanjay', nakul: 'nakul', vikash: 'vikash', vikas: 'vikash',
  harshit: 'harshit', shyamsundar: 'shyamsundar', jitendar: 'jitendar', jitendra: 'jitendar',
  jitender: 'jitendar', mahendra: 'mahendra' };
const MONTHS = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const r2 = (x) => Math.round((x + 1e-9) * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
const ds = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
const money = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
const SEP = /^[-‐‑‒–—―\s]+$/;

function allocateFee(fee, weights) {
  if (!weights.length) return [];
  const cents = Math.round(r2(fee) * 100);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const actualWeights = totalWeight ? weights : weights.map(() => 1);
  const actualTotalWeight = totalWeight || actualWeights.length;
  const shares = actualWeights.map((weight) => Math.floor(cents * weight / actualTotalWeight));
  const remainders = actualWeights
    .map((weight, index) => ({
      index,
      remainder: cents * weight / actualTotalWeight - shares[index],
    }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  const remainingCents = cents - shares.reduce((sum, share) => sum + share, 0);
  for (let i = 0; i < remainingCents; i++) shares[remainders[i].index]++;
  return shares.map((share) => share / 100);
}

function roundMemberTotals(baseTotals, feeShares) {
  const target = baseTotals.reduce((sum, total) => sum + total, 0)
    + Math.round(r2(feeShares.reduce((sum, share) => sum + share, 0)));
  const totals = baseTotals.map((total, index) => total + feeShares[index]);
  const roundedTotals = totals.map(Math.floor);
  const remainder = totals
    .map((total, index) => ({ index, fraction: total - roundedTotals[index] }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  const remaining = target - roundedTotals.reduce((sum, total) => sum + total, 0);
  for (let i = 0; i < remaining; i++) roundedTotals[remainder[i].index]++;
  return roundedTotals;
}

export function parseMessage(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const m = lines[0] && lines[0].match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) throw new Error('First line must be a date in DD/MM/YYYY format.');
  const [d, mo, y] = [+m[1], +m[2], +m[3]];
  const t = new Date(y, mo - 1, d);
  if (t.getDate() !== d || t.getMonth() !== mo - 1) throw new Error('The date in the message is not a valid date.');
  const sections = [[]];
  for (const line of lines.slice(1)) {
    if (SEP.test(line)) { if (sections[sections.length - 1].length) sections.push([]); }
    else sections[sections.length - 1].push(line);
  }
  const blocks = sections.filter((s) => s.length);
  if (blocks.length !== 2) throw new Error('Expected two blocks (old meter, new meter) separated by a dashed line.');
  const [old, neu] = blocks.map((b, i) => {
    const out = {};
    for (const line of b) {
      const e = line.match(/^(.*?)[\s\-‐‑‒–—―]+(\d+(?:\.\d+)?)$/);
      if (!e) throw new Error(`Cannot read this line: "${line}"`);
      const key = ALIASES[e[1].toLowerCase().replace(/[^a-z]/g, '')];
      if (!key) throw new Error(`Unknown name "${e[1]}" in ${i ? 'new' : 'old'} meter block.`);
      if (key in out) throw new Error(`"${e[1]}" appears twice in the ${i ? 'new' : 'old'} meter block.`);
      out[key] = Number(e[2]);
    }
    return out;
  });
  return { d, mo, y, old, neu };
}

export function buildMessage({ d, mo, y, old, neu }, cfg, bills) {
  const missing = cfg.people.filter((p) => !(p.key in old) && !(p.key in neu)).map((p) => p.key);
  if (missing.length) throw new Error(`Missing in message: ${missing.join(', ')}`);
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const oldU = sum(old), newU = sum(neu);
  const oldBillProcessingFee = r2(Number(cfg.oldBillProcessingFee));
  const newBillProcessingFee = r2(Number(cfg.newBillProcessingFee));
  const oldFeeShares = allocateFee(oldBillProcessingFee, cfg.people.map((p) => old[p.key] || 0));
  const newFeeShares = allocateFee(newBillProcessingFee, cfg.people.map((p) => neu[p.key] || 0));
  const baseOldRate = oldU ? r2(bills.old / oldU) : 0;
  const baseNewRate = newU ? r2(bills.new / newU) : 0;
  const oldRate = oldU ? r2((bills.old + oldBillProcessingFee) / oldU) : 0;
  const newRate = newU ? r2((bills.new + newBillProcessingFee) / newU) : 0;
  const baseRows = cfg.people.map((p, index) => {
    const hasOld = p.key in old, hasNew = p.key in neu;
    const o = old[p.key] || 0, n = neu[p.key] || 0;
    const baseOa = r2(o * baseOldRate), baseNa = r2(n * baseNewRate);
    const oldFeeShare = oldFeeShares[index], newFeeShare = newFeeShares[index];
    const oa = r2(baseOa + oldFeeShare);
    const na = r2(baseNa + newFeeShare);
    const fixed = Number(p.fixed), tax = Number(p.tax);
    const baseTotal = Math.round(baseOa + baseNa + fixed + tax);
    return { p, hasOld, hasNew, o, n, oa, na, fixed, tax, baseTotal };
  });
  const roundedTotals = roundMemberTotals(
    baseRows.map((row) => row.baseTotal),
    oldFeeShares.map((share, index) => share + newFeeShares[index]),
  );
  const rows = baseRows.map(({ baseTotal, ...row }, index) => ({ ...row, total: roundedTotals[index] }));
  const nb = Math.round(bills.new), ob = Math.round(bills.old);
  const grand = r2(rows.reduce((a, r) => a + r.total, 0));
  const depositSecondPart = r2(nb + newBillProcessingFee);
  const depositFirstPart = grand - depositSecondPart;
  const start = new Date(y, mo - 2, d + 1), end = new Date(y, mo - 1, d), due = new Date(y, mo, Number(cfg.dueDay));
  const std = money(Number(cfg.fixedStd));
  const L = [
    '👉🏻 बिजली,पानी एवं म्युनिसिपल टैक्स का हिसाब प्रति परिवार', '',
    `${MONTHS[mo - 1]} ${y}`, `  (${ds(start)} से ${ds(end)} तक) `, '',
    'जमा करना है____', `₹ ${money(depositFirstPart)} + ${money(depositSecondPart)}`, `~ ₹ ${grand}`, '',
    `यूनिट consumed - ${oldU} & ${newU}  (पुराने मीटर और नए मीटर का )`,
    'बिजली खपत चार्ज ~', `     ₹ ${ob}`, `  + ₹ ${nb}`, ' ऑनलाइन चार्ज  के साथ', '',
    `@₹ ${oldRate.toFixed(2)}/यूनिट`, `@₹ ${newRate.toFixed(2)}/यूनिट`, '',
    ` पानी का बिल (₹ ${money(Number(bills.water))} ) और कुछ फिक्स्ड चार्ज प्रति परिवार  ₹ ${std}`, '',
    'बिल का क्रम इस प्रकार है=', '', ' पुराने मीटर का  रीडिंग और बिल', '+ नए मीटर का रीडिंग और बिल',
    '+पानी+ कंजरवेंसी चार्ज ', `@₹ ${std}`, `+ म्युनिसिपल टैक्स (@${cfg.taxRate}/स्क्वायर फ़ीट)`, '',
    '      इसे कैलकुलेट करने पर  फाइनल देय', '',
  ];
  for (const r of rows) {
    const units = r.hasOld && r.hasNew ? `${r.o} & ${r.n}` : `${r.hasOld ? r.o : r.n}`;
    const elec = [r.hasOld && `₹ ${money(r.oa)}`, r.hasNew && `₹ ${money(r.na)}`].filter(Boolean).join(' + ');
    L.push(`${r.p.hi} (${units} यूनिट)`, elec, `+ ₹ ${money(r.fixed)} + ₹ ${money(r.tax)}`, `टोटल ~ ₹ ${money(r.total)}/-`, '');
  }
  L.push(`फाइनल अमाउंट देखकर कृप्या मेरे mobile No. ${cfg.phone.trim()} पर UPI से या नकद दिनांक`, `${ds(due)} तक जमा कर दे।☝🏼`);
  return { text: L.join('\n'), summary: `Old: ${oldU} units @ ₹${oldRate.toFixed(2)} | New: ${newU} units @ ₹${newRate.toFixed(2)}` };
}
