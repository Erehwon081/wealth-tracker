import * as store from './storage.js';
import { parseCSV } from './csv.js';
import { fetchAllPrices, looksLikePublishedCsv, SHEET_COLS } from './prices.js';
import { buildBackup, encryptBackup, decryptBackup, isEncrypted, readBackup, backupFileName } from './backup.js';
import { planReminders, DEFAULT_REMINDERS, isOurs } from './reminders.js';
import { simulate, rateAt, rateChangeCost, sortHistory } from './loans.js';
import { newOnly, guessAccount, findDuplicates, planReplace, parseDate, last4, detectKind, parseOfx, parseQif, readCsv, resolveMapping, applyMapping, mappingOk } from './importer.js';
import { seedCategory } from './merchants.js';
import { detectRecurring, chargeStatus, rollForward, perMonth, PERIODS, PERIOD_LABEL, setAsideStatus, dueDates, monthsUntil, isSavedFor, matches } from './recurring.js';
import { fyOf, fyLabel, fyList, fySummary, matchParcels, unitsHeld, costHeld, totalDivs, frankingCredit, parseDividendRows, taxCsv } from './tax.js';

'use strict';
// ---------- constants ----------
const SPEND_CATS = ['Groceries','Eating out','Cafes','Fuel','Transport','Bills','Insurance','Health','Personal care','Shopping','Clothing','Home & furniture','Entertainment','Subscriptions','Services','Pets','Gifts','Home repairs','Rego','Council rates','Interest & fees','Other'];
const FLOW_CATS = ['Income','Money in','Rent','Mortgage','Car loan','Child support','Partner mortgage share','Partner other','Transfer',"Partner's card"];
// Icon (24px stroke path) and colour token for each category.
const ICONS = {
  cart: 'M3 4h2l2.4 11h11l2-8H6.5M9 20h.01M18 20h.01', fork: 'M7 3v8a2 2 0 0 0 4 0V3M9 11v10M17 3c-2 0-3 2-3 5s1 4 3 4v9', cup: 'M4 8h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 9h1a3 3 0 0 1 0 6h-1M8 3v2M12 3v2',
  fuel: 'M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10M14 8l3 3v6a2 2 0 0 0 4 0V9l-3-3', car: 'M5 16h14M6 16l1.5-5h9L18 16M5 16v3h2v-3M17 16v3h2v-3M8 13.5h.01M16 13.5h.01',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', heart: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6', bag: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2', shirt: 'M8 3l4 3 4-3 5 4-3 3v10H6V10L3 7z',
  sofa: 'M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M3 11h18v6H3zM5 17v2M19 17v2', ticket: 'M3 8a2 2 0 0 0 0 4v4h18v-4a2 2 0 0 1 0-4V4H3zM14 4v16', play: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM10 9l5 3-5 3z',
  wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z', paw: 'M8 7h.01M16 7h.01M5 12h.01M19 12h.01M12 13c-3 0-5 3-5 5a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2c0-2-2-5-5-5z',
  gift: 'M3 9h18v4H3zM5 13h14v8H5zM12 9v12M12 9c-2-4-6-4-6-1s4 1 6 1zM12 9c2-4 6-4 6-1s-4 1-6 1z', doc: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6', home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
  percent: 'M19 5L5 19M7 7h.01M17 17h.01', dots: 'M5 12h.01M12 12h.01M19 12h.01', arrows: 'M7 7h13l-3-3M17 17H4l3 3', down: 'M12 4v14M6 12l6 6 6-6', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', card: 'M3 6h18v12H3zM3 10h18M7 15h3'
};
const CAT_LOOK = {
  Groceries: ['cart', 'teal'], 'Eating out': ['fork', 'orange'], Cafes: ['cup', 'orange'], Fuel: ['fuel', 'blue'], Transport: ['car', 'blue'], Bills: ['bolt', 'yellow'], Insurance: ['shield', 'blue'],
  Health: ['heart', 'red'], 'Personal care': ['spark', 'pink'], Shopping: ['bag', 'pink'], Clothing: ['shirt', 'pink'], 'Home & furniture': ['sofa', 'teal'], Entertainment: ['ticket', 'violet'],
  Subscriptions: ['play', 'red'], Services: ['wrench', 'grey'], Pets: ['paw', 'orange'], Gifts: ['gift', 'violet'], 'Home repairs': ['wrench', 'teal'], Rego: ['doc', 'grey'], 'Council rates': ['home', 'grey'], 'Interest & fees': ['percent', 'red'], Other: ['dots', 'grey'],
  Income: ['down', 'teal'], 'Money in': ['down', 'teal'], Rent: ['home', 'yellow'], Mortgage: ['home', 'blue'], 'Car loan': ['car', 'grey'], 'Child support': ['user', 'grey'],
  'Partner mortgage share': ['user', 'violet'], 'Partner other': ['user', 'violet'], Transfer: ['arrows', 'grey'], "Partner's card": ['card', 'violet']
};
const catColor = (k) => `var(--c-${catLook(k)[1]})`;
function catIcon(k) {
  const [ic] = catLook(k);
  const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path'); path.setAttribute('d', ICONS[ic]); svg.append(path);
  return el('span', { class: 'ci', style: `--c:${catColor(k)}` }, svg);
}
function ringSvg(frac) {
  const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 48 48'); svg.setAttribute('class', 'ringsvg'); svg.setAttribute('aria-hidden', 'true');
  const C = 2 * Math.PI * 19; const f = Math.max(0, Math.min(1, frac || 0));
  for (const [stroke, dash] of [['var(--surface-2)', `${C} ${C}`], ['var(--accent)', `${C * f} ${C}`]]) { const c = document.createElementNS(ns, 'circle'); for (const [a, v] of Object.entries({ cx: 24, cy: 24, r: 19, fill: 'none', stroke, 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-dasharray': dash, transform: 'rotate(-90 24 24)' })) c.setAttribute(a, v); svg.append(c); }
  return svg;
}
const LUMPY_CATS = new Set(['Rego','Council rates']);
const NAB_MAP = { 'Restaurants & takeaway':'Eating out','Cafe & coffee':'Cafes','Groceries':'Groceries','Fuel':'Fuel','Parking & tolls':'Transport','Travel expenses':'Transport','Vehicle expenses':'Transport','Phone & internet':'Bills','Utilities':'Bills','Insurance':'Insurance','Medical':'Health','Other shopping':'Shopping','Clothing & accessories':'Clothing','Homeware':'Home & furniture','Home improvements':'Home & furniture','Media':'Entertainment','Hobbies':'Entertainment','Subscriptions':'Subscriptions','Electronics & technology':'Subscriptions','Services':'Services','Pets':'Pets','Fees':'Interest & fees','Loans':'Interest & fees','Government':'Other','Gifts & donations':'Gifts' };
const TYPES = { cash:'Cash account', offset:'Offset account', card:'Credit card', super:'Super', invest:'Investments', property:'Property', vehicle:'Vehicle', other:'Other asset', mortgage:'Mortgage', loan:'Loan' };
const LIAB = new Set(['card','mortgage','loan']);
const LIQUID = new Set(['cash','offset','card']);

// ---------- state ----------
const S = { config: null, meta: {}, accounts: [], months: {}, tx: {}, view: 'home', month: null, draft: null, holdings: [], filter: 'spend', catFilter: null, search: '', sort: 'date', ready: { config:false, accounts:false, months:false } };

// ---------- helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); } for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k))); return e; };
const n = (v) => { const x = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[$,\s]/g, '')); return Number.isFinite(x) ? x : 0; };
const has = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const fmt0 = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtK = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', notation: 'compact', maximumFractionDigits: 1 });
const $0 = (v) => fmt0.format(Math.round(v)).replace('-', '−');
const $2 = (v) => fmt2.format(v).replace('-', '−');
const $k = (v) => fmtK.format(v).replace('-', '−');
const sgn = (v, f = $0) => (v > 0 ? '+' : '') + f(v);
const pct = (v) => (v * 100).toFixed(0) + '%';
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const mLabel = (m, long) => { const [y, mo] = m.split('-').map(Number); return long ? new Date(Date.UTC(y, mo - 1, 1)).toLocaleString('en-AU', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : MONTHS[mo - 1] + ' ' + String(y).slice(2); };
const mAdd = (m, k) => { let [y, mo] = m.split('-').map(Number); mo += k; while (mo < 1) { mo += 12; y--; } while (mo > 12) { mo -= 12; y++; } return y + '-' + String(mo).padStart(2, '0'); };
const thisMonth = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
const clone = (o) => JSON.parse(JSON.stringify(o ?? null));
let toastT; const toast = (msg) => { $$('.toast').forEach((t) => t.remove()); const t = el('div', { class: 'toast', role: 'status', text: msg }); document.body.append(t); clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 2600); };
const setSave = (txt) => { $('#saveState').textContent = txt; };

// ---------- motion ----------
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
// A short tick on toggles and tab changes; phones without a vibration motor ignore it.
const buzz = (ms = 8) => { if (calm()) return; try { navigator.vibrate?.(ms); } catch {} };
// Plays the entrance (bars fill, charts draw, numbers count) on a section, once per visit.
function playIntro(sec) { if (!sec || calm()) return; sec.classList.remove('anim'); void sec.offsetWidth; sec.classList.add('anim'); clearTimeout(sec._animT); sec._animT = setTimeout(() => sec.classList.remove('anim'), 1200); }
const intro = (node) => !!node?.closest?.('section.anim');
const lastShown = new WeakMap();
function countTo(node, value, fmt) {
  const from = lastShown.has(node) ? lastShown.get(node) : 0; lastShown.set(node, value);
  cancelAnimationFrame(node._raf);
  if (calm() || !intro(node) || from === value) { node.textContent = fmt(value); return; }
  node.textContent = fmt(from); const t0 = performance.now(), dur = 700;
  const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); node.textContent = fmt(from + (value - from) * e); if (k < 1) node._raf = requestAnimationFrame(step); };
  node._raf = requestAnimationFrame(step);
}

const DEFAULT_CONFIG = {
  mortgageShare: 0.5, childSupport: 0, everydayTarget: 5200,
  fixed: { rent: 1387, carLoan: 1081.36 },
  targets: { Groceries: 1100, 'Eating out': 450, Cafes: 150, Fuel: 650, Transport: 150, Bills: 450, Insurance: 300, Health: 200, 'Personal care': 100, Shopping: 500, Clothing: 150, 'Home & furniture': 200, Entertainment: 80, Subscriptions: 115, Services: 150, Pets: 100, Gifts: 50, Other: 100 },
  sinking: [],
  rules: [], partnerName: 'Partner', partnerCards: [], partnerNames: [], rentPayees: [], priceSheets: { etf: '', stock: '', crypto: '' },
  goal: { cash: 50000 }, scenario: { sellCostPct: 2.5, breakCost: 0, leaseRentWeek: 650, leaseCostPct: 15 }
};
// The yearly bills older versions started with. Setups that never changed them still have these, so they're moved across too.
const OLD_SINKING = [ { name: 'Car rego', yearly: 2694 }, { name: 'Car insurance', yearly: 1478 }, { name: 'Council rates, your half', yearly: 1050 } ];
const cfg = () => ({ ...DEFAULT_CONFIG, ...(S.config || {}), fixed: { ...DEFAULT_CONFIG.fixed, ...(S.config?.fixed || {}) }, goal: { ...DEFAULT_CONFIG.goal, ...(S.config?.goal || {}) }, scenario: { ...DEFAULT_CONFIG.scenario, ...(S.config?.scenario || {}) }, priceSheets: { ...DEFAULT_CONFIG.priceSheets, ...(S.config?.priceSheets || {}) } });
// Display name for the partner; categories keep their stored keys ("Partner's card" etc.) so backups stay compatible.
// Partner features are on unless the household is set to just one person (older setups always had a partner).
const partnerOn = () => cfg().hasPartner !== false;
const pName = () => (cfg().partnerName || '').trim() || 'Partner';
const pLabel = (k) => String(k).replace(/Partner/g, pName());

// ---------- spending categories ----------
// The spending list can be edited in Settings (config.spendCats: [{name, icon, color, hidden}]); without it, the built-in list.
// Flow categories (income, transfers, mortgage, partner) stay fixed, because the maths depends on them.
// config.catMap sends a built-in or older name to the category that replaced it, so imports and built-in rules follow renames.
const COLOURS = ['teal', 'orange', 'pink', 'blue', 'yellow', 'red', 'violet', 'grey'];
const defaultCats = () => SPEND_CATS.map((name) => ({ name, icon: CAT_LOOK[name][0], color: CAT_LOOK[name][1], ...(LUMPY_CATS.has(name) ? { oneOff: true } : {}) }));
const catList = () => (Array.isArray(S.config?.spendCats) && S.config.spendCats.length ? S.config.spendCats : defaultCats());
const spendCats = () => catList().map((x) => x.name);
const isSpend = (k) => catList().some((x) => x.name === k);
const allCats = () => [...spendCats(), ...FLOW_CATS];
function mapCat(k) { const m = S.config?.catMap || {}; for (let i = 0; i < 10 && m[k] && m[k] !== k; i++) k = m[k]; return k; }
// Categories whose spending counts as one-off by default (rego, council rates): a setting on each category.
// Older lists without it fall back to the built-in names.
const lumpyCats = () => new Set(catList().filter((x) => x.oneOff ?? LUMPY_CATS.has(x.name)).map((x) => x.name));
// Categories offered in a picker: the visible spending ones, then the flow ones. The current one always stays in the list.
function pickCats(cur) {
  const list = [...catList().filter((x) => !x.hidden).map((x) => x.name), ...FLOW_CATS.filter((k) => partnerOn() || !/Partner/.test(k))];
  if (cur && !list.includes(cur)) list.push(cur);
  return list;
}
function catLook(k) {
  const x = catList().find((c) => c.name === k);
  if (x) return [ICONS[x.icon] ? x.icon : 'dots', COLOURS.includes(x.color) ? x.color : 'grey'];
  return CAT_LOOK[k] || CAT_LOOK.Other;
}

// ---------- persistence ----------
// Paths keep the shape the app was written against: app/config, accounts/<id>, months/<YYYY-MM>, tx/<YYYY-MM>, holdings/<id>.
const storeFor = (path) => { const [col, id] = path.split('/'); return col === 'app' ? ['config', 'app'] : [col, id]; };
async function writeDoc(path, data) {
  const [st, key] = storeFor(path);
  try { setSave('Saving…'); await store.put(st, key, st === 'tx' ? clone(data.rows ?? data) : clone(data)); setSave('Saved on this device'); return true; }
  catch (e) { setSave('Not saved'); toast(e?.name === 'QuotaExceededError' ? 'Storage is full. Delete old imports to make room.' : "Couldn't save on this device. Try again."); return false; }
}
async function deleteDoc(path) { const [st, key] = storeFor(path); try { await store.del(st, key); } catch { toast("Couldn't delete that. Try again."); } }
const saveConfig = (patch) => { S.config = { ...(S.config || {}), ...patch }; render(); return writeDoc('app/config', S.config); };

// ---------- calculations ----------
const sortedMonths = () => Object.keys(S.months).sort();
function balanceFor(acct, m) {
  // latest known balance on or before month m
  const ms = sortedMonths().filter((x) => x <= m).reverse();
  for (const k of ms) { const b = S.months[k]?.balances?.[acct.id]; if (has(b)) return { v: Number(b), m: k }; }
  return null;
}
function netWorth(m) {
  let assets = 0, liab = 0, liquid = 0, missing = [];
  const by = {};
  for (const a of S.accounts) {
    const b = balanceFor(a, m); const share = (a.ownerPct ?? 100) / 100;
    if (!b) { missing.push(a.name); continue; }
    const v = b.v * share;
    if (LIAB.has(a.type)) liab += v; else assets += v;
    if (LIQUID.has(a.type)) liquid += v;
    by[a.type] = (by[a.type] || 0) + v;
  }
  return { nw: assets + liab, assets, liab, liquid, missing, by };
}
function flows(m) {
  const c = cfg(); const d = S.months[m] || {};
  const income = n(d.income), otherIn = n(d.otherIn), rent = n(d.rent), car = n(d.carLoan);
  const mortgageHalf = has(d.mortgagePaid) ? n(d.mortgagePaid) * c.mortgageShare : 0;
  const child = has(d.childSupport) ? n(d.childSupport) : 0;
  const spendCats = d.spend || {};
  const cardSpend = Object.values(spendCats).reduce((s, v) => s + n(v), 0);
  const shonnyOnCard = n(d.shonnyOnCard);
  const own = Math.max(0, cardSpend - shonnyOnCard);
  const lumpy = n(d.lumpy);
  const everyday = Math.max(0, own - lumpy);
  const inTotal = income + otherIn;
  const net = inTotal - rent - car - mortgageHalf - child - own;
  return { income, otherIn, rent, car, mortgageHalf, child, cardSpend, shonnyOnCard, own, lumpy, everyday, billFund: n(d.billFund), net, netExLumpy: net + lumpy, rate: inTotal ? net / inTotal : null, hasData: inTotal > 0 || cardSpend > 0 };
}
function payoff(balance, ratePct, payment) {
  const B = Math.abs(n(balance)), r = n(ratePct) / 100 / 12, P = n(payment);
  if (!B || !P) return null; if (!r) return { months: Math.ceil(B / P), interestMonth: 0 };
  if (P <= B * r) return { months: Infinity, interestMonth: B * r };
  return { months: Math.ceil(-Math.log(1 - (r * B) / P) / Math.log(1 + r)), interestMonth: B * r };
}

// ---------- CSV ----------
// Built-in names are passed through catMap, so a renamed or removed category's transactions go where the user moved them.
function classify(r, c) { const out = classifyRaw(r, c); return { ...out, cat: mapCat(out.cat) }; }
function classifyRaw(r, c) {
  const det = (r.desc || '').toUpperCase(); const type = (r.type || '').toUpperCase(); const amt = r.amt;
  for (const rule of c.rules || []) if (rule.match && det.includes(String(rule.match).toUpperCase())) return { cat: rule.cat };
  const loan = r.acct && loanAcctMap().get(r.acct);
  if (loan) return { cat: loan.type === 'mortgage' ? 'Mortgage' : 'Car loan' };
  if (partnerOn() && ((c.partnerCards || []).includes(r.acct) || (r.card && (c.partnerCards || []).includes(r.card)))) return { cat: "Partner's card" };
  if (type.includes('CREDIT CARD PAYMENT') || type.includes('CASH ADVANCE')) return { cat: 'Transfer' };
  if (type === 'FEES' || type.includes('INTEREST')) return { cat: 'Interest & fees' };
  if (type.includes('SALARY') || det.includes('SALARY')) return { cat: 'Income' };
  if (/FIXED REPAYMENT|VARIABLE REPAYMENT|HOME LOAN/.test(det)) return { cat: 'Mortgage' };
  if (/CAR LOAN/.test(det)) return { cat: 'Car loan' };
  if (/CHILD SUPPORT/.test(det)) return { cat: 'Child support' };
  if (amt > 0 && partnerOn() && (c.partnerNames || []).some((p) => det.includes(p.toUpperCase()))) return { cat: det.includes('MORTGAGE') ? 'Partner mortgage share' : 'Partner other' };
  if (amt < 0 && (c.rentPayees || []).some((p) => det.includes(p.toUpperCase()))) return { cat: 'Rent' };
  if (/LINKED ACC|INTERNET PAYMENT|INTERNAL/.test(det) || r.nabCat === 'Internal transfers') return { cat: 'Transfer' };
  if (amt > 0) return { cat: 'Money in' };
  if (/COUNCIL/.test(det) && Math.abs(amt) > 100) return { cat: 'Council rates' };
  // Built-in merchant rules. These kinds were always checked before the bank's own category, so they still are.
  const seed = seedCategory(det + ' ' + (r.merchant || ''));
  if (['Rego', 'Personal care', 'Services', 'Other'].includes(seed)) return { cat: seed };
  return { cat: NAB_MAP[r.nabCat] || seed || 'Other' };
}
// Transactions on a home loan or other loan account: repayments come in as credits, interest is charged as a debit.
// They mirror money already counted elsewhere (or paid by someone else), so they never count as income or spending.
function loanAcctMap() { const m = new Map(); for (const a of S.accounts) if (a.type === 'mortgage' || a.type === 'loan') for (const k of acctKeys(a)) if (!m.has(k)) m.set(k, a); return m; }
const isInterest = (t) => /INTEREST/i.test((t.desc || '') + ' ' + (t.type || ''));
function isLumpy(t, lc = lumpyCats(), sc = null) { return t.lumpy ?? (lc.has(t.cat) || ((sc ? sc.has(t.cat) : isSpend(t.cat)) && -t.amt >= 400)); }
function summarise(rows) {
  const s = { income: 0, otherIn: 0, rent: 0, carLoan: 0, mortgagePaid: 0, childSupport: 0, shonnyMortgage: 0, shonnyOther: 0, shonnyCard: 0, tagged: 0, spend: {}, lumpy: 0 };
  const sc = new Set(spendCats()), lc = lumpyCats(), lk = loanAcctMap(); const fund = billWords(); s.billFund = 0;
  const loanSide = { mortgage: 0, loan: 0, interest: 0, any: { mortgage: false, loan: false } };
  for (const t of rows) {
    const v = t.amt; const c = t.cat;
    const la = t.acct && lk.get(t.acct);
    if (la) { loanSide.any[la.type] = true; if (v > 0) loanSide[la.type] += v; else if (la.type === 'mortgage' && isInterest(t)) loanSide.interest -= v; continue; }
    if (c === 'Income') s.income += v; else if (c === 'Money in') s.otherIn += v;
    else if (c === 'Rent') s.rent -= v; else if (c === 'Car loan') s.carLoan -= v; else if (c === 'Mortgage') s.mortgagePaid -= v; else if (c === 'Child support') s.childSupport -= v;
    else if (c === 'Partner mortgage share') s.shonnyMortgage += v; else if (c === 'Partner other') s.shonnyOther += v;
    else if (c === "Partner's card") s.shonnyCard -= v;
    // A purchase marked as the partner's counts with their card, not in your spending.
    else if (sc.has(c) && t.partner) { s.shonnyCard -= v; s.tagged -= v; }
    else if (sc.has(c)) {
      // A split purchase (t.split: the partner's share, 0.5 for half) counts only your share in your spending; theirs goes
      // with their card, like a purchase marked as theirs.
      const theirs = n(t.split) > 0 && n(t.split) < 1 ? r2(v * n(t.split)) : 0, mine = v - theirs;
      if (theirs) { s.shonnyCard -= theirs; s.tagged -= theirs; }
      // A payment for a bill you save for comes out of the money set aside, so it counts as a one-off unless you say otherwise.
      const forBill = v < 0 && fund.some((w) => matches(t, w)); if (forBill) s.billFund -= mine;
      s.spend[c] = (s.spend[c] || 0) - mine; if (t.lumpy !== undefined ? t.lumpy : forBill || isLumpy(t, lc, sc)) s.lumpy -= mine;
    }
  }
  for (const k of Object.keys(s.spend)) s.spend[k] = Math.round(s.spend[k] * 100) / 100;
  // A repayment can show on both sides: leaving your account and arriving in the loan account. Counting both would cancel
  // them out, so take the larger side. The loan side also catches repayments from accounts that aren't imported; the
  // paying side catches loans whose own transactions aren't imported (one split of two, say).
  if (loanSide.any.mortgage) { s.mortgagePaid = Math.max(s.mortgagePaid, loanSide.mortgage); s.mortgageInterest = loanSide.interest; }
  if (loanSide.any.loan) s.carLoan = Math.max(s.carLoan, loanSide.loan);
  return s;
}
function balancesFromRows(rows, dates = {}) {
  const out = {};
  for (const a of S.accounts) {
    const keys = (a.match || '').split(/[,\s]+/).filter(Boolean); if (!keys.length) continue;
    const mine = rows.filter((t) => keys.includes(t.acct) && t.bal != null);
    if (!mine.length) continue;
    const maxD = mine.reduce((m, t) => (t.date > m ? t.date : m), '');
    const t = mine.find((x) => x.date === maxD);
    out[a.id] = t.bal; dates[a.id] = maxD;
  }
  return out;
}
async function applySummary(m, withBalances) {
  const rows = S.tx[m] || []; const s = summarise(rows); const c = cfg();
  const prev = S.months[m] || {};
  const half = s.mortgagePaid * c.mortgageShare;
  // Partner's share of your remaining card spending: what their transfers cover beyond the mortgage share and their card.
  // Purchases marked as theirs are already out of your spending and in their card total, so the transfers cover those first.
  const shonnyOnCard = Math.max(0, s.shonnyMortgage - half - s.shonnyCard);
  const patch = { income: r2(s.income), otherIn: r2(s.otherIn), rent: r2(s.rent), carLoan: r2(s.carLoan), mortgagePaid: r2(s.mortgagePaid), shonnyMortgage: r2(s.shonnyMortgage), shonnyCard: r2(s.shonnyCard), shonnyTagged: r2(s.tagged), shonnyOnCard: r2(shonnyOnCard), mortgageInterest: s.mortgageInterest == null ? null : r2(s.mortgageInterest), billFund: r2(s.billFund), sumV: 3, spend: s.spend, lumpy: r2(s.lumpy), txCount: rows.length, source: 'csv' };
  if (s.childSupport) patch.childSupport = r2(s.childSupport);
  if (withBalances) { const dates = {}; patch.balances = { ...(prev.balances || {}), ...balancesFromRows(rows, dates) }; patch.balDates = { ...(prev.balDates || {}), ...dates }; }
  S.months[m] = { ...prev, ...patch };
  await writeDoc('months/' + m, S.months[m]);
}
const r2 = (v) => Math.round(v * 100) / 100;
// Older data names the partner categories after the person ("Shonny's card", "Shonny mortgage share", "Shonny other").
// Map them to the stored keys the app uses; the display name comes from Settings.
const LEGACY_CATS = [[/^.+['’]s card$/i, "Partner's card"], [/^.+ mortgage share$/i, 'Partner mortgage share'], [/^.+ other$/i, 'Partner other']];
function fixCat(cat) { if (!cat || allCats().includes(cat)) return cat; const moved = mapCat(cat); if (moved !== cat) return moved; for (const [re, key] of LEGACY_CATS) if (re.test(cat)) return key; return cat; }
function fixRows(rows) { let changed = false; for (const t of rows) { const c = fixCat(t.cat); if (c !== t.cat) { t.cat = c; changed = true; } } return changed; }
async function loadTx(m) {
  if (S.tx[m]) return S.tx[m];
  try { const rows = await store.get('tx', m); S.tx[m] = Array.isArray(rows) ? rows : []; } catch { return []; }
  if (fixRows(S.tx[m])) await writeDoc('tx/' + m, { rows: S.tx[m] });
  return S.tx[m];
}

// ---------- account list PDF ----------
let pdfLibP;
function loadPdfJs() {
  if (pdfLibP) return pdfLibP;
  const base = new URL('../vendor/pdfjs/', import.meta.url).href;
  const add = (src) => new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = () => rej(new Error('load')); document.head.append(sc); });
  pdfLibP = (async () => { await add(base + 'pdf.min.js'); const lib = window.pdfjsLib || window['pdfjs-dist/build/pdf']; lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js'; return lib; })();
  pdfLibP.catch(() => { pdfLibP = null; });
  return pdfLibP;
}
async function pdfLines(file) {
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const lines = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p); const tc = await page.getTextContent(); const rows = new Map();
    for (const it of tc.items) { if (!it.str || !it.str.trim()) continue; const y = Math.round(it.transform[5] / 2) * 2; if (!rows.has(y)) rows.set(y, []); rows.get(y).push({ x: it.transform[4], s: it.str }); }
    [...rows.entries()].sort((a, b) => b[0] - a[0]).forEach(([, its]) => lines.push(its.sort((a, b) => a.x - b.x).map((i) => i.s).join(' ').replace(/\s+/g, ' ').trim()));
  }
  return lines;
}
function parseAccountList(lines) {
  const found = []; let date = null; let buf = [];
  const amtRe = /([+\-−])?\s?\$\s?([\d,]+\.\d{2})/g;
  const amounts = (t) => [...t.matchAll(amtRe)].map((m) => (m[1] === '-' || m[1] === '−' ? -1 : 1) * n(m[2]));
  for (const ln of lines) {
    const dm = ln.match(/(\d{2})\/(\d{2})\/(\d{4})\s+\d{1,2}:\d{2}/); if (dm) date = `${dm[3]}-${dm[2]}-${dm[1]}`;
    const idm = ln.match(/Acc:\s*(\d+)|Card ending\s*(\d{4})|Loan number:\s*([A-Z0-9]+)/i);
    if (!idm) { buf.push(ln); continue; }
    const block = [...buf, ln]; buf = [];
    const id = (idm[1] || idm[2] || idm[3] || '').slice(-4);
    const amts = block.flatMap(amounts); if (!amts.length) continue;
    const names = block.map((t) => t.replace(amtRe, '').replace(/BSB:.*$|Card ending.*$|Loan number:.*$/i, '').replace(/\b(Available|Current|Internet Banking|Accounts)\b/g, '').replace(/[+\-−]/g, '').trim()).filter((t) => /[A-Za-z]{2}/.test(t));
    const name = names[names.length - 1] || 'Account …' + id;
    const kind = /card ending/i.test(ln) ? 'card' : /home loan|mortgage/i.test(name) ? 'mortgage' : /loan/i.test(name) || /Loan number/i.test(ln) ? 'loan' : /offset/i.test(name) ? 'offset' : 'cash';
    found.push({ id, name, bal: amts[amts.length - 1], kind });
  }
  return { found, date };
}
async function importAccountPdf(file) {
  let parsed;
  try { toast('Reading account list…'); parsed = parseAccountList(await pdfLines(file)); }
  catch { toast("Couldn't read that PDF. Use the Accounts list PDF from NAB internet banking."); return; }
  if (!parsed.found.length) { toast('No account balances found in that PDF.'); return; }
  const month = parsed.date ? parsed.date.slice(0, 7) : S.month;
  const guess = (f) => S.accounts.find((a) => (a.match || '').split(/[,\s]+/).includes(f.id)) || S.accounts.find((a) => a.type === f.kind && !(a.match || '').trim() && f.kind !== 'cash');
  const body = el('div', { class: 'card' });
  body.append(el('p', { class: 'cap muted', text: `Dated ${parsed.date ? new Date(parsed.date + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) : 'unknown'}. Balances go into ${mLabel(month, true)}. Check each one is linked to the right account.` }));
  const picks = parsed.found.map((f, i) => {
    const g = guess(f); const sel = el('select', { class: 'month-pick', id: 'pdf-' + i, 'aria-label': 'Link ' + f.name }, el('option', { value: '' }, 'Skip'), el('option', { value: '__new' }, 'Add as new account'), S.accounts.map((a) => el('option', { value: a.id, selected: g && g.id === a.id }, a.name)));
    if (!g) sel.value = '__new';
    body.append(el('div', { class: 'field' }, el('label', { for: 'pdf-' + i }, f.name, el('small', { text: `…${f.id} · ${$2(f.bal)}` })), sel));
    return { f, sel };
  });
  sheet('Balances from the account list', body, async () => {
    if (S.month !== month) { S.month = month; fillMonthPick(); }
    if (S.view !== 'checkin') go('checkin');
    renderCheckin(true); const bal = S.draft.d.balances; let count = 0;
    for (const { f, sel } of picks) {
      let id = sel.value; if (!id) continue;
      if (id === '__new') { const a = { id: 'a' + Date.now().toString(36) + count, name: f.name, type: f.kind, ownerPct: f.kind === 'mortgage' ? n(cfg().mortgageShare) * 100 : 100, match: f.id, order: S.accounts.length }; S.accounts.push(a); await writeDoc('accounts/' + a.id, a); id = a.id; }
      else { const a = S.accounts.find((x) => x.id === id); const keys = (a.match || '').split(/[,\s]+/).filter(Boolean); if (!keys.includes(f.id)) { a.match = [...keys, f.id].join(','); await writeDoc('accounts/' + a.id, { ...a }); } }
      bal[id] = f.bal; count++;
    }
    S.draft.dirty = true; renderCheckin(); toast(`${count} balances filled in. Check them, then tap Save month.`);
  }, 'Fill in balances');
}

// ---------- charts ----------
function lineChart(host, pts, opts = {}) {
  host.replaceChildren();
  if (!pts.length) { host.append(el('p', { class: 'cap muted', text: opts.empty || 'Nothing to chart yet.' })); return; }
  const W = Math.max(280, host.clientWidth || 320), H = 170, pad = { l: 8, r: 8, t: 22, b: 22 };
  const vals = pts.map((p) => p.v); let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= Math.abs(lo) * 0.1 || 1; hi += Math.abs(hi) * 0.1 || 1; }
  const span = hi - lo; lo -= span * 0.15; hi += span * 0.15;
  const x = (i) => pts.length === 1 ? W / 2 : pad.l + 24 + (i * (W - pad.l - pad.r - 48)) / (pts.length - 1);
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - (v - lo) / (hi - lo));
  const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', opts.label || 'Chart');
  const mk = (t, a) => { const e = document.createElementNS(ns, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); svg.append(e); return e; };
  for (let g = 0; g <= 2; g++) { const yy = pad.t + (g * (H - pad.t - pad.b)) / 2; mk('line', { x1: 0, x2: W, y1: yy, y2: yy, stroke: 'var(--line)', 'stroke-width': 1 }); }
  if (pts.length > 1) {
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
    const gid = 'g' + Math.random().toString(36).slice(2, 8); const defs = mk('defs', {}); const lg = document.createElementNS(ns, 'linearGradient'); lg.setAttribute('id', gid); lg.setAttribute('x1', 0); lg.setAttribute('y1', 0); lg.setAttribute('x2', 0); lg.setAttribute('y2', 1);
    for (const [o, op] of [[0, 0.35], [1, 0]]) { const st = document.createElementNS(ns, 'stop'); st.setAttribute('offset', o); st.setAttribute('stop-color', 'var(--accent)'); st.setAttribute('stop-opacity', op); lg.append(st); } defs.append(lg);
    mk('path', { d: d + `L${x(pts.length - 1)},${H - pad.b}L${x(0)},${H - pad.b}Z`, fill: `url(#${gid})` });
    mk('path', { d, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, class: 'draw' });
  }
  pts.forEach((p, i) => { mk('circle', { cx: x(i), cy: y(p.v), r: i === pts.length - 1 ? 4.5 : 2.5, fill: 'var(--accent)' }); });
  const step = Math.ceil(pts.length / 6);
  pts.forEach((p, i) => { if (showLabel(i, pts.length, step)) { const t = mk('text', { x: x(i), y: H - 6, 'text-anchor': 'middle' }); t.textContent = mLabel(p.m); } });
  const lastI = pts.length - 1; const lt = mk('text', { x: Math.min(W - 4, Math.max(4, x(lastI))), y: y(pts[lastI].v) - 10, 'text-anchor': pts.length === 1 ? 'middle' : 'end' }); lt.textContent = $k(pts[lastI].v); lt.style.fill = 'var(--fg)';
  // Drag along the chart to read any point.
  if (pts.length > 1) {
    const g = mk('g', { class: 'scrub', visibility: 'hidden' }); const add = (t, a) => { const e = document.createElementNS(ns, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); g.append(e); return e; };
    const vl = add('line', { y1: pad.t - 6, y2: H - pad.b, stroke: 'var(--muted)', 'stroke-width': 1, 'stroke-dasharray': '3 4' });
    const dot = add('circle', { r: 6, fill: 'var(--surface)', stroke: 'var(--accent)', 'stroke-width': 3 });
    const box = add('rect', { rx: 8, height: 22, fill: 'var(--fg)' }); const tx = add('text', { 'text-anchor': 'middle', class: 'tip' });
    let cur = -1;
    const show = (clientX) => {
      const r = svg.getBoundingClientRect(); const px = ((clientX - r.left) / r.width) * W;
      let i = 0; for (let k = 1; k < pts.length; k++) if (Math.abs(x(k) - px) < Math.abs(x(i) - px)) i = k;
      if (i !== cur) { cur = i; buzz(4); }
      const cx = x(i), cy = y(pts[i].v); vl.setAttribute('x1', cx); vl.setAttribute('x2', cx); dot.setAttribute('cx', cx); dot.setAttribute('cy', cy);
      tx.textContent = `${mLabel(pts[i].m)} · ${$k(pts[i].v)}`; const w = tx.textContent.length * 6.4 + 16; const bx = Math.max(0, Math.min(W - w, cx - w / 2));
      box.setAttribute('x', bx); box.setAttribute('width', w); box.setAttribute('y', 0); tx.setAttribute('x', bx + w / 2); tx.setAttribute('y', 15);
      g.setAttribute('visibility', 'visible'); lt.setAttribute('visibility', 'hidden');
    };
    const hide = () => { g.setAttribute('visibility', 'hidden'); lt.setAttribute('visibility', 'visible'); cur = -1; };
    svg.style.touchAction = 'pan-y';
    svg.addEventListener('contextmenu', (e) => e.preventDefault()); // no long-press menu while scrubbing
    svg.addEventListener('pointerdown', (e) => { svg.setPointerCapture?.(e.pointerId); show(e.clientX); });
    svg.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) show(e.clientX); });
    svg.addEventListener('pointerup', hide); svg.addEventListener('pointercancel', hide); svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
  }
  host.append(svg);
}
// Month labels every `step` points plus the last one; drop a regular label that would crowd the last.
const showLabel = (i, len, step) => i === len - 1 || (i % step === 0 && len - 1 - i >= Math.max(1, Math.ceil(step * 0.6)));
function barChart(host, pts, opts = {}) {
  host.replaceChildren();
  if (!pts.length) { host.append(el('p', { class: 'cap muted', text: opts.empty || 'Nothing to chart yet.' })); return; }
  const vals = pts.map((p) => p.v); const hi = Math.max(0, ...vals), lo = Math.min(0, ...vals); const span = (hi - lo) || 1;
  // Value labels sit above gains and below losses, so leave room for a label row under the bars when there's a loss.
  const W = Math.max(280, host.clientWidth || 320), pad = { t: 20, b: lo < 0 ? 38 : 22 }, H = 160 + (lo < 0 ? 16 : 0);
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - (v - lo) / span);
  const bw = Math.min(34, (W - 16) / pts.length * 0.6); const x = (i) => 8 + ((i + 0.5) * (W - 16)) / pts.length;
  const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', opts.label || 'Chart');
  const mk = (t, a) => { const e = document.createElementNS(ns, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); svg.append(e); return e; };
  mk('line', { x1: 0, x2: W, y1: y(0), y2: y(0), stroke: 'var(--line)', 'stroke-width': 1 });
  const step = Math.ceil(pts.length / 6);
  pts.forEach((p, i) => {
    const top = y(Math.max(0, p.v)), h = Math.max(1.5, Math.abs(y(p.v) - y(0)));
    mk('rect', { x: x(i) - bw / 2, y: top, width: bw, height: h, rx: 3, fill: p.v >= 0 ? 'var(--good)' : 'var(--bad)', opacity: 0.85, class: 'grow ' + (p.v >= 0 ? 'up' : 'down'), style: `animation-delay:${i * 40}ms` });
    const vt = mk('text', { x: x(i), y: p.v >= 0 ? top - 5 : top + h + 12, 'text-anchor': 'middle' }); vt.textContent = $k(p.v);
    if (showLabel(i, pts.length, step)) { const t = mk('text', { x: x(i), y: H - 5, 'text-anchor': 'middle' }); t.textContent = mLabel(p.m); }
  });
  host.append(svg);
}

// ---------- sheet (modal) ----------
function sheet(title, body, onSave, saveLabel = 'Save') {
  const bg = el('div', { class: 'sheet-bg', onclick: (e) => { if (e.target === bg) close(); } });
  let closing = false;
  const close = () => { if (closing) return; closing = true; if (calm()) { bg.remove(); return; } bg.classList.remove('open'); s.style.transform = ''; setTimeout(() => bg.remove(), 260); };
  const s = el('div', { class: 'sheet', role: 'dialog', 'aria-label': title },
    el('div', { class: 'grab', 'aria-hidden': 'true' }),
    el('div', { class: 'row' }, el('h2', { text: title }), el('button', { class: 'btn small', type: 'button', onclick: close, text: 'Close' })),
    body,
    onSave ? el('div', { class: 'btns' }, el('button', { class: 'btn primary', type: 'button', text: saveLabel, onclick: async () => { if ((await onSave()) !== false) close(); } })) : null);
  bg.append(s); document.body.append(bg);
  requestAnimationFrame(() => requestAnimationFrame(() => bg.classList.add('open')));
  // Drag down from the top of the sheet to close it.
  let y0 = null, dy = 0, t0 = 0;
  s.addEventListener('touchstart', (e) => { if (s.scrollTop > 0 || e.target.closest('input,select,textarea,button')) { y0 = null; return; } y0 = e.touches[0].clientY; dy = 0; t0 = Date.now(); }, { passive: true });
  s.addEventListener('touchmove', (e) => { if (y0 == null) return; dy = e.touches[0].clientY - y0; if (dy > 0 && s.scrollTop <= 0) { s.style.transition = 'none'; s.style.transform = `translateY(${dy}px)`; } }, { passive: true });
  s.addEventListener('touchend', () => { if (y0 == null) return; s.style.transition = ''; const fast = dy > 40 && Date.now() - t0 < 250; if (dy > 110 || fast) close(); else s.style.transform = ''; y0 = null; });
  if (onSave) setTimeout(() => s.querySelector('input,select,textarea')?.focus(), 300);
  return close;
}
const moneyInput = (id, val, label) => el('div', { class: 'money' }, el('input', { id, type: 'text', inputmode: 'decimal', value: has(val) ? String(Number(val) !== 0 && Math.abs(Number(val)) < 1 ? +Number(val).toPrecision(4) : r2(Number(val))) : '', 'aria-label': label, placeholder: '0' }));
const fieldRow = (labelTxt, sub, control, forId) => el('div', { class: 'field' }, el('label', { for: forId }, labelTxt, sub ? el('small', { text: sub }) : null), control);

function accountSheet(acct) {
  const a = acct ? { ...acct } : { id: 'a' + Date.now().toString(36), name: '', type: 'cash', ownerPct: 100, order: S.accounts.length };
  const typeSel = el('select', { id: 'f-type', class: 'month-pick' }, Object.entries(TYPES).map(([k, v]) => el('option', { value: k, selected: k === a.type }, v)));
  // Extra details for loans, used by the what-if screen and the house ledger.
  const hist = sortHistory(a.rateHistory).map((x) => ({ ...x })); const histBox = el('div', {});
  const drawHist = () => histBox.replaceChildren(...hist.map((x) => el('div', { class: 'field' }, el('input', { class: 'plain', type: 'date', value: x.date, 'aria-label': 'Date the rate changed', oninput: (e) => { x.date = e.target.value; } }), el('input', { class: 'plain', inputmode: 'decimal', value: x.rate, placeholder: '% a year', 'aria-label': 'Rate from that date', oninput: (e) => { x.rate = n(e.target.value); } }))),
    el('button', { class: 'btn small', type: 'button', text: 'Add a rate change', onclick: () => { hist.push({ date: new Date().toISOString().slice(0, 10), rate: n($('#f-rate').value) || '' }); drawHist(); } }));
  drawHist();
  const isLoan = (t) => t === 'mortgage' || t === 'loan';
  const loanBox = el('div', { id: 'f-loanbox', hidden: !isLoan(a.type) },
    fieldRow('Rate type', null, el('select', { id: 'f-rtype', class: 'month-pick' }, [['variable', 'Variable'], ['fixed', 'Fixed']].map(([v, l]) => el('option', { value: v, selected: (a.rateType || 'variable') === v }, l))), 'f-rtype'),
    fieldRow('Fixed until', 'If fixed', el('input', { id: 'f-fixed', class: 'plain', type: 'month', value: a.fixedUntil || '' }), 'f-fixed'),
    fieldRow('Linked offset', 'Its balance cuts the interest', el('select', { id: 'f-offset', class: 'month-pick' }, el('option', { value: '' }, 'None'), S.accounts.filter((x) => x.type === 'offset').map((x) => el('option', { value: x.id, selected: a.offsetId === x.id }, x.name))), 'f-offset'),
    el('h3', { text: 'Rate history', style: 'margin-top:8px' }), el('p', { class: 'cap muted', text: 'Each date the rate changed and the new rate. Start with the rate the loan began on.' }), histBox);
  typeSel.addEventListener('change', () => { loanBox.hidden = !isLoan(typeSel.value); });
  const body = el('div', { class: 'card' },
    fieldRow('Name', null, el('input', { id: 'f-name', class: 'plain', value: a.name, placeholder: 'e.g. Offset account' }), 'f-name'),
    fieldRow('Type', null, typeSel, 'f-type'),
    fieldRow('Your share', 'Percent you own', el('input', { id: 'f-own', class: 'plain', inputmode: 'decimal', value: a.ownerPct ?? 100 }), 'f-own'),
    fieldRow('Account number', 'Filled in from your bank files', el('input', { id: 'f-number', class: 'plain', value: a.number || '', inputmode: 'numeric', autocomplete: 'off' }), 'f-number'),
    fieldRow('Match CSV account', 'Last 4 digits, comma separated', el('input', { id: 'f-match', class: 'plain', value: a.match || '', inputmode: 'numeric' }), 'f-match'),
    fieldRow('Interest rate', '% a year, for loans', el('input', { id: 'f-rate', class: 'plain', inputmode: 'decimal', value: a.rate ?? '' }), 'f-rate'),
    fieldRow('Repayment', 'Per month', moneyInput('f-pay', a.repayment, 'Repayment'), 'f-pay'),
    loanBox,
    fieldRow('Note', null, el('input', { id: 'f-note', class: 'plain', value: a.note || '' }), 'f-note'),
    acct ? el('button', { class: 'btn small', type: 'button', text: 'Remove this account', onclick: async (e) => {
      const b = e.currentTarget; if (b.dataset.armed) { await deleteDoc('accounts/' + a.id); S.accounts = S.accounts.filter((x) => x.id !== a.id); render(); $('.sheet-bg')?.remove(); toast('Removed'); }
      else { b.dataset.armed = '1'; b.textContent = 'Tap again to remove'; } } }) : null);
  sheet(acct ? 'Edit account' : 'Add account or loan', body, async () => {
    const name = $('#f-name').value.trim(); if (!name) { toast('Give it a name'); return false; }
    Object.assign(a, { name, type: $('#f-type').value, ownerPct: Math.max(0, Math.min(100, n($('#f-own').value) || 0)), match: $('#f-match').value.trim(), number: $('#f-number').value.trim(), rate: $('#f-rate').value ? n($('#f-rate').value) : null, repayment: $('#f-pay').value ? n($('#f-pay').value) : null, note: $('#f-note').value.trim() });
    if (isLoan(a.type)) Object.assign(a, { rateType: $('#f-rtype').value, fixedUntil: $('#f-fixed').value || null, offsetId: $('#f-offset').value || null, rateHistory: sortHistory(hist) });
    const i = S.accounts.findIndex((x) => x.id === a.id); if (i >= 0) S.accounts[i] = a; else S.accounts.push(a);
    render(); await writeDoc('accounts/' + a.id, a); toast('Saved');
  });
}

// ---------- views ----------
function renderHome() {
  renderFirstRun($('#h-first')); renderBackupNudge($('#h-nudge'));
  const m = S.month; const ms = sortedMonths();
  const cur = netWorth(m); const prevM = ms.filter((x) => x < m).pop(); const prev = prevM ? netWorth(prevM) : null;
  if (S.accounts.length) countTo($('#h-nw'), cur.nw, $0); else $('#h-nw').textContent = '—';
  const d = $('#h-nwd'); d.replaceChildren();
  if (prev && S.accounts.length) { const ch = cur.nw - prev.nw; d.append(el('span', { class: 'delta ' + (ch >= 0 ? 'pos' : 'neg'), text: `${sgn(ch)} since ${mLabel(prevM)}` })); }
  else d.append(S.accounts.length ? `At end of ${mLabel(m, true)}` : 'Add your accounts in Wealth to see this.');
  if (cur.missing.length) d.append(el('span', { class: 'muted', text: ` · no balance yet for ${cur.missing.length} account${cur.missing.length > 1 ? 's' : ''}` }));

  const f = flows(m); const c = cfg();
  renderSafe($('#h-safe'), false);
  const stats = $('#h-stats'); stats.replaceChildren();
  const stat = (l, v, cls, sub, subCls) => el('div', { class: 'stat' }, el('span', { class: 'l', text: l }), el('span', { class: 'v ' + (cls || ''), text: v }), sub ? el('span', { class: 'd ' + (subCls || 'muted'), text: sub }) : null);
  const ess = n(c.fixed.rent) + n(c.fixed.carLoan) + n(c.childSupport) + (f.mortgageHalf || 0) + n(c.everydayTarget);
  stats.append(
    stat('Cash flow', f.hasData ? $0(f.net) : '—', f.net >= 0 ? 'pos' : 'neg', f.hasData ? `${$0(f.netExLumpy)} excl. one-offs` : 'Import or key in this month'),
    el('div', { class: 'stat ring' }, ringSvg(f.rate), el('div', {}, el('span', { class: 'l', text: 'Savings rate' }), el('span', { class: 'v ' + (f.rate == null ? '' : f.rate >= 0 ? 'pos' : 'neg'), text: f.rate == null ? '—' : pct(f.rate) }), el('span', { class: 'd muted', text: 'Of money in' }))),
    stat('Everyday spending', f.hasData ? $0(f.everyday) : '—', f.everyday <= c.everydayTarget ? 'pos' : 'neg', `Target ${$0(c.everydayTarget)}`),
    stat('Emergency cover', cur.liquid > 0 && ess ? (cur.liquid / ess).toFixed(1) + ' months' : '—', '', `Your cash ${$k(cur.liquid)}`)
  );
  const nwPts = ms.filter((x) => S.months[x]?.balances && Object.keys(S.months[x].balances).length).map((x) => ({ m: x, v: netWorth(x).nw }));
  lineChart($('#h-nwchart'), nwPts, { label: 'Net worth by month', empty: 'Save a check-in to start the chart.' });
  barChart($('#h-cfchart'), ms.filter((x) => flows(x).hasData).map((x) => ({ m: x, v: flows(x).net })), { label: 'Cash flow by month', empty: 'Import a month of transactions to start.' });

  renderHomeAccounts();
  const todo = $('#h-todo'); todo.replaceChildren(el('h2', { text: `${mLabel(m, true)} checklist` }));
  const md = S.months[m] || {};
  const item = (done, txt, tab) => el('div', { class: 'row', style: 'padding-block:8px;border-top:1px solid var(--line)' }, el('span', {}, el('span', { class: done ? 'pos' : 'muted', text: done ? '✓ ' : '○ ' }), txt), done ? null : el('button', { class: 'btn small', type: 'button', text: 'Go', onclick: () => go(tab) }));
  const balCount = Object.keys(md.balances || {}).length;
  todo.append(
    item(md.txCount > 0, md.txCount ? `${md.txCount} transactions imported` : 'Import the month\'s CSVs', 'spend'),
    item(balCount >= S.accounts.length && S.accounts.length > 0, `Balances keyed in (${balCount} of ${S.accounts.length})`, 'checkin'),
    item(f.cardSpend > 0 && f.everyday <= c.everydayTarget, f.cardSpend > 0 ? (f.everyday <= c.everydayTarget ? 'Everyday spending on target' : `Everyday spending ${$0(f.everyday - c.everydayTarget)} over target`) : 'Check spending against targets', 'budget'));
  if (md.notes) todo.append(el('p', { class: 'cap muted', text: md.notes }));
}

// Everyday accounts (cash, offset, cards) with their latest balance, whichever month it's from, number and date.
// Numbers show only their last 4 digits until "Show numbers" is tapped.
let showAcctNos = false;
function renderHomeAccounts() {
  const box = $('#h-accts'); const list = S.accounts.filter((a) => ['cash', 'offset', 'card'].includes(a.type)).sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  if (!list.length) { box.hidden = true; return; } box.hidden = false;
  const hasNos = list.some((a) => a.number);
  box.replaceChildren(el('div', { class: 'row' }, el('h2', { text: 'Accounts' }), hasNos ? el('button', { class: 'linkbtn cap', type: 'button', 'aria-pressed': String(showAcctNos), text: showAcctNos ? 'Hide numbers' : 'Show numbers', onclick: () => { showAcctNos = !showAcctNos; renderHomeAccounts(); } }) : el('span', { class: 'cap muted', text: 'latest balances' })));
  // A balance from a bank file is as of its newest transaction; one keyed in is as of the month's last day.
  const asOf = (a, b) => { const [y, mo] = b.m.split('-').map(Number); const d = S.months[b.m]?.balDates?.[a.id]; return (d ? new Date(d + 'T00:00:00') : new Date(y, mo, 0)).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }); };
  const shown = (no) => (showAcctNos ? no : '•••• ' + (no.replace(/\D/g, '').slice(-4)));
  box.append(el('div', { class: 'list' }, list.map((a) => {
    const b = balanceFor(a, '9999-12');
    const sub = [TYPES[a.type] || '', a.number ? shown(a.number) : '', b ? 'as of ' + asOf(a, b) : 'no balance yet'].filter(Boolean).join(' · ');
    return el('div', { class: 'row', style: 'padding-block:8px;border-top:1px solid var(--line)' }, el('span', {}, el('span', { text: a.name, style: 'display:block' }), el('span', { class: 'cap muted', text: sub })), el('span', { class: 'num ' + (b && b.v < 0 ? 'neg' : ''), text: b ? $2(b.v) : '—' }));
  })));
}

function renderCheckin(force) {
  const m = S.month; $('#c-title').textContent = mLabel(m, true);
  if (!S.draft || S.draft.m !== m || force) S.draft = { m, d: clone(S.months[m] || {}) };
  const d = S.draft.d; d.balances ||= {};
  const bal = $('#c-bal'); bal.replaceChildren();
  if (!S.accounts.length) bal.append(el('div', { class: 'empty' }, el('p', { text: 'No accounts yet. Add your bank accounts, card, super, property and loans.' })));
  const groups = [['Cash and cards', ['cash','offset','card']], ['Investments and super', ['invest','super']], ['Property and vehicles', ['property','vehicle','other']], ['Loans', ['mortgage','loan']]];
  for (const [gname, types] of groups) {
    const accts = S.accounts.filter((a) => types.includes(a.type)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)); if (!accts.length) continue;
    bal.append(el('h3', { text: gname, style: 'margin-top:8px' }));
    for (const a of accts) {
      const last = balanceFor(a, mAdd(m, -1)); const id = 'b-' + a.id;
      const inp = moneyInput(id, d.balances[a.id], a.name);
      inp.querySelector('input').addEventListener('input', (e) => { S.draft.dirty = true; const v = e.target.value.trim(); if (v === '') delete d.balances[a.id]; else d.balances[a.id] = n(v) * (LIAB.has(a.type) && n(v) > 0 ? -1 : 1); if (d.balDates) delete d.balDates[a.id]; renderCheckinResult(); });
      const sub = [a.ownerPct !== 100 ? `Your share ${a.ownerPct}%` : null, last ? `Last: ${$0(last.v)} (${mLabel(last.m)})` : null, LIAB.has(a.type) ? 'owing' : null].filter(Boolean).join(' · ');
      bal.append(fieldRow(a.name, sub, inp, id));
    }
  }
  const flow = $('#c-flow'); flow.replaceChildren();
  const F = [['income', 'Pay received', 'After tax'], ['otherIn', 'Other money in', 'Reimbursements, sales, gifts'], ['rent', 'Rent paid', null], ['carLoan', 'Car loan repayments', null], ['mortgagePaid', 'Mortgage repayments, total', `Your share ${pct(cfg().mortgageShare)}`], ['childSupport', 'Child support', null], ...(partnerOn() ? [['shonnyCard', pLabel("Partner's card"), 'Not counted as yours'], ['shonnyOnCard', pLabel("Partner's share on your card"), 'Taken off your spending']] : []), ['lumpy', 'One-off and yearly bills', 'Within your card spending']];
  for (const [k, l, s] of F) { const id = 'f-' + k; const inp = moneyInput(id, d[k], l); inp.querySelector('input').addEventListener('input', (e) => { S.draft.dirty = true; d[k] = e.target.value.trim() === '' ? null : n(e.target.value); renderCheckinResult(); }); flow.append(fieldRow(l, s, inp, id)); }
  const spendTotal = Object.values(d.spend || {}).reduce((s, v) => s + n(v), 0);
  const sid = 'f-spendtotal'; const sInp = moneyInput(sid, spendTotal || null, 'Card spending total');
  sInp.querySelector('input').addEventListener('input', (e) => { S.draft.dirty = true; d.spend = { [mapCat('Other')]: n(e.target.value) }; renderCheckinResult(); });
  flow.append(fieldRow('Card spending, total', d.txCount ? `From ${d.txCount} imported transactions` : 'Or import CSVs for categories', sInp, sid));
  if (d.txCount) sInp.querySelector('input').readOnly = true;
  $('#c-notes').value = d.notes || '';
  renderCheckinResult();
}
function renderCheckinResult() {
  const m = S.month; const saved = S.months[m]; S.months[m] = S.draft.d; const f = flows(m); const nw = netWorth(m); if (saved) S.months[m] = saved; else delete S.months[m];
  const r = $('#c-result'); r.replaceChildren(el('h2', { text: 'This month' }));
  const line = (l, v, cls) => el('div', { class: 'row', style: 'padding-block:6px' }, el('span', { class: 'muted', text: l }), el('span', { class: 'num ' + (cls || ''), text: v }));
  r.append(line('Net worth, your share', $0(nw.nw)), line('Your own spending', $0(f.own)), line('Everyday spending', $0(f.everyday), f.everyday <= cfg().everydayTarget ? 'pos' : 'neg'), line('Cash flow', $0(f.net), f.net >= 0 ? 'pos' : 'neg'), line('Savings rate', f.rate == null ? '—' : pct(f.rate)));
}

// ---------- recurring charges ----------
// Your list of bills and subscriptions (config.recurring), plus ones the app spots in your transactions for you to confirm.
// Suggestions you turn down are remembered by payee (config.recurringSkip) so they don't come back.
const todayIso = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const shortDate = (d) => `${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]}${d.slice(0, 4) !== todayIso().slice(0, 4) ? ' ' + d.slice(0, 4) : ''}`;
function recurringRows() { const lk = loanAcctMap(); return Object.values(S.tx).flat().filter((t) => t.amt < 0 && isSpend(t.cat) && !(t.acct && lk.has(t.acct))); }
function recurringSuggestions(rows) {
  const c = cfg(); const mine = c.recurring || [];
  const asOf = rows.reduce((m, t) => (t.date > m ? t.date : m), '');
  if (!asOf) return [];
  return detectRecurring(rows, asOf, c.recurringSkip || []).filter((x) => !mine.some((r) => r.words && (x.words.startsWith(r.words.toUpperCase()) || r.words.toUpperCase().startsWith(x.words))))
    .map((x) => ({ ...x, next: rollForward(x.next, x.every, todayIso()) }));
}
// Words of the bills you save for (quarterly and yearly), whose payments come out of the money set aside.
const billWords = () => (cfg().recurring || []).filter((r) => isSavedFor(r) && r.words).map((r) => r.words);
// The next due date, or null for a bill with no date set and no payment found yet.
function nextDue(r, rows, today = todayIso()) { const st = chargeStatus(r, rows, today); return r.next || st.lastPaid ? st.next : null; }
// Saving the list can change which payments count as bills you save for, so those months are worked out again.
async function saveRecurring(list) {
  const before = billWords(); await saveConfig({ recurring: list }); const after = billWords();
  if (before.join('|') === after.join('|')) return;
  await ensureAllTx(); const words = [...new Set([...before, ...after])];
  for (const [m, rows] of Object.entries(S.tx)) if (S.months[m] && (n(S.months[m].billFund) > 0 || rows.some((t) => t.amt < 0 && words.some((w) => matches(t, w))))) await applySummary(m, false);
  render();
}
let showAllRec = false;
function renderRecurring() {
  const box = $('#s-subs'); if (!box) return;
  if (!allTxDone) ensureAllTx().then(() => { if (S.view === 'spend') renderRecurring(); });
  const c = cfg(); const mine = c.recurring || []; const rows = recurringRows(); const today = todayIso();
  const sugg = recurringSuggestions(rows);
  box.replaceChildren(el('div', { class: 'row' }, el('h2', { text: 'Recurring charges' }), el('button', { class: 'btn small', type: 'button', text: 'Add', onclick: () => recurringSheet(null) })));
  if (!mine.length && !sugg.length) { box.append(el('p', { class: 'cap muted', text: 'Add the bills and subscriptions you pay regularly. Once a few months are imported, the app suggests ones it finds.' })); return; }
  if (mine.length) {
    const items = mine.map((r) => ({ r, st: chargeStatus(r, rows, today) })).sort((a, b) => a.st.next.localeCompare(b.st.next));
    box.append(el('div', { class: 'list', id: 's-rec' }, items.map(({ r, st }) => el('div', { class: 'row tap', role: 'button', tabindex: '0', 'aria-label': `Edit ${r.name}`, onclick: () => recurringSheet(r), onkeydown: (e) => { if (e.key === 'Enter') recurringSheet(r); } },
      el('span', {}, r.name, el('small', { class: 'cap muted', style: 'display:block', text: `${PERIOD_LABEL[r.every]} · ${r.next || st.lastPaid ? 'next ' + shortDate(st.next) : 'due date not set'}${st.changed ? ` · last charge was ${$2(st.changed)}` : ''}` })),
      el('span', { class: 'num' + (st.changed ? ' wrn' : ''), text: $2(Math.abs(n(r.amount))) })))));
    box.append(el('p', { class: 'cap muted', text: `About ${$0(mine.reduce((sum, r) => sum + perMonth(r.amount, r.every), 0))} a month.${items.some((x) => x.st.changed) ? ' An amount in orange has changed: tap it to update.' : ''}` }));
  } else box.append(el('p', { class: 'cap muted', text: 'None added yet.' }));
  if (!sugg.length) return;
  const shown = showAllRec ? sugg : sugg.slice(0, 5);
  box.append(el('h3', { text: 'Might be recurring', style: 'margin-top:12px' }),
    el('p', { class: 'cap muted', text: 'Found in your transactions: the same payee, a similar amount, at regular times. Add the ones that are bills or subscriptions.' }),
    el('div', { class: 'list', id: 's-recsugg' }, shown.map((x) => el('div', { class: 'tx' },
      el('span', { class: 'desc', text: x.name }), el('span', { class: 'num', text: $2(x.amount) }),
      el('span', { class: 'meta' }, el('span', { text: `${PERIOD_LABEL[x.every]}, ${x.count} charges, last ${shortDate(x.last)}` }),
        el('button', { class: 'pill', type: 'button', text: 'Add', 'aria-label': `Add ${x.name}`, onclick: async () => { await saveRecurring([...(cfg().recurring || []), { id: 'r' + Date.now().toString(36), name: x.name, words: x.words, amount: x.amount, every: x.every, next: x.next }]); toast(`Added ${x.name}`); } }),
        el('button', { class: 'pill', type: 'button', text: 'Not recurring', 'aria-label': `${x.name} is not recurring`, onclick: async () => { await saveConfig({ recurringSkip: [...(cfg().recurringSkip || []), x.key] }); } }))))),
    ...(sugg.length > shown.length ? [el('div', { class: 'btns' }, el('button', { class: 'btn small', type: 'button', text: `Show all ${sugg.length}`, onclick: () => { showAllRec = true; renderRecurring(); } }))] : []));
}
function recurringSheet(r, preset = {}) {
  const isNew = !r; const x = r ? { ...r } : { name: '', words: '', amount: '', every: 'month', next: '', ...preset };
  const st = r ? chargeStatus(r, recurringRows(), todayIso()) : null;
  const body = el('div', { class: 'card' },
    fieldRow('Name', null, el('input', { id: 'rc-name', class: 'plain', value: x.name, autocomplete: 'off', maxlength: '40' }), 'rc-name'),
    fieldRow('Amount', st?.lastPaid ? `Last charged ${$2(st.lastPaid.amount)} on ${shortDate(st.lastPaid.date)}` : null, moneyInput('rc-amt', x.amount, 'Amount'), 'rc-amt'),
    st?.changed ? el('div', { class: 'btns' }, el('button', { class: 'btn small', type: 'button', text: `Use ${$2(st.changed)}`, onclick: (e) => { $('#rc-amt').value = st.changed; e.currentTarget.remove(); } })) : null,
    fieldRow('How often', null, el('select', { id: 'rc-every', class: 'month-pick' }, PERIODS.map((p) => el('option', { value: p, selected: p === x.every }, PERIOD_LABEL[p]))), 'rc-every'),
    fieldRow('Next due', 'Quarterly and yearly bills are saved for: a share is set aside each month until then', el('input', { id: 'rc-next', class: 'plain', type: 'date', value: x.next || '' }), 'rc-next'),
    fieldRow('Matches transactions containing', 'So the app can find each payment and keep the next date up to date', el('input', { id: 'rc-words', class: 'plain', value: x.words || '', autocapitalize: 'characters', autocomplete: 'off', placeholder: 'e.g. NETFLIX' }), 'rc-words'),
    isNew ? null : el('div', { class: 'btns' }, el('button', { class: 'btn small danger', type: 'button', text: 'Remove', onclick: async () => { close(); await saveRecurring((cfg().recurring || []).filter((y) => y.id !== r.id)); toast(`Removed ${r.name}`); } })));
  const close = sheet(isNew ? 'Add a recurring charge' : `Edit ${r.name}`, body, async () => {
    const name = $('#rc-name').value.trim(), amount = Math.abs(n($('#rc-amt').value)), next = $('#rc-next').value;
    if (!name) { toast('Give it a name'); return false; }
    if (!amount) { toast('Enter the amount'); return false; }
    const every = $('#rc-every').value; if (!next && !isSavedFor({ every })) { toast('Choose the next date it\'s due'); return false; }
    const item = { id: r?.id || 'r' + Date.now().toString(36), name, amount, every, next: next || null, words: $('#rc-words').value.trim().toUpperCase() };
    await saveRecurring(isNew ? [...(cfg().recurring || []), item] : (cfg().recurring || []).map((y) => (y.id === r.id ? item : y)));
  });
}

// Files a transaction under a new category, and remembers it for that shop so the next import files it the same way.
// Existing transactions aren't changed. Choosing a category also clears the transaction from the review list.
async function setCategory(t, m, cat) {
  t.cat = cat; t.lumpy = undefined; t.userCat = true; delete t.review; // userCat marks the copy to keep if it's ever found twice
  const key = t.desc.replace(/\d{4,}.*$/, '').trim().slice(0, 24).trim();
  await writeDoc('tx/' + m, { rows: S.tx[m], updatedAt: new Date().toISOString() }); await applySummary(m, false);
  renderSpend();
  const cfgNow = cfg(); const before = cfgNow.rules.find((r) => r.match === key);
  if (key.length >= 3 && before?.cat !== t.cat) {
    await saveConfig({ rules: [...cfgNow.rules.filter((r) => r.match !== key), { match: key, cat: t.cat }] });
    const t2 = el('div', { class: 'toast', role: 'status' }, `New "${key}" transactions will be filed as ${pLabel(t.cat)} too. `, el('button', { class: 'btn small', type: 'button', text: 'Only this one', style: 'margin-left:8px', onclick: async () => { t2.remove(); await saveConfig({ rules: [...cfg().rules.filter((r) => r.match !== key), ...(before ? [before] : [])] }); toast('Just this transaction changed'); } }));
    $$('.toast').forEach((x) => x.remove()); document.body.append(t2); setTimeout(() => t2.remove(), 8000);
  }
}
const txWhen = (t, named) => t.date.slice(8) + ' ' + MONTHS[+t.date.slice(5, 7) - 1] + (t.acct ? ' · ' + ((named && acctFor(t.acct)?.name) || '…' + t.acct) : '');
// New imports wait here until each is accepted with one tap or given another category. Older data has no flag, so it counts as reviewed.
function renderReview() {
  const box = $('#s-review'); if (!box) return;
  if (!allTxDone) ensureAllTx().then(() => { if (S.view === 'spend') renderReview(); });
  const items = Object.entries(S.tx).flatMap(([m, rows]) => rows.filter((t) => t.review).map((t) => [m, t])).sort((a, b) => b[1].date.localeCompare(a[1].date));
  box.hidden = !items.length; if (!items.length) { box.replaceChildren(); return; }
  const accept = async (pairs) => { const ms = new Set(); for (const [m, t] of pairs) { delete t.review; ms.add(m); } for (const m of ms) await writeDoc('tx/' + m, { rows: S.tx[m] }); renderSpend(); };
  const shown = items.slice(0, 30);
  box.replaceChildren(el('div', { class: 'row' }, el('h2', { text: 'To review' }), el('span', { class: 'cap muted', text: `${items.length} new` })),
    el('p', { class: 'cap muted', text: 'Newly imported transactions. Tap Looks right if the category is right, or pick another one.' }),
    el('div', { id: 's-revlist' }, shown.map(([m, t]) => {
      const sel = el('select', { 'aria-label': 'Category for ' + t.desc }, pickCats(t.cat).map((k) => el('option', { value: k, selected: k === t.cat }, pLabel(k))));
      sel.addEventListener('change', () => setCategory(t, m, sel.value));
      return el('div', { class: 'tx has-ic' }, catIcon(t.cat), el('span', { class: 'desc', text: t.merchant || t.desc }), el('span', { class: 'num ' + (t.amt > 0 ? 'pos' : ''), text: $2(t.amt) }),
        el('span', { class: 'meta' }, el('span', { text: txWhen(t, true) }), sel, el('button', { class: 'pill', type: 'button', text: 'Looks right', 'aria-label': `${t.merchant || t.desc} looks right`, onclick: () => accept([[m, t]]) })));
    })),
    el('p', { class: 'cap muted', hidden: items.length <= shown.length, text: `Showing the newest ${shown.length} of ${items.length}.` }),
    el('div', { class: 'btns' }, el('button', { class: 'btn small', type: 'button', text: items.length === 1 ? 'Accept it' : `Accept all ${items.length}`, onclick: () => accept(items) })));
}

async function renderSpend() {
  const m = S.month; const rows = await loadTx(m); if (S.view !== 'spend' || S.month !== m) return;
  renderReview();
  const md = S.months[m] || {}; const f = flows(m); const c = cfg();
  const sum = $('#s-summary'); sum.replaceChildren(el('div', { class: 'row' }, el('h2', { text: mLabel(m, true) }), el('span', { class: 'pill ' + (f.everyday <= c.everydayTarget ? 'ok' : 'bad'), text: f.cardSpend ? (f.everyday <= c.everydayTarget ? 'On target' : 'Over target') : 'No data' })));
  if (!f.cardSpend && !rows.length) sum.append(el('p', { class: 'muted cap', text: 'Import this month\'s CSVs to see where the money went.' }));
  else sum.append(el('div', { class: 'grid2' },
    el('div', { class: 'stat' }, el('span', { class: 'l', text: 'Card spending' }), el('span', { class: 'v', text: $0(f.cardSpend) })),
    el('div', { class: 'stat' }, el('span', { class: 'l', text: 'Your everyday' }), el('span', { class: 'v ' + (f.everyday <= c.everydayTarget ? 'pos' : 'neg'), text: $0(f.everyday) })),
    el('div', { class: 'stat' }, el('span', { class: 'l', text: 'One-offs' }), el('span', { class: 'v', text: $0(f.lumpy) })),
    partnerOn() ? el('div', { class: 'stat' }, el('span', { class: 'l', text: pLabel("Partner's card") }), el('span', { class: 'v', text: $0(n(md.shonnyCard)) }), n(md.shonnyTagged) ? el('span', { class: 'd muted', text: `incl. ${$0(n(md.shonnyTagged))} marked or split` }) : null) : null),
    el('div', { class: 'alloc cats', role: 'img', 'aria-label': 'Spending by category' }, Object.entries(md.spend || {}).filter(([, v]) => n(v) > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => el('i', { style: `flex:${n(v)} 1 0;--c:${catColor(k)}`, title: `${k} ${$0(n(v))}` }))), // each category's share of the month, filling the bar
    el('p', { class: 'cap muted', text: f.shonnyOnCard ? `${$0(f.shonnyOnCard)} of the card spending is treated as ${pName()}'s share, from transfers beyond the mortgage share and ${pName()}'s card.` : 'Tap a category on any transaction to fix it. Changes update the month straight away.' }));
  const cats = $('#s-cats'); cats.replaceChildren();
  const sp = Object.entries(md.spend || {}).filter(([, v]) => n(v) > 0).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...sp.map(([, v]) => n(v)));
  $('#s-total').textContent = sp.length ? $0(sp.reduce((s, [, v]) => s + n(v), 0)) : '';
  if (!sp.length) cats.append(el('p', { class: 'cap muted', text: 'No spending recorded for this month yet.' }));
  const pickCat = (k) => { S.catFilter = S.catFilter === k ? null : k; renderSpend().then(() => { if (S.catFilter) $('#s-txcard').scrollIntoView({ behavior: 'smooth', block: 'start' }); }); };
  for (const [k, v] of sp) { const tgt = c.targets[k]; const over = tgt && v > tgt; cats.append(el('div', { class: 'catrow tap' + (S.catFilter === k ? ' sel' : ''), role: 'button', tabindex: '0', 'aria-label': `Show ${k} transactions`, onclick: () => pickCat(k), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickCat(k); } } }, el('div', { class: 'cat-line' }, catIcon(k), el('div', { class: 'cat-body' }, el('div', { class: 'row' }, el('span', { text: k }), el('span', { class: 'num ' + (over ? 'neg' : ''), text: $0(v) + (tgt ? ` / ${$0(tgt)}` : '') })), el('div', { class: 'bar' }, el('i', { class: over ? 'over' : 'cat', style: `width:${(v / max) * 100}%;--c:${catColor(k)}` })))))); }

  renderRecurring();

  // transactions
  const filters = [['spend', 'Spending'], ['flow', 'Bills & transfers'], ...(partnerOn() ? [['shonny', pLabel("Partner's")]] : []), ['all', 'All']];
  const seg = $('#s-filter'); seg.replaceChildren(...filters.map(([k, l]) => el('button', { type: 'button', 'aria-pressed': !S.catFilter && S.filter === k ? 'true' : 'false', text: l, onclick: () => { S.filter = k; S.catFilter = null; renderSpend(); } })));
  const q = S.search.trim().toLowerCase();
  let show = rows.filter((t) => S.catFilter ? t.cat === S.catFilter : (S.filter === 'all' || (S.filter === 'spend' ? isSpend(t.cat) : S.filter === 'shonny' ? /Partner/.test(t.cat) || t.partner || t.split : FLOW_CATS.includes(t.cat) && !/Partner/.test(t.cat))));
  if (q) show = show.filter((t) => (t.merchant + ' ' + t.desc).toLowerCase().includes(q));
  if (S.sort === 'amount') show = [...show].sort((a, b) => Math.abs(b.amt) - Math.abs(a.amt));
  $('#s-sort').textContent = S.sort === 'amount' ? 'Largest first' : 'Newest first';
  $('#s-count').textContent = rows.length ? `${show.length} of ${rows.length}` : '';
  const act = $('#s-active'); act.replaceChildren();
  if (S.catFilter || q) {
    const total = show.reduce((sum, t) => sum - t.amt, 0);
    act.append(el('div', { class: 'row' },
      el('span', { class: 'btns' }, S.catFilter ? el('button', { class: 'chip', type: 'button', 'aria-label': `Clear ${S.catFilter} filter`, onclick: () => { S.catFilter = null; renderSpend(); } }, pLabel(S.catFilter), el('span', { 'aria-hidden': 'true', text: '×' })) : null,
        q ? el('button', { class: 'chip', type: 'button', 'aria-label': 'Clear search', onclick: () => { S.search = ''; $('#s-search').value = ''; renderSpend(); } }, `“${S.search.trim()}”`, el('span', { 'aria-hidden': 'true', text: '×' })) : null),
      el('span', { class: 'num cap', text: `${show.length} · ${$2(total)}` })));
  }
  const list = $('#s-tx'); list.replaceChildren();
  if (!rows.length) { list.append(el('div', { class: 'empty' }, el('p', { text: 'No transactions imported for this month. Import the CSVs in Check-in.' }), el('button', { class: 'btn small primary', type: 'button', text: 'Go to Check-in', onclick: () => go('checkin') }))); return; }
  if (!show.length) list.append(el('p', { class: 'cap muted', style: 'padding-block:12px', text: 'No transactions match.' }));
  for (const t of show.slice(0, 400)) {
    const sel = el('select', { 'aria-label': 'Category for ' + t.desc }, pickCats(t.cat).map((k) => el('option', { value: k, selected: k === t.cat }, pLabel(k))));
    sel.addEventListener('change', () => setCategory(t, m, sel.value));
    const lumpyBtn = isSpend(t.cat) ? el('button', { class: 'pill' + (isLumpy(t) ? ' ok' : ''), type: 'button', text: isLumpy(t) ? 'One-off' : 'Mark one-off', onclick: async () => { t.lumpy = !isLumpy(t); await writeDoc('tx/' + m, { rows: S.tx[m], updatedAt: new Date().toISOString() }); await applySummary(m, false); renderSpend(); } }) : null;
    // Three ways to share a purchase with the partner: all yours (the default), all theirs, or split in half.
    const share = async (to) => { t.partner = to === 'theirs' || undefined; t.split = to === 'split' ? 0.5 : undefined; await writeDoc('tx/' + m, { rows: S.tx[m] }); await applySummary(m, false); renderSpend(); };
    const partnerBtn = partnerOn() && isSpend(t.cat) && t.amt < 0 ? el('button', { class: 'pill' + (t.partner ? ' on' : ''), type: 'button', 'aria-pressed': t.partner ? 'true' : 'false', text: t.partner ? `${pName()}'s` : `Mark ${pName()}'s`, onclick: () => share(t.partner ? null : 'theirs') }) : null;
    const splitBtn = partnerOn() && isSpend(t.cat) && t.amt < 0 ? el('button', { class: 'pill' + (t.split ? ' on' : ''), type: 'button', 'aria-pressed': t.split ? 'true' : 'false', text: t.split ? `Split: ${$2(-t.amt * (1 - t.split))} yours` : 'Split 50/50', 'aria-label': t.split ? `Split with ${pName()}, tap to undo` : `Split half with ${pName()}`, onclick: () => share(t.split ? null : 'split') }) : null;
    const excluded = FLOW_CATS.includes(t.cat) && ['Transfer', "Partner's card"].includes(t.cat);
    list.append(el('div', { class: 'tx has-ic' + (excluded ? ' excluded' : '') },
      catIcon(t.cat),
      el('span', { class: 'desc', text: t.merchant || t.desc }),
      el('span', { class: 'num ' + (t.amt > 0 ? 'pos' : ''), text: $2(t.amt) }),
      el('span', { class: 'meta' }, el('span', { text: txWhen(t) }), t.review ? el('span', { class: 'pill', text: 'New' }) : null, sel, lumpyBtn, partnerBtn, splitBtn)));
  }
}

// What the month's pay has to cover. Used by Budget and by safe-to-spend.
function budgetPlan(m) {
  const c = cfg(); const f = flows(m); const today = todayIso();
  // Expected pay (from Budget > Pay) when set; otherwise this month's pay so far, or the last month that had pay.
  const expected = expectedPay(c);
  const lastPaid = sortedMonths().filter((x) => n(S.months[x].income) > 0).pop();
  const pay = n(expected ?? (f.income || (S.months[lastPaid]?.income ?? 0)));
  const payLabel = expected != null ? 'Pay, expected' : f.income ? `Pay received in ${mLabel(m)}` : lastPaid ? `Pay received in ${mLabel(lastPaid)}` : 'Pay';
  const mortgageHalf = f.mortgageHalf || (() => { const mm = S.accounts.filter((a) => a.type === 'mortgage').reduce((s2, a) => s2 + n(a.repayment), 0); return mm * c.mortgageShare; })();
  const fixed = n(c.fixed.rent) + n(c.fixed.carLoan) + mortgageHalf + n(c.childSupport);
  const rec = c.recurring || [];
  const setAside = rec.filter(isSavedFor).reduce((s2, r) => s2 + perMonth(r.amount, r.every), 0);
  const bills = rec.filter((r) => !isSavedFor(r)).reduce((s2, r) => s2 + perMonth(r.amount, r.every), 0);
  const goalsMo = (c.goals || []).reduce((s2, g) => s2 + (goalMonthly(g, today) || 0), 0);
  return { pay, payLabel, expected, received: f.income, mortgageHalf, fixed, setAside, bills, goalsMo, left: pay - fixed - setAside - goalsMo };
}
const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`; };
// Safe to spend for the rest of this month: pay, less fixed costs, the set-asides for bills and goals, what you've spent,
// and the bills and subscriptions still due before the month ends. Payments for bills you save for come out of the set-aside.
function safeToSpend() {
  const m = thisMonth(); const today = todayIso(); const end = monthEnd(m);
  const plan = budgetPlan(m); if (!plan.pay) return null;
  const f = flows(m); const spent = Math.max(0, f.own - f.billFund);
  const rows = recurringRows(); const due = [];
  for (const r of cfg().recurring || []) {
    if (isSavedFor(r)) continue;
    const st = chargeStatus(r, rows, today); if (!r.next && !st.lastPaid) continue;
    const amt = st.changed ?? Math.abs(n(r.amount)); for (const d of dueDates(r, st.next, end)) due.push({ name: r.name, date: d, amount: amt });
  }
  due.sort((a, b) => a.date.localeCompare(b.date));
  const billsDue = due.reduce((s2, x) => s2 + x.amount, 0);
  const safe = plan.pay - plan.fixed - plan.setAside - plan.goalsMo - spent - billsDue;
  const daysLeft = Math.round((Date.parse(end) - Date.parse(today)) / 86400000) + 1;
  return { ...plan, spent, due, billsDue, safe, end, daysLeft, perDay: safe / Math.max(1, daysLeft) };
}
function renderSafe(box, full) {
  // Bills still due depend on the payments found so far, which need every month's transactions.
  if (!allTxDone) ensureAllTx().then(() => { if (S.view === (full ? 'budget' : 'home')) renderSafe(box, full); });
  const x = safeToSpend();
  if (!x) { box.hidden = !full; if (full) box.replaceChildren(el('div', { class: 'row' }, el('h2', { text: 'Safe to spend' }), el('button', { class: 'btn small', type: 'button', text: 'Set pay', onclick: paySheet })), el('p', { class: 'cap muted', text: 'Set your pay, or import a month with pay in it, to see what you can safely spend for the rest of the month.' })); return; }
  box.hidden = false;
  const line = (l, v, cls) => el('div', { class: 'row', style: 'padding-block:5px' }, el('span', { class: 'cap', text: l }), el('span', { class: 'num cap ' + (cls || ''), text: v }));
  const minus = (v) => '−' + $0(Math.abs(v)).replace('−', '');
  box.replaceChildren(el('div', { class: 'row' }, el('h2', { text: 'Safe to spend' }), el('span', { class: 'cap muted', text: `until ${shortDate(x.end)}` })),
    el('div', { class: 'safe-big ' + (x.safe < 0 ? 'neg' : ''), id: full ? 'b-safeamt' : 'h-safeamt', text: $0(x.safe) }),
    el('p', { class: 'cap muted', text: x.safe > 0 ? `About ${$0(x.perDay)} a day for the ${x.daysLeft} day${x.daysLeft === 1 ? '' : 's'} left.` : `That's ${$0(-x.safe)} more than this month's plan allows.` }));
  if (!full) { box.append(el('p', { class: 'cap muted', text: `After ${$0(x.billsDue)} of bills still due and ${$0(x.setAside + x.goalsMo)} set aside for bills and goals.` })); return; }
  box.append(el('div', { class: 'list' },
    line(x.payLabel, $0(x.pay)), line('Fixed costs', minus(x.fixed)), line('Set aside for bills', minus(x.setAside)),
    x.goalsMo ? line('Saving for goals', minus(x.goalsMo)) : null,
    line(`Spent so far in ${mLabel(thisMonth())}`, minus(x.spent)), line(`Bills still due (${x.due.length})`, minus(x.billsDue))));
  if (x.due.length) box.append(el('p', { class: 'cap muted', text: x.due.map((d) => `${d.name} ${$0(d.amount)} on ${shortDate(d.date)}`).join(' · ') }));
}
function renderBudget() {
  const m = S.month; const c = cfg(); const md = S.months[m] || {}; const p = budgetPlan(m);
  renderSafe($('#b-safe'), true);
  const left = p.left; const tTotal = Object.values(c.targets).reduce((s2, v) => s2 + n(v), 0);
  const top = $('#b-top'); top.replaceChildren(el('div', { class: 'row' }, el('h2', { text: 'Where your pay goes' }), el('button', { class: 'btn small', type: 'button', text: 'Set pay', onclick: paySheet })));
  const line = (l, v, cls) => el('div', { class: 'row', style: 'padding-block:6px;border-top:1px solid var(--line)' }, el('span', { text: l }), el('span', { class: 'num ' + (cls || ''), text: v }));
  const minus = (v) => '−' + $0(v).replace('−', '');
  top.append(line(p.payLabel, $0(p.pay)), ...(p.expected != null && p.received ? [line(`Received so far in ${mLabel(m)}`, $0(p.received), 'muted')] : []), line('Fixed costs', minus(p.fixed)), line('Set aside for bills', minus(p.setAside)), ...(p.goalsMo ? [line('Saving for goals', minus(p.goalsMo))] : []), line('Left for everyday', $0(left), left >= c.everydayTarget ? 'pos' : 'neg'), line('Everyday target', $0(c.everydayTarget)), line('Category targets add up to', $0(tTotal), tTotal > left ? 'neg' : ''));
  top.append(el('p', { class: 'cap muted', text: (left - c.everydayTarget >= 0 ? `About ${$0(left - c.everydayTarget)} a month spare at target.` : `Target is ${$0(c.everydayTarget - left)} more than you have. Lower it, or cut fixed costs.`) + (p.bills ? ` Everyday includes about ${$0(p.bills)} a month of regular bills and subscriptions.` : '') }));
  const box = $('#b-cats'); box.replaceChildren();
  const actual = md.spend || {};
  for (const k of spendCats()) {
    const tgt = n(c.targets[k]); const a = n(actual[k]); if (!tgt && !a) continue;
    const ratio = tgt ? a / tgt : (a ? 1 : 0); const over = tgt && a > tgt;
    const open = () => { S.catFilter = k; go('spend'); setTimeout(() => $('#s-txcard')?.scrollIntoView({ block: 'start' }), 300); };
    box.append(el('div', { class: 'catrow' + (a ? ' tap' : ''), role: a ? 'button' : null, tabindex: a ? '0' : null, 'aria-label': a ? `Show ${k} transactions` : null, onclick: a ? open : null, onkeydown: a ? (e) => { if (e.key === 'Enter') open(); } : null }, el('div', { class: 'cat-line' }, catIcon(k), el('div', { class: 'cat-body' }, el('div', { class: 'row' }, el('span', { text: k }), el('span', { class: 'num cap ' + (over ? 'neg' : 'muted'), text: `${$0(a)} of ${tgt ? $0(tgt) : 'no target'}` })), el('div', { class: 'bar' }, el('i', { class: over ? 'over' : 'cat', style: `width:${Math.min(100, ratio * 100)}%;--c:${catColor(k)}` }))))));
  }
  if (!box.children.length) box.append(el('p', { class: 'cap muted', text: 'Set targets to compare against.' }));
  renderBillsSaved();
  const fx = $('#b-fixed'); fx.replaceChildren(el('div', { class: 'list' },
    el('div', { class: 'row' }, el('span', { text: 'Rent' }), el('span', { class: 'num', text: $0(n(c.fixed.rent)) })),
    el('div', { class: 'row' }, el('span', { text: 'Car loan' }), el('span', { class: 'num', text: $0(n(c.fixed.carLoan)) })),
    el('div', { class: 'row' }, el('span', { text: `Mortgage, your ${pct(c.mortgageShare)}` }), el('span', { class: 'num', text: $0(p.mortgageHalf) })),
    el('div', { class: 'row' }, el('span', { text: 'Child support' }), el('span', { class: 'num', text: n(c.childSupport) ? $0(n(c.childSupport)) : 'Not started' }))));
}

function renderWealth() {
  const m = S.month; const c = cfg(); const nw = netWorth(m);
  const mix = $('#w-mix'); mix.replaceChildren(el('div', { class: 'row' }, el('h2', { text: 'What you own and owe' }), el('span', { class: 'cap muted', text: 'your share' })));
  const order = ['property', 'super', 'invest', 'offset', 'cash', 'vehicle', 'other', 'card', 'mortgage', 'loan'];
  const total = Math.max(1, nw.assets);
  mix.append(el('div', { class: 'list' }, order.filter((t) => nw.by[t]).map((t) => el('div', { class: 'catrow' }, el('div', { class: 'row' }, el('span', { text: TYPES[t] }), el('span', { class: 'num ' + (nw.by[t] < 0 ? 'neg' : ''), text: $0(nw.by[t]) })), nw.by[t] > 0 ? el('div', { class: 'bar' }, el('i', { style: `width:${(nw.by[t] / total) * 100}%` })) : null))));
  mix.append(el('div', { class: 'row', style: 'padding-top:8px;border-top:1px solid var(--line)' }, el('strong', { text: 'Net worth' }), el('strong', { class: 'num', text: $0(nw.nw) })));

  // property & loans
  const prop = $('#w-property'); prop.replaceChildren(el('h2', { text: 'Property and loans' }));
  const houses = S.accounts.filter((a) => a.type === 'property'); const morts = S.accounts.filter((a) => a.type === 'mortgage'); const loans = S.accounts.filter((a) => a.type === 'loan');
  const hv = houses.reduce((s, a) => s + (balanceFor(a, m)?.v || 0), 0); const mb = morts.reduce((s, a) => s + (balanceFor(a, m)?.v || 0), 0);
  if (hv) {
    const lvr = Math.abs(mb) / hv; const eq = hv + mb;
    prop.append(el('div', { class: 'grid2' },
      el('div', { class: 'stat' }, el('span', { class: 'l', text: 'House value, whole' }), el('span', { class: 'v', text: $k(hv) })),
      el('div', { class: 'stat' }, el('span', { class: 'l', text: 'Mortgage, whole' }), el('span', { class: 'v neg', text: $k(mb) })),
      el('div', { class: 'stat' }, el('span', { class: 'l', text: 'Loan to value' }), el('span', { class: 'v ' + (lvr > 0.8 ? 'wrn' : ''), text: pct(lvr) })),
      el('div', { class: 'stat' }, el('span', { class: 'l', text: 'Equity, your share' }), el('span', { class: 'v pos', text: $k(eq * (houses[0]?.ownerPct ?? 100) / 100) }))));
  }
  for (const a of [...morts, ...loans]) {
    const b = balanceFor(a, m); const p = b ? payoff(b.v, a.rate, a.repayment) : null;
    const yrs = p && Number.isFinite(p.months) ? `${Math.floor(p.months / 12)}y ${p.months % 12}m to go` : p ? 'Repayment doesn\'t cover interest' : 'Add balance, rate and repayment';
    prop.append(el('div', { class: 'catrow tap', role: 'button', tabindex: '0', 'aria-label': `What if: ${a.name}`, onclick: () => whatIfSheet([a]), onkeydown: (e) => { if (e.key === 'Enter') whatIfSheet([a]); } }, el('div', { class: 'row' }, el('strong', { text: a.name }), el('span', { class: 'num neg', text: b ? $0(b.v) : 'No balance' })),
      el('p', { class: 'cap muted', text: [a.rate ? a.rate + '%' : null, a.repayment ? $0(a.repayment) + '/mo' : null, yrs, p ? `about ${$0(p.interestMonth)} interest/mo` : null].filter(Boolean).join(' · ') })));
  }
  if (morts.length + loans.length) prop.append(el('div', { class: 'btns' }, morts.length > 1 ? el('button', { class: 'btn small', type: 'button', text: 'What if: all home loans', onclick: () => whatIfSheet(morts) }) : null), el('p', { class: 'cap muted', text: 'Tap a loan to see what extra repayments or more in the offset would do.' }));
  renderLedger();
  if (!hv && !morts.length && !loans.length) prop.append(el('p', { class: 'cap muted', text: 'Add the house, mortgage and car loan to see equity and payoff dates.' }));

  // accounts list
  const wl = $('#w-list'); wl.replaceChildren();
  if (!S.accounts.length) wl.append(el('div', { class: 'empty' }, el('p', { text: 'No accounts yet.' })));
  else wl.append(el('div', { class: 'list' }, [...S.accounts].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type)).map((a) => { const b = balanceFor(a, m); return el('div', { class: 'row', style: 'cursor:pointer', role: 'button', tabindex: '0', onclick: () => accountSheet(a), onkeydown: (e) => { if (e.key === 'Enter') accountSheet(a); } }, el('span', {}, a.name, el('small', { class: 'cap muted', style: 'display:block', text: [TYPES[a.type], a.ownerPct !== 100 ? `${a.ownerPct}% yours` : null, b && b.m !== m ? `as of ${mLabel(b.m)}` : null, a.note].filter(Boolean).join(' · ') })), el('span', { class: 'num ' + (b && b.v < 0 ? 'neg' : ''), text: b ? $0(b.v) : 'Not set' })); })));

  // housing scenarios
  const sc = $('#w-scen'); const s = c.scenario; sc.replaceChildren(el('div', { class: 'row' }, el('h2', { text: 'House options' }), el('button', { class: 'btn small', type: 'button', text: 'Assumptions', onclick: scenSheet })));
  const share = (houses[0]?.ownerPct ?? 50) / 100; const mortPay = morts.reduce((s2, a) => s2 + n(a.repayment), 0);
  const myHalf = mortPay * c.mortgageShare; const rent = n(c.fixed.rent);
  const saleNet = hv * (1 - n(s.sellCostPct) / 100) + mb - n(s.breakCost);
  const leaseNet = n(s.leaseRentWeek) * 52 / 12 * (1 - n(s.leaseCostPct) / 100);
  const rows = [
    ['Keep as is', rent + myHalf, 'Rent plus your share of the mortgage'],
    ['Sell, keep renting', rent, hv ? `Your cash from sale about ${$k(saleNet * share)}` : 'Add house value and mortgage'],
    ['Rent it out jointly', rent + myHalf - leaseNet * share, `At ${$0(n(s.leaseRentWeek))}/wk, before tax deductions`],
    partnerOn() && [`Buy ${pName()} out`, mortPay + (hv + mb > 0 ? ((hv + mb) * (1 - share)) * (0.06 / 12) / (1 - Math.pow(1 + 0.06 / 12, -360)) : 0), `Full mortgage plus a 30-year loan for ${pName()}'s equity at 6%`]
  ].filter(Boolean);
  sc.append(el('div', { class: 'list' }, rows.map(([l, v, sub]) => el('div', { class: 'row' }, el('span', {}, l, el('small', { class: 'cap muted', style: 'display:block', text: sub })), el('span', { class: 'num', text: $0(v) + '/mo' })))));
  sc.append(el('p', { class: 'cap muted', text: 'Monthly housing cost to you. Rough numbers to compare options, not financial advice.' }));

  // savings goals
  const goal = $('#w-goal'); goal.replaceChildren(); const today = todayIso();
  const setAside = (c.recurring || []).filter(isSavedFor).reduce((s2, r) => s2 + perMonth(r.amount, r.every), 0);
  const ms = sortedMonths().filter((x) => flows(x).hasData).slice(-6); const avg = ms.length ? ms.reduce((s2, x) => s2 + flows(x).netExLumpy - setAside, 0) / ms.length : 0;
  const goals = c.goals || [];
  if (!goals.length) goal.append(el('p', { class: 'cap muted', text: 'Add something you\'re saving for: an emergency fund, a holiday, a house deposit.' }));
  for (const g of goals) {
    const cur = goalCurrent(g), tgt = n(g.target), frac = tgt ? Math.max(0, Math.min(1, cur / tgt)) : 0, gap = tgt - cur;
    const mo = goalMonthly(g, today); const paceMo = !g.date && avg > 0 ? Math.ceil(gap / avg) : null;
    const [gy, gm] = (g.date || '').split('-').map(Number);
    const sub = gap <= 0 ? 'Reached.' : g.date ? `${$0(mo)} a month to reach it by ${MONTHS[gm - 1]} ${gy}` : paceMo ? `About ${paceMo} months at your recent pace of ${$0(avg)} a month after bills` : 'Your recent months aren\'t saving after bills, so there\'s no date yet.';
    goal.append(el('div', { class: 'catrow tap', role: 'button', tabindex: '0', 'aria-label': `Edit ${g.name}`, onclick: () => goalSheet(g), onkeydown: (e) => { if (e.key === 'Enter') goalSheet(g); } },
      el('div', { class: 'row' }, el('span', {}, g.name, el('small', { class: 'cap muted', style: 'display:block', text: sub })), el('span', { class: 'num cap', text: `${$0(cur)} of ${$0(tgt)}` })),
      el('div', { class: 'bar' }, el('i', { style: `width:${Math.round(frac * 100)}%` }))));
  }

  // history
  const t = $('#w-hist'); t.replaceChildren();
  const hm = sortedMonths().reverse();
  const th = (x, left) => el('th', { text: x, style: `text-align:${left ? 'left' : 'right'};padding:6px 8px;color:var(--muted);font-weight:500;border-bottom:1px solid var(--line);white-space:nowrap` });
  const td = (x, cls, left) => el('td', { class: 'num ' + (cls || ''), text: x, style: `text-align:${left ? 'left' : 'right'};padding:6px 8px;border-bottom:1px solid var(--line);white-space:nowrap` });
  t.append(el('thead', {}, el('tr', {}, th('Month', 1), th('Net worth'), th('Cash'), th('Cash flow'), th('Everyday'), th('Notes', 1))));
  t.append(el('tbody', {}, hm.length ? hm.map((x) => { const w = netWorth(x), f = flows(x); return el('tr', { style: 'cursor:pointer', onclick: () => { S.month = x; fillMonthPick(); go('checkin'); } }, td(mLabel(x), '', 1), td($k(w.nw)), td($k(w.liquid)), td(f.hasData ? $0(f.net) : '—', f.net >= 0 ? 'pos' : 'neg'), td(f.hasData ? $0(f.everyday) : '—'), td((S.months[x].notes || '').slice(0, 40), 'muted', 1)); }) : el('tr', {}, td('No months saved yet', 'muted', 1))));
}
function scenSheet() {
  const s = cfg().scenario;
  const body = el('div', { class: 'card' },
    fieldRow('Selling costs', '% of sale price', el('input', { id: 's-sc', class: 'plain', inputmode: 'decimal', value: s.sellCostPct }), 's-sc'),
    fieldRow('Fixed-rate break cost', 'Ask your lender for a quote', moneyInput('s-bc', s.breakCost, 'Break cost'), 's-bc'),
    fieldRow('Rent if leased', 'Per week', moneyInput('s-rw', s.leaseRentWeek, 'Weekly rent'), 's-rw'),
    fieldRow('Leasing costs', '% of rent: agent, repairs, landlord insurance', el('input', { id: 's-lc', class: 'plain', inputmode: 'decimal', value: s.leaseCostPct }), 's-lc'));
  sheet('House option assumptions', body, () => saveConfig({ scenario: { sellCostPct: n($('#s-sc').value), breakCost: n($('#s-bc').value), leaseRentWeek: n($('#s-rw').value), leaseCostPct: n($('#s-lc').value) } }));
}
function targetsSheet() {
  const c = cfg(); const lc = lumpyCats(); const tCats = catList().filter((x) => !x.hidden || c.targets[x.name]).map((x) => x.name);
  const body = el('div', { class: 'card' }, el('p', { class: 'cap muted', text: `Everyday target ${$0(c.everydayTarget)} a month. Change it in Settings.` }), ...tCats.map((k, i) => fieldRow(k, lc.has(k) ? 'One-off category: not part of everyday spending' : null, moneyInput('t-' + i, c.targets[k], k), 't-' + i)));
  // Targets for categories not on the screen (hidden ones without a target) are left as they were.
  sheet('Monthly targets', body, () => { const t = { ...c.targets }; tCats.forEach((k, i) => { const v = $('#t-' + i).value.trim(); if (v) t[k] = n(v); else delete t[k]; }); return saveConfig({ targets: t }); });
}
// Budget's card for quarterly and yearly bills: what to put aside each month, and how far along each one is.
function renderBillsSaved() {
  const box = $('#b-sink'); const today = todayIso(); const rows = recurringRows();
  const items = (cfg().recurring || []).filter(isSavedFor).map((r) => { const next = nextDue(r, rows, today); return { r, next, st: setAsideStatus(r, next, today) }; })
    .sort((a, b) => (a.next || '9999').localeCompare(b.next || '9999'));
  if (!items.length) { box.replaceChildren(el('p', { class: 'cap muted', text: 'Add bills that come quarterly or yearly, like rego, insurance and council rates.' })); return; }
  box.replaceChildren(el('div', { class: 'list', id: 'b-bills' }, items.map(({ r, next, st }) => el('div', { class: 'catrow tap', role: 'button', tabindex: '0', 'aria-label': `Edit ${r.name}`, onclick: () => recurringSheet(r), onkeydown: (e) => { if (e.key === 'Enter') recurringSheet(r); } },
    el('div', { class: 'row' }, el('span', {}, r.name, el('small', { class: 'cap muted', style: 'display:block', text: next ? `${$0(st.saved)} of ${$0(Math.abs(n(r.amount)))} put aside, due ${shortDate(next)}` : `${$0(Math.abs(n(r.amount)))} a ${r.every === 'year' ? 'year' : 'quarter'}. Tap to set the due date and track it.` })),
      el('span', { class: 'num', text: `${$0(st.perMonth)}/mo` })),
    next ? el('div', { class: 'bar' }, el('i', { style: `width:${Math.round(st.progress * 100)}%` })) : null))),
    el('div', { class: 'row', style: 'padding-top:8px' }, el('strong', { text: 'Set aside each month' }), el('strong', { class: 'num', text: $0(items.reduce((s2, x) => s2 + x.st.perMonth, 0)) })));
}
function fixedSheet() {
  const c = cfg(); const body = el('div', { class: 'card' },
    fieldRow('Rent', 'Per month', moneyInput('x-rent', c.fixed.rent, 'Rent'), 'x-rent'),
    fieldRow('Car loan', 'Per month', moneyInput('x-car', c.fixed.carLoan, 'Car loan'), 'x-car'),
    fieldRow('Child support', 'Per month, once it starts', moneyInput('x-cs', c.childSupport, 'Child support'), 'x-cs'),
    el('p', { class: 'cap muted', text: `Your mortgage share is ${pct(c.mortgageShare)}. Change it in Settings.` }));
  sheet('Fixed costs', body, () => saveConfig({ fixed: { rent: n($('#x-rent').value), carLoan: n($('#x-car').value) }, childSupport: n($('#x-cs').value) }));
}
const PAY_PER = { month: ['a month', 1], fortnight: ['a fortnight', 26 / 12], week: ['a week', 52 / 12] };
function expectedPay(c) { const p = c.expectedPay; if (!p || !n(p.amount)) return null; return n(p.amount) * (PAY_PER[p.per] || PAY_PER.month)[1]; }
function paySheet() {
  const c = cfg(); const p = c.expectedPay || { amount: null, per: 'fortnight' };
  const perSel = el('select', { id: 'pay-per', class: 'month-pick' }, Object.entries(PAY_PER).map(([k, [l]]) => el('option', { value: k, selected: k === (p.per || 'month') }, l)));
  const body = el('div', { class: 'card' },
    fieldRow('Take-home pay', 'After tax, per pay', moneyInput('pay-amt', p.amount, 'Take-home pay'), 'pay-amt'),
    fieldRow('Paid', null, perSel, 'pay-per'),
    el('p', { class: 'cap muted', text: 'Budget uses this as your monthly pay, so the plan stays steady through the month. Fortnightly and weekly pay are averaged over the year. Leave it empty to use the pay actually received.' }));
  sheet('Expected pay', body, () => { const amt = $('#pay-amt').value.trim(); return saveConfig({ expectedPay: amt ? { amount: n(amt), per: $('#pay-per').value } : null }); });
}
// ---------- savings goals ----------
// config.goals: [{ id, name, target, date ('YYYY-MM' or null), source: 'cash' | 'account' | 'manual', accountId, saved }].
// A goal with a date needs a monthly amount, which Budget and safe-to-spend set aside.
function goalCurrent(g) {
  const m = sortedMonths().pop() || thisMonth();
  if (g.source === 'manual') return n(g.saved);
  if (g.source === 'account') { const a = S.accounts.find((x) => x.id === g.accountId); const b = a && balanceFor(a, m); return b ? b.v * (a.ownerPct ?? 100) / 100 : 0; }
  return netWorth(m).liquid;
}
function goalMonthly(g, today) { if (!g.date) return null; const left = n(g.target) - goalCurrent(g); return left > 0 ? left / monthsUntil(today, g.date) : 0; }
const GOAL_SOURCES = (g) => [['cash', 'All your cash (your share)'], ...S.accounts.filter((a) => ['cash', 'offset', 'invest', 'super', 'other'].includes(a.type)).map((a) => ['acct:' + a.id, a.name]), ['manual', 'An amount I enter']];
function goalSheet(g) {
  const isNew = !g; const x = g ? { ...g } : { name: '', target: '', date: '', source: 'cash', saved: '' };
  const src = el('select', { id: 'g-src', class: 'month-pick' }, GOAL_SOURCES(x).map(([v, l]) => el('option', { value: v, selected: v === (x.source === 'account' ? 'acct:' + x.accountId : x.source) }, l)));
  const savedRow = fieldRow('Saved so far', null, moneyInput('g-saved', x.saved, 'Saved so far'), 'g-saved');
  const sync = () => { savedRow.hidden = src.value !== 'manual'; }; src.addEventListener('change', sync); sync();
  const body = el('div', { class: 'card' },
    fieldRow('What for', null, el('input', { id: 'g-name', class: 'plain', value: x.name, maxlength: '40', autocomplete: 'off', placeholder: 'e.g. Holiday' }), 'g-name'),
    fieldRow('Target', null, moneyInput('g-target', x.target, 'Target'), 'g-target'),
    fieldRow('By', 'Optional. With a date, Budget sets aside what you need each month', el('input', { id: 'g-date', class: 'plain', type: 'month', value: x.date || '' }), 'g-date'),
    fieldRow('Counts', 'Where the money for it is', src, 'g-src'), savedRow,
    isNew ? null : el('div', { class: 'btns' }, el('button', { class: 'btn small danger', type: 'button', text: 'Remove', onclick: async () => { close(); await saveConfig({ goals: (cfg().goals || []).filter((y) => y.id !== g.id) }); toast(`Removed ${g.name}`); } })));
  const close = sheet(isNew ? 'New savings goal' : `Edit ${g.name}`, body, async () => {
    const name = $('#g-name').value.trim(), target = n($('#g-target').value);
    if (!name) { toast('Give the goal a name'); return false; }
    if (!target) { toast('Enter the target'); return false; }
    const v = src.value; const item = { id: g?.id || 'g' + Date.now().toString(36), name, target, date: $('#g-date').value || null, source: v.startsWith('acct:') ? 'account' : v, accountId: v.startsWith('acct:') ? v.slice(5) : undefined, saved: v === 'manual' ? n($('#g-saved').value) : undefined };
    await saveConfig({ goals: isNew ? [...(cfg().goals || []), item] : (cfg().goals || []).map((y) => (y.id === g.id ? item : y)) });
  });
}

// ---------- investments ----------
const KINDS = { etf: 'ETFs', stock: 'Shares', crypto: 'Crypto', fund: 'Managed funds' };
const KIND_C = { etf: 'var(--c-violet)', stock: 'var(--c-teal)', crypto: 'var(--c-orange)', fund: 'var(--c-pink)' };
const hUnits = (h) => h.lots?.length ? unitsHeld(h) : n(h.units); // purchases minus recorded sales
const hCost = (h) => h.lots?.length ? costHeld(h) : n(h.cost); // cost of the parcels still held
const hValue = (h) => hUnits(h) * n(h.price);
const fmtUnits = (u) => u >= 100 ? Math.round(u).toLocaleString('en-AU') : (+u.toFixed(4)).toString();
const fmtPrice = (p) => p >= 1 ? $2(p) : '$' + (+p.toPrecision(3)).toString();
function hSeries(h) {
  // value over time: units held at each known price point (purchase prices, saved price updates, current price)
  const pts = new Map();
  (h.lots || []).forEach((l) => { if (l.date && n(l.price)) pts.set(l.date, n(l.price)); });
  (h.history || []).forEach((x) => { if (x.d && n(x.p)) pts.set(x.d, n(x.p)); });
  if (n(h.price)) pts.set(h.priceAt || new Date().toISOString().slice(0, 10), n(h.price));
  const lots = [...(h.lots || [])].sort((a, b) => a.date.localeCompare(b.date));
  return [...pts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([d, p]) => {
    const u = lots.length ? lots.filter((l) => l.date <= d).reduce((s2, l) => s2 + n(l.units), 0) - (h.sales || []).filter((x) => x.date <= d).reduce((s2, x) => s2 + n(x.units), 0) : n(h.units);
    return { d, v: u * p };
  }).filter((x) => x.v > 0);
}
function sparkline(series) {
  const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 64 26'); svg.setAttribute('class', 'spark'); svg.setAttribute('aria-hidden', 'true');
  if (series.length < 2) return svg;
  const t0 = Date.parse(series[0].d), t1 = Date.parse(series[series.length - 1].d) || t0 + 1;
  const vs = series.map((x) => x.v), lo = Math.min(...vs), hi = Math.max(...vs), sp = hi - lo || 1;
  const X = (d) => 2 + ((Date.parse(d) - t0) / ((t1 - t0) || 1)) * 60, Y = (v) => 23 - ((v - lo) / sp) * 20;
  const d = series.map((x, i) => `${i ? 'L' : 'M'}${X(x.d).toFixed(1)},${Y(x.v).toFixed(1)}`).join('');
  const up = vs[vs.length - 1] >= vs[0]; const col = up ? 'var(--good)' : 'var(--bad)';
  const area = document.createElementNS(ns, 'path'); area.setAttribute('d', d + `L${X(series[series.length - 1].d).toFixed(1)},25L${X(series[0].d).toFixed(1)},25Z`); area.setAttribute('fill', col); area.setAttribute('opacity', '0.12'); svg.append(area);
  const line = document.createElementNS(ns, 'path'); line.setAttribute('d', d); line.setAttribute('fill', 'none'); line.setAttribute('stroke', col); line.setAttribute('stroke-width', '1.6'); line.setAttribute('stroke-linecap', 'round'); line.setAttribute('stroke-linejoin', 'round'); svg.append(line);
  const last = series[series.length - 1]; const dot = document.createElementNS(ns, 'circle'); dot.setAttribute('cx', X(last.d)); dot.setAttribute('cy', Y(last.v)); dot.setAttribute('r', '2'); dot.setAttribute('fill', col); svg.append(dot);
  return svg;
}
const addHistory = (h, d, p) => { h.history = (h.history || []).filter((x) => x.d !== d); h.history.push({ d, p }); h.history.sort((a, b) => a.d.localeCompare(b.d)); if (h.history.length > 400) h.history = h.history.slice(-400); };
function invTotals() { let v = 0, c = 0, d = 0; for (const h of S.holdings) { if (!hUnits(h)) continue; v += hValue(h); c += hCost(h); d += totalDivs(h); } return { v, c, d, g: v - c }; }
function renderInvest() {
  const hs = S.holdings.filter((h) => hUnits(h) > 0).sort((a, b) => hValue(b) - hValue(a));
  const T = invTotals();
  if (hs.length) countTo($('#i-total'), T.v, $0); else $('#i-total').textContent = '—';
  const g = $('#i-gain'); g.replaceChildren();
  if (hs.length) {
    g.append(el('span', { class: T.g >= 0 ? 'pos' : 'neg', text: `${sgn(T.g)} (${T.c ? sgn(T.g / T.c * 100, (x) => x.toFixed(0) + '%') : '—'})` }), ` on ${$0(T.c)} invested`);
    const newest = hs.map((h) => h.priceAt || '').sort().pop();
    if (newest) g.append(el('span', { class: 'muted', style: 'display:block', text: `Prices as of ${new Date(newest + (newest.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}` }));
  } else g.append('Add your holdings to track them here.');
  // allocation
  const al = $('#i-alloc'); al.replaceChildren(el('h2', { text: 'Allocation' }));
  const byKind = {}; hs.forEach((h) => { byKind[h.kind] = (byKind[h.kind] || 0) + hValue(h); });
  if (T.v) {
    al.append(el('div', { class: 'alloc' }, Object.entries(byKind).map(([k, v]) => el('i', { style: `width:${(v / T.v) * 100}%;background:${KIND_C[k]}`, title: KINDS[k] }))));
    al.append(el('div', { class: 'legend' }, Object.entries(byKind).sort((a, b) => b[1] - a[1]).map(([k, v]) => el('span', { style: `--c:${KIND_C[k]}`, text: `${KINDS[k]} ${pct(v / T.v)} · ${$k(v)}` }))));
    const top = hs[0]; if (top && hValue(top) / T.v > 0.5) al.append(el('p', { class: 'cap muted', text: `${top.ticker} is ${pct(hValue(top) / T.v)} of the portfolio. A single holding that size carries most of the risk.` }));
  } else al.append(el('p', { class: 'cap muted', text: 'Nothing held yet.' }));
  // list
  const li = $('#i-list'); li.replaceChildren(el('div', { class: 'row' }, el('h2', { text: 'Holdings' }), el('span', { class: 'cap muted', text: 'tap for detail' })));
  for (const k of Object.keys(KINDS)) {
    const group = hs.filter((h) => h.kind === k); if (!group.length) continue;
    const gv = group.reduce((s2, h) => s2 + hValue(h), 0);
    li.append(el('div', { class: 'row', style: 'margin-top:8px' }, el('h3', { text: KINDS[k] }), el('span', { class: 'num cap muted', text: $0(gv) })));
    li.append(el('div', {}, group.map((h) => {
      const v = hValue(h), c = hCost(h), gn = v - c, gp = c ? gn / c : 0; const share = gv ? v / gv : 0;
      return el('div', { class: 'hold', role: 'button', tabindex: '0', onclick: () => holdingSheet(h), onkeydown: (e) => { if (e.key === 'Enter') holdingSheet(h); } },
        el('div', {}, el('div', { class: 'tk', text: h.ticker }), el('div', { class: 'nm', text: h.name || '' }), el('div', { class: 'nm', text: `${fmtUnits(hUnits(h))} @ ${fmtPrice(n(h.price))}` })),
        el('div', { class: 'mid' }, sparkline(hSeries(h)), el('div', { class: 'r' }, el('div', { class: 'num', text: $0(v) }), el('div', { class: 'cap num ' + (gn >= 0 ? 'pos' : 'neg'), text: `${sgn(gn)} · ${c ? (gp * 100).toFixed(0) + '%' : '—'}` }))),
        h.target ? el('div', { class: 'cap muted', style: 'grid-column:1/-1', text: `${pct(share)} of ${KINDS[k]}, target ${h.target}%${Math.abs(share * 100 - h.target) >= 5 ? (share * 100 > h.target ? ' · over' : ' · under') : ''}` }) : null);
    })));
  }
  if (!hs.length) li.append(el('div', { class: 'empty' }, el('p', { text: 'No holdings yet.' })));
  const sold = S.holdings.filter((h) => !hUnits(h));
  if (sold.length) li.append(el('p', { class: 'cap muted', style: 'margin-top:8px', text: `Watching: ${sold.map((h) => h.ticker).join(', ')}` }));
  // dividends
  const dv = $('#i-divs'); dv.replaceChildren(el('h2', { text: 'Dividends received' }));
  const withD = hs.filter((h) => totalDivs(h) > 0);
  if (withD.length) { dv.append(el('div', { class: 'list' }, withD.map((h) => el('div', { class: 'row' }, el('span', { text: h.ticker + (h.drp ? ' · reinvested' : '') }), el('span', { class: 'num', text: $0(totalDivs(h)) }))))); dv.append(el('div', { class: 'row', style: 'padding-top:8px;border-top:1px solid var(--line)' }, el('strong', { text: 'Total return incl. dividends' }), el('strong', { class: 'num ' + (T.g + T.d >= 0 ? 'pos' : 'neg'), text: sgn(T.g + T.d) }))); }
  else dv.append(el('p', { class: 'cap muted', text: 'Record dividends on each holding to include them in your return.' }));
  renderTax();
}
let liveBusy = false;
const setLive = (t, cls) => { const p = $('#i-live'); if (p) { p.textContent = t; p.className = 'cap ' + (cls || 'muted'); } };
const hasPriceLinks = () => Object.values(cfg().priceSheets || {}).some((u) => String(u || '').trim());
const PRICE_ERR = { offline: "You're offline. Showing the last saved prices.", network: "Couldn't reach Google Sheets. The link may be wrong or the sheet unpublished.", http: 'Google Sheets refused the link. Publish the tab to the web again and paste the new CSV link.', not_csv: "That link returns a web page, not CSV. Use File > Share > Publish to web > CSV." };
async function refreshFromSheet(manual) {
  if (!hasPriceLinks()) { setLive('Add your price sheet links in Settings to get live prices, or use Edit prices.'); return; }
  if (liveBusy) return; liveBusy = true;
  try {
    setLive('Getting prices from your Google Sheet…');
    const { found, errors, tabs } = await fetchAllPrices(cfg().priceSheets);
    const today = new Date().toISOString().slice(0, 10); let changed = 0; const mismatch = [];
    for (const h of S.holdings) {
      const f = found[h.ticker]; if (!f) continue;
      if (hUnits(h) > 0 && f.units > 0 && Math.abs(f.units - hUnits(h)) > 1e-6) mismatch.push(`${h.ticker} (sheet ${fmtUnits(f.units)}, here ${fmtUnits(hUnits(h))})`);
      if (Math.abs(f.price - n(h.price)) < 1e-9 && h.priceAt === today) continue;
      h.price = f.price; h.priceAt = today; addHistory(h, today, f.price); changed++;
      await writeDoc('holdings/' + h.id, { ...h });
    }
    const extra = Object.entries(found).filter(([tk, f]) => f.units > 0 && !S.holdings.some((h) => h.ticker === tk)).map(([tk]) => tk);
    if (changed) await syncInvestBalance();
    if (errors.length < tabs) { try { localStorage.setItem('bm-live', String(Date.now())); } catch {} }
    const time = new Date().toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
    const errTxt = errors.map((e) => `${SHEET_COLS[e.kind].label}: ${PRICE_ERR[e.code] || PRICE_ERR.network}`);
    if (errors.length === tabs) setLive(errTxt.join(' '), errors.every((e) => e.code === 'offline') ? 'muted' : 'neg');
    else setLive(`Live from your Google Sheet · ${time}` + (mismatch.length ? ` · Units differ for ${mismatch.join(', ')}` : '') + (extra.length ? ` · In the sheet but not here: ${extra.join(', ')}` : '') + (errTxt.length ? ` · ${errTxt.join(' ')}` : ''), mismatch.length || errTxt.length ? 'wrn' : 'muted');
    if (S.view === 'invest') renderInvest();
  } catch { setLive("Couldn't update prices just now. Tap Refresh prices to try again.", 'neg'); }
  finally { liveBusy = false; }
}
function maybeAutoRefresh() { if (!S.holdings.length || !hasPriceLinks()) return; let last = 0; try { last = +localStorage.getItem('bm-live') || 0; } catch {} if (Date.now() - last > 20 * 60 * 1000) refreshFromSheet(false); }
async function syncInvestBalance() {
  const acct = S.accounts.find((a) => a.type === 'invest'); if (!acct) return;
  const m = thisMonth(); const total = r2(invTotals().v);
  const md = S.months[m] || {}; S.months[m] = { ...md, balances: { ...(md.balances || {}), [acct.id]: total } };
  await writeDoc('months/' + m, S.months[m]);
}
function pricesSheet() {
  const hs = S.holdings.filter((h) => hUnits(h) > 0).sort((a, b) => hValue(b) - hValue(a));
  const body = el('div', { class: 'card' }, el('p', { class: 'cap muted', text: 'Key in today\'s price for each holding in AUD. Leave a box as it is to keep the old price.' }),
    ...hs.map((h) => fieldRow(h.ticker, `${KINDS[h.kind]} · ${fmtUnits(hUnits(h))} units`, moneyInput('p-' + h.id, h.price, h.ticker + ' price'), 'p-' + h.id)));
  sheet('Update prices', body, async () => {
    const today = new Date().toISOString().slice(0, 10); let ch = 0;
    for (const h of hs) { const v = $('#p-' + h.id).value.trim(); if (v === '' || n(v) === n(h.price)) continue; addHistory(h, h.priceAt || today, n(h.price)); h.price = n(v); h.priceAt = today; addHistory(h, today, h.price); ch++; await writeDoc('holdings/' + h.id, { ...h }); }
    await syncInvestBalance(); render(); toast(ch ? `${ch} price${ch > 1 ? 's' : ''} updated` : 'No prices changed');
  }, 'Save prices');
}
function holdingSheet(hIn) {
  const h = hIn ? clone(hIn) : { id: 'h' + Date.now().toString(36), ticker: '', name: '', kind: 'etf', price: null, lots: [], divs: 0 };
  const lots = h.lots || []; const body = el('div', { class: 'card' });
  const draw = () => {
    const ch = el('div', { class: 'chart' }); const ser = hSeries({ ...h, lots });
    if (hIn && ser.length > 1) lineChart(ch, ser.map((x) => ({ m: x.d.slice(0, 7), v: x.v })), { label: h.ticker + ' value over time' });
    body.replaceChildren(
      hIn && ser.length > 1 ? el('div', {}, el('h3', { text: 'Value over time' }), ch, el('p', { class: 'cap muted', text: 'Built from your purchase prices and each price update, so it fills in more as you update prices.' })) : null,
      fieldRow('Ticker', 'e.g. VAS, NAB, ETH', el('input', { id: 'hd-tk', class: 'plain', value: h.ticker, autocapitalize: 'characters' }), 'hd-tk'),
      fieldRow('Name', null, el('input', { id: 'hd-nm', class: 'plain', value: h.name || '' }), 'hd-nm'),
      fieldRow('Type', null, el('select', { id: 'hd-kind', class: 'month-pick' }, Object.entries(KINDS).map(([k, v]) => el('option', { value: k, selected: k === h.kind }, v))), 'hd-kind'),
      fieldRow('Current price', 'AUD per unit', moneyInput('hd-px', h.price, 'Price'), 'hd-px'),
      fieldRow('Target', '% of its group', el('input', { id: 'hd-tg', class: 'plain', inputmode: 'decimal', value: h.target ?? '' }), 'hd-tg'),
      fieldRow('Earlier dividends', 'Total from before the payments listed below', moneyInput('hd-dv', h.divs, 'Dividends'), 'hd-dv'),
      fieldRow('Earlier units sold', 'From before the sales listed below', el('input', { id: 'hd-sold', class: 'plain', inputmode: 'decimal', value: h.sold || '' }), 'hd-sold'),
      fieldRow('Company tax rate', 'For franking credits', el('select', { id: 'hd-ct', class: 'month-pick' }, [[30, '30%'], [25, '25% (smaller companies)']].map(([v, l]) => el('option', { value: v, selected: n(h.companyTax || 30) === v }, l))), 'hd-ct'),
      el('h3', { text: 'Purchases', style: 'margin-top:8px' }),
      lots.length ? el('div', { style: 'overflow-x:auto;max-height:16rem' }, el('table', { class: 'lots' }, el('thead', {}, el('tr', {}, el('th', { text: 'Date' }), el('th', { text: 'Units' }), el('th', { text: 'Price' }), el('th', { text: 'Cost' }), el('th', { text: '' }))),
        el('tbody', {}, [...lots].map((l, i) => [l, i]).sort((a, b) => b[0].date.localeCompare(a[0].date)).map(([l, i]) => el('tr', {}, el('td', { text: l.date.split('-').reverse().join('/') }), el('td', { class: 'num', text: fmtUnits(n(l.units)) }), el('td', { class: 'num', text: fmtPrice(n(l.price)) }), el('td', { class: 'num', text: $0(n(l.units) * n(l.price) + n(l.fee)) }), el('td', {}, el('button', { class: 'btn small', type: 'button', text: '×', 'aria-label': 'Remove purchase', onclick: () => { keep(); lots.splice(i, 1); draw(); } }))))))) : el('p', { class: 'cap muted', text: 'No purchases recorded.' }),
      el('div', { class: 'field' }, el('input', { id: 'nl-date', class: 'plain', type: 'date', 'aria-label': 'Purchase date', value: new Date().toISOString().slice(0, 10) }), el('input', { id: 'nl-units', class: 'plain', inputmode: 'decimal', placeholder: 'Units', 'aria-label': 'Units' })),
      el('div', { class: 'field' }, mi('nl-price', 'Price per unit'), mi('nl-fee', 'Brokerage')),
      el('button', { class: 'btn small', type: 'button', text: 'Add purchase', onclick: () => { const u = n($('#nl-units').value), p = n($('#nl-price').value); if (!u || !p) { toast('Enter units and price'); return; } keep(); lots.push({ date: $('#nl-date').value || new Date().toISOString().slice(0, 10), units: u, price: p, fee: n($('#nl-fee').value) }); draw(); } }),
      ...holdingTaxSections(h, lots, keep, draw),
      hIn ? el('button', { class: 'btn small', type: 'button', text: 'Delete holding', style: 'margin-top:8px', onclick: async (e) => { const b = e.currentTarget; if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again to delete'; return; } await deleteDoc('holdings/' + h.id); S.holdings = S.holdings.filter((x) => x.id !== h.id); await syncInvestBalance(); render(); $('.sheet-bg')?.remove(); toast('Deleted'); } }) : null);
  };
  const keep = () => { h.ticker = $('#hd-tk').value.trim().toUpperCase(); h.name = $('#hd-nm').value.trim(); h.kind = $('#hd-kind').value; h.price = $('#hd-px').value ? n($('#hd-px').value) : null; h.target = $('#hd-tg').value ? n($('#hd-tg').value) : null; h.divs = n($('#hd-dv').value); h.sold = $('#hd-sold').value ? n($('#hd-sold').value) : 0; h.companyTax = n($('#hd-ct').value) || 30; };
  draw();
  sheet(hIn ? h.ticker : 'Add holding', body, async () => {
    const oldPx = hIn ? n(hIn.price) : null; keep(); if (!h.ticker) { toast('Add a ticker'); return false; }
    h.lots = lots; if (n(h.price) !== oldPx) { const today = new Date().toISOString().slice(0, 10); if (hIn?.priceAt && oldPx) addHistory(h, hIn.priceAt, oldPx); h.priceAt = today; addHistory(h, today, n(h.price)); }
    const i = S.holdings.findIndex((x) => x.id === h.id); if (i >= 0) S.holdings[i] = h; else S.holdings.push(h);
    await writeDoc('holdings/' + h.id, h); await syncInvestBalance(); render(); toast('Saved');
  });
}

// ---------- settings, backup, restore ----------
const hasData = () => !!(S.config || S.accounts.length || Object.keys(S.months).length || S.holdings.length);
async function setMeta(k, v) { S.meta[k] = v; try { await store.put('meta', k, v); } catch {} }
const DAY = 86400000;
function backupDue() {
  if (!hasData()) return false;
  const ref = Date.parse(S.meta.lastBackup || S.meta.since || '') || Date.now();
  return Date.now() - ref > 30 * DAY;
}
const listTxt = (a) => (a || []).join(', ');
const listVal = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

// ---------- Android app (Capacitor) ----------
const NATIVE = !!window.Capacitor?.isNativePlatform?.();
const plugin = (name) => window.Capacitor?.Plugins?.[name];
async function downloadFile(name, text, type = 'application/json', title = 'Save your backup') {
  if (NATIVE) {
    // The Android WebView can't download a blob, so write the file to the app's cache and open the share sheet (Drive, Files, email…).
    const { uri } = await plugin('Filesystem').writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
    await plugin('Share').share({ title: name, files: [uri], dialogTitle: title });
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el('a', { href: url, download: name, style: 'display:none' }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function backupNow(pass) {
  try {
    setSave('Preparing backup…');
    let out = buildBackup(await store.snapshot());
    if (pass) out = await encryptBackup(out, pass);
    try { await downloadFile(backupFileName(), JSON.stringify(out, null, pass ? 0 : 1)); }
    catch (e) { setSave('Saved on this device'); toast(/cancel/i.test(e?.message || '') ? 'Backup not saved' : "Couldn't share the backup. Try again."); return false; }
    await setMeta('lastBackup', new Date().toISOString()); setSave('Saved on this device'); syncReminders();
    toast(pass ? 'Encrypted backup downloaded' : 'Backup downloaded'); render(); return true;
  } catch { setSave('Saved on this device'); toast("Couldn't make the backup. Try again."); return false; }
}
function askPassphrase() {
  return new Promise((resolve) => {
    let settled = false; const finish = (v) => { if (!settled) { settled = true; resolve(v); } };
    const body = el('div', { class: 'card' }, el('p', { class: 'cap muted', text: 'This backup is encrypted. Enter the passphrase you used when you made it.' }),
      fieldRow('Passphrase', null, el('input', { id: 'rp-pass', class: 'plain', type: 'password', autocomplete: 'current-password' }), 'rp-pass'));
    const close = sheet('Encrypted backup', body, () => finish($('#rp-pass').value), 'Unlock');
    const bg = $$('.sheet-bg').pop(); new MutationObserver((_, o) => { if (!bg.isConnected) { o.disconnect(); finish(null); } }).observe(document.body, { childList: true });
    $('#rp-pass').addEventListener('keydown', (e) => { if (e.key === 'Enter') { finish(e.target.value); close(); } });
  });
}
async function restoreFromFile(file) {
  let obj;
  try { obj = JSON.parse(await file.text()); } catch { toast("That file isn't a Wealth Tracker backup."); return; }
  let snap;
  try {
    if (isEncrypted(obj)) {
      const pass = await askPassphrase(); if (!pass) return;
      toast('Unlocking…'); obj = await decryptBackup(obj, pass);
    }
    snap = readBackup(obj);
  } catch (e) { toast(e.message || "That file couldn't be read."); return; }
  const txCount = Object.values(snap.tx).reduce((a, r) => a + r.length, 0);
  const body = el('div', { class: 'card' },
    el('p', { text: `${snap.accounts.length} accounts, ${Object.keys(snap.months).length} months, ${txCount} transactions and ${snap.holdings.length} holdings${obj.exportedAt ? `, backed up ${fmtDate(obj.exportedAt)}` : ''}.` }),
    el('p', { class: 'cap muted', text: hasData() ? 'Restoring replaces everything on this device. Back up first if you want to keep what is here now.' : 'This fills the app with the backup.' }));
  sheet('Restore this backup?', body, async () => {
    try { await store.replaceAll(snap); } catch { toast("Couldn't restore. Nothing was changed."); return false; }
    await setMeta('since', new Date().toISOString());
    $$('.sheet-bg').forEach((b) => b.remove());
    await reloadAll(); toast('Backup restored'); syncReminders();
  }, 'Replace and restore');
}
async function loadSample() {
  const { SAMPLE } = await import('./sample.js');
  const snap = clone(SAMPLE); snap.config.partnerName = 'Alex';
  try { await store.replaceAll(snap); } catch { toast("Couldn't load the sample data."); return; }
  await setMeta('since', new Date().toISOString());
  await reloadAll(); toast('Sample data loaded. Restore a backup any time to replace it.');
}

function settingsSheet() {
  const c = cfg();
  const hhSel = el('select', { id: 'st-hh', class: 'month-pick' }, el('option', { value: 'solo', selected: !partnerOn() }, 'Just me'), el('option', { value: 'partner', selected: partnerOn() }, 'Me and a partner'));
  const household = el('div', { class: 'card' }, el('h2', { text: 'Household' }),
    fieldRow('Who is this for?', 'Partner settings only show for two', hhSel, 'st-hh'),
    fieldRow('Partner display name', 'Shown wherever the app says Partner', el('input', { id: 'st-pname', class: 'plain', value: c.partnerName || '', placeholder: 'Partner', autocomplete: 'off' }), 'st-pname'),
    fieldRow('Partner card, last 4 digits', 'Comma separated', el('input', { id: 'st-pcards', class: 'plain', inputmode: 'numeric', value: listTxt(c.partnerCards) }), 'st-pcards'),
    fieldRow('Partner names in transfers', 'As they appear in bank descriptions, comma separated', el('input', { id: 'st-pnames', class: 'plain', value: listTxt(c.partnerNames), autocapitalize: 'characters' }), 'st-pnames'),
    fieldRow('Rent payees', 'Words in rent payment descriptions, comma separated', el('input', { id: 'st-rent', class: 'plain', value: listTxt(c.rentPayees), autocapitalize: 'characters' }), 'st-rent'),
    fieldRow('Your mortgage share', '% of repayments', el('input', { id: 'st-ms', class: 'plain', inputmode: 'decimal', value: r2(n(c.mortgageShare) * 100) }), 'st-ms'),
    fieldRow('Everyday target', 'Monthly, excluding one-offs', moneyInput('st-every', c.everydayTarget, 'Everyday target'), 'st-every'),
    el('p', { class: 'cap muted', text: 'Cards, names and payees sort transactions as they are imported. Change a category on a transaction to fix one already imported.' }),
    el('div', { class: 'btns' }, el('button', { class: 'btn primary small', type: 'button', text: 'Save household', onclick: async () => {
      const ms = n($('#st-ms').value); if (ms < 0 || ms > 100) { toast('Mortgage share is a percent from 0 to 100'); return; }
      await saveConfig({ hasPartner: $('#st-hh').value === 'partner', partnerName: $('#st-pname').value.trim(), partnerCards: listVal($('#st-pcards').value).map((x) => x.replace(/\D/g, '').slice(-4)).filter(Boolean), partnerNames: listVal($('#st-pnames').value), rentPayees: listVal($('#st-rent').value), mortgageShare: ms / 100, everydayTarget: n($('#st-every').value) });
      toast('Household saved');
    } })));

  const linkRow = (kind) => { const id = 'st-ps-' + kind; const inp = el('input', { id, class: 'plain url', type: 'url', inputmode: 'url', value: c.priceSheets[kind] || '', placeholder: 'Paste the CSV link here', autocomplete: 'off', spellcheck: 'false' });
    return el('div', { class: 'field wide' }, el('label', { for: id }, `${SHEET_COLS[kind].label} tab`), inp); };
  const partnerRows = [...household.querySelectorAll('.field')].filter((f) => /st-p(name|cards|names)/.test(f.querySelector('input')?.id || ''));
  const syncHh = () => partnerRows.forEach((f) => { f.hidden = hhSel.value !== 'partner'; }); hhSel.addEventListener('change', syncHh); syncHh();
  const layouts = c.importProfiles || [];
  const importing = el('div', { class: 'card' }, el('h2', { text: 'Importing' }),
    el('p', { class: 'cap muted', text: `Category rules file transactions by words in their description. You have ${(c.rules || []).length} of your own, on top of the built-in ones for common shops.` }),
    el('p', { class: 'cap muted', text: layouts.length ? `Remembered file layouts: ${layouts.map((x) => x.name).join(', ')}.` : 'No remembered file layouts yet. The app asks once when it sees a new layout.' }),
    el('div', { class: 'btns' }, el('button', { class: 'btn small', type: 'button', text: 'Edit spending categories', onclick: categoriesSheet }), el('button', { class: 'btn small', type: 'button', text: 'Edit category rules', onclick: rulesSheet }),
      layouts.length ? el('button', { class: 'btn small', type: 'button', text: 'Forget remembered layouts', onclick: async (e) => { await saveConfig({ importProfiles: [] }); e.target.remove(); toast('The app will ask again next time'); } }) : null));
  const prices = el('div', { class: 'card' }, el('h2', { text: 'Price sheet links' }),
    el('p', { class: 'cap muted', text: 'In Google Sheets, choose File > Share > Publish to web, pick a tab, choose Comma-separated values (.csv), then Publish and paste the link here. Do this for each of the ETFs, Stocks and Crypto tabs. Anyone with a published link can read that tab.' }),
    ...Object.keys(SHEET_COLS).map(linkRow),
    el('div', { class: 'btns' }, el('button', { class: 'btn primary small', type: 'button', text: 'Save links', onclick: async () => {
      const links = {}; const bad = [];
      for (const k of Object.keys(SHEET_COLS)) { const v = $('#st-ps-' + k).value.trim(); links[k] = v; if (v && !looksLikePublishedCsv(v)) bad.push(SHEET_COLS[k].label); }
      if (bad.length) { toast(`${bad.join(', ')}: use the Publish to web link ending in output=csv`); return; }
      await saveConfig({ priceSheets: links }); try { localStorage.removeItem('bm-live'); } catch {}
      const count = Object.values(links).filter(Boolean).length;
      toast(count ? `${count} link${count > 1 ? 's' : ''} saved. Prices update when you open Invest.` : 'No links entered. Paste a published CSV link into each box first.');
    } })));

  const last = S.meta.lastBackup;
  const backup = el('div', { class: 'card' }, el('h2', { text: 'Backup' }),
    el('p', { class: 'cap muted', text: (last ? `Last backup ${fmtDate(last)}. ` : 'No backup made on this device yet. ') + 'Your data lives only on this device, so keep a backup somewhere safe, such as your Google Drive.' + (NATIVE ? ' Back up now opens the share sheet: pick Drive or Files to save it.' : '') }),
    fieldRow('Passphrase', 'Optional. Encrypts the backup file', el('input', { id: 'st-pass', class: 'plain', type: 'password', autocomplete: 'new-password' }), 'st-pass'),
    fieldRow('Repeat passphrase', null, el('input', { id: 'st-pass2', class: 'plain', type: 'password', autocomplete: 'new-password' }), 'st-pass2'),
    el('p', { class: 'cap muted', text: "There's no way to open an encrypted backup without its passphrase." }),
    el('div', { class: 'btns' },
      el('button', { class: 'btn primary small', type: 'button', id: 'st-backup', text: 'Back up now', onclick: async () => {
        const p1 = $('#st-pass').value, p2 = $('#st-pass2').value;
        if (p1 !== p2) { toast("Passphrases don't match"); return; }
        if (await backupNow(p1)) { $('#st-pass').value = ''; $('#st-pass2').value = ''; }
      } }),
      el('button', { class: 'btn small', type: 'button', 'data-pick': 'restoreIn', text: 'Restore from file' })));

  const persistTxt = S.persisted === true ? 'The browser has agreed to keep this data unless you clear it yourself.' : S.persisted === false ? "The browser may clear this data if the phone runs low on space. Installing the app usually fixes that. Keep backups." : 'Keep backups, in case the browser clears its storage.';
  const about = el('div', { class: 'card' }, el('h2', { text: 'On this device' }), el('p', { class: 'cap muted', text: 'Nothing is sent anywhere. The only request the app makes is to fetch the price links above. ' + persistTxt }));
  const themeSeg = el('div', { class: 'seg theme', role: 'group', 'aria-label': 'Theme' });
  const drawTheme = () => themeSeg.replaceChildren(...[['system', 'Follow phone'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => el('button', { type: 'button', 'aria-pressed': window.wtTheme?.get() === k ? 'true' : 'false', text: l, onclick: () => { window.wtTheme?.set(k); drawTheme(); render(); } })));
  drawTheme();
  const appearance = el('div', { class: 'card' }, el('h2', { text: 'Appearance' }), themeSeg);
  sheet('Settings', el('div', { style: 'display:flex;flex-direction:column;gap:var(--s3)' }, appearance, remindersCard(), household, importing, prices, backup, about));
}

function renderFirstRun(host) {
  host.replaceChildren(); host.hidden = hasData();
  if (host.hidden) return;
  host.append(el('div', { class: 'empty' },
    el('h2', { text: 'Welcome to Wealth Tracker' }),
    el('p', { text: 'Everything stays on this phone. Set up your accounts, look around with made-up numbers, or bring in a backup.' }),
    el('div', { class: 'btns', style: 'justify-content:center' },
      el('button', { class: 'btn primary', type: 'button', text: 'Set up', onclick: setupSheet }),
      el('button', { class: 'btn', type: 'button', text: 'Load sample data', onclick: loadSample }),
      el('button', { class: 'btn', type: 'button', 'data-pick': 'restoreIn', text: 'Restore a backup' }))));
}
function renderBackupNudge(host) {
  host.replaceChildren(); host.hidden = !backupDue();
  if (host.hidden) return;
  const last = S.meta.lastBackup;
  host.append(el('div', { class: 'row' }, el('span', { text: last ? `Your last backup was ${fmtDate(last)}. Worth making a fresh one.` : "You haven't backed up yet. A backup keeps your data safe if this phone is lost." }),
    el('button', { class: 'btn small', type: 'button', text: 'Back up', onclick: settingsSheet })));
}

// ---------- importing bank files ----------
// Opens a sheet and resolves with getValue()'s result when confirmed, or null if it is closed. getValue returns undefined to keep it open.
function askSheet(title, body, getValue, label) {
  return new Promise((resolve) => {
    let settled = false; const finish = (v) => { if (!settled) { settled = true; resolve(v); } };
    sheet(title, body, () => { const v = getValue(); if (v === undefined) return false; finish(v); }, label);
    const bg = $$('.sheet-bg').pop(); new MutationObserver((_, o) => { if (!bg.isConnected) { o.disconnect(); finish(null); } }).observe(document.body, { childList: true });
  });
}
const acctKeys = (a) => (a.match || '').split(/[,\s]+/).filter(Boolean);
const acctFor = (key) => S.accounts.find((a) => acctKeys(a).includes(key));
// Which account a transaction belongs to, whichever of the account's keys its file used (account number or a card number).
function acctResolver() { const m = new Map(); for (const a of S.accounts) for (const k of acctKeys(a)) if (!m.has(k)) m.set(k, a.id); return (t) => m.get(t.acct || '') || t.acct || ''; }
const colName = (i) => String.fromCharCode(65 + (i % 26));
// Asks which column is which for a CSV layout the app hasn't seen, and remembers the answer for next time.
function askMapping(fileName, rows, guess) {
  const m = { header: guess.mapping.header, flip: false, map: { ...guess.mapping.map } };
  const ncol = Math.max(...rows.slice(0, 10).map((r) => r.length)); const sample = rows.slice(0, 4);
  const opts = () => [[-1, 'Not in this file'], ...Array.from({ length: ncol }, (_, i) => [i, `${colName(i)}: ${String(rows[0][i] ?? '').slice(0, 22) || 'empty'}`])];
  const preview = el('div', {}); const fields = el('div', {});
  const drawPreview = () => {
    const out = mappingOk(m) ? applyMapping(rows, m).slice(0, 3) : [];
    preview.replaceChildren(el('h3', { text: 'How it will read', style: 'margin-top:8px' }), ...(out.length ? out.map((t) => el('div', { class: 'row', style: 'padding-block:4px' }, el('span', { text: `${t.date.slice(8)} ${MONTHS[+t.date.slice(5, 7) - 1]} · ${t.desc}` }), el('span', { class: 'num ' + (t.amt > 0 ? 'pos' : ''), text: $2(t.amt) })))
      : [el('p', { class: 'cap muted', text: 'Choose the date, description and amount columns to see a preview.' })]),
      out.length ? el('p', { class: 'cap muted', text: 'Spending should show with a minus sign, and money in without one.' }) : null);
  };
  const LABELS = [['date', 'Date', null], ['desc', 'Description', null], ['amount', 'Amount', 'One column with money in and out'], ['debit', 'Money out', 'If the file has separate columns'], ['credit', 'Money in', 'If the file has separate columns'], ['balance', 'Balance', 'Running balance, if there is one'], ['account', 'Account number', 'If there is one']];
  const drawFields = () => fields.replaceChildren(...LABELS.map(([f, l, sub]) => fieldRow(l, sub, el('select', { id: 'map-' + f, class: 'month-pick', onchange: (e) => { m.map[f] = +e.target.value; drawPreview(); } }, opts().map(([v, t]) => el('option', { value: v, selected: m.map[f] === v }, t))), 'map-' + f)));
  drawFields(); drawPreview();
  const check = (id, label, key) => el('label', { style: 'display:flex;gap:8px;align-items:center;padding-block:6px' }, el('input', { id, type: 'checkbox', checked: m[key], onchange: (e) => { m[key] = e.target.checked; drawFields(); drawPreview(); } }), label);
  const body = el('div', { class: 'card' },
    el('p', { class: 'cap muted', text: `${fileName} is in a layout the app hasn't seen. Check which column is which. You'll only be asked once for this layout.` }),
    el('div', { style: 'overflow-x:auto' }, el('table', { class: 'lots' }, el('thead', {}, el('tr', {}, Array.from({ length: ncol }, (_, i) => el('th', { text: colName(i), style: 'text-align:left' })))), el('tbody', {}, sample.map((r) => el('tr', {}, Array.from({ length: ncol }, (_, i) => el('td', { text: String(r[i] ?? '').slice(0, 28), style: 'text-align:left' }))))))),
    fields,
    check('map-header', 'The first row is headings, not a transaction', 'header'),
    check('map-flip', 'Spending shows as positive numbers in this file', 'flip'),
    preview,
    fieldRow('Name for this bank', 'Optional', el('input', { id: 'map-name', class: 'plain', placeholder: 'e.g. My bank' }), 'map-name'));
  return askSheet('Check the columns', body, () => {
    if (!mappingOk(m) || !applyMapping(rows, m).length) { toast('Choose the date, description and amount columns'); return undefined; }
    const profiles = (cfg().importProfiles || []).filter((p) => p.signature !== guess.signature);
    saveConfig({ importProfiles: [...profiles, { signature: guess.signature, name: $('#map-name').value.trim() || 'Saved layout', mapping: m }] });
    return m;
  }, 'Use these columns');
}
// For files that don't say which account they're from (QIF, some CSVs).
async function askAccount(fileName) {
  const sel = el('select', { id: 'ia-acct', class: 'month-pick' }, S.accounts.filter((a) => ['cash', 'offset', 'card', 'mortgage', 'loan'].includes(a.type)).map((a) => el('option', { value: a.id }, a.name)), el('option', { value: '__new' }, 'A new account'));
  const body = el('div', { class: 'card' }, el('p', { class: 'cap muted', text: `${fileName} doesn't say which account it's from.` }), fieldRow('Account', null, sel, 'ia-acct'),
    fieldRow('Name, if new', null, el('input', { id: 'ia-name', class: 'plain', placeholder: 'e.g. Everyday account' }), 'ia-name'));
  const pick = await askSheet('Which account is this?', body, () => ({ id: $('#ia-acct').value, name: $('#ia-name').value.trim() }), 'Continue');
  if (!pick) return null;
  let a = S.accounts.find((x) => x.id === pick.id);
  if (!a) { a = { id: 'a' + Date.now().toString(36), name: pick.name || 'Bank account', type: 'cash', ownerPct: 100, order: S.accounts.length }; S.accounts.push(a); }
  let key = acctKeys(a)[0]; if (!key) { key = a.id; a.match = key; }
  await writeDoc('accounts/' + a.id, { ...a });
  return key;
}
// The full account number from a file is kept on its account, to show with its balance on Home.
async function saveNumbers(groups) {
  for (const g of groups) { const a = g.number && acctFor(g.acct); if (a && a.number !== g.number) { a.number = g.number; await writeDoc('accounts/' + a.id, { ...a }); } }
}
// Card numbers seen in a file are added to its account's match keys, so the next file with them is recognised.
async function rememberCards(key, cards) {
  const a = acctFor(key); const add = (cards || []).filter((k) => !acctFor(k));
  if (!a || !add.length) return;
  a.match = [...acctKeys(a), ...add].join(','); await writeDoc('accounts/' + a.id, { ...a });
}
// Account numbers in the files that aren't linked to an account yet: link them, add them, or stop asking.
async function linkAccounts(groups) {
  const c = cfg(); const skip = new Set([...(c.partnerCards || []), ...(c.ignoredAccts || [])]); const seen = new Map();
  for (const g of groups) if (g.acct && !skip.has(g.acct) && !acctFor(g.acct) && !seen.has(g.acct)) seen.set(g.acct, g);
  if (!seen.size) return;
  const body = el('div', { class: 'card' }, el('p', { class: 'cap muted', text: 'These account numbers are new. Link each one so its balance and transactions land in the right place.' }));
  const picks = [...seen.values()].map((g, i) => {
    const sel = el('select', { class: 'month-pick', id: 'la-' + i, 'aria-label': 'Link account ending ' + g.acct }, el('option', { value: '__new' }, 'Add as a new account'), S.accounts.filter((a) => !['invest', 'super', 'property', 'vehicle', 'other'].includes(a.type)).map((a) => el('option', { value: a.id }, a.name)), el('option', { value: '__ignore' }, "Don't track this account"));
    body.append(fieldRow(`Account ending ${g.acct}`, `${g.rows.length} transaction${g.rows.length === 1 ? '' : 's'}${g.balance != null ? ' · balance ' + $2(g.balance) : ''}`, sel, 'la-' + i));
    return { g, sel };
  });
  const ok = await askSheet('New accounts in these files', body, () => picks.map(({ g, sel }) => ({ g, v: sel.value })), 'Continue');
  if (!ok) return;
  const ignored = [...(c.ignoredAccts || [])];
  for (const { g, v } of ok) {
    if (v === '__ignore') { ignored.push(g.acct); continue; }
    if (v === '__new') { const a = { id: 'a' + Date.now().toString(36) + g.acct, name: (g.kind === 'card' ? 'Credit card …' : 'Account …') + g.acct, type: g.kind === 'card' ? 'card' : 'cash', ownerPct: 100, match: g.acct, order: S.accounts.length }; S.accounts.push(a); await writeDoc('accounts/' + a.id, a); continue; }
    const a = S.accounts.find((x) => x.id === v); if (a) { a.match = [...acctKeys(a), g.acct].join(','); await writeDoc('accounts/' + a.id, { ...a }); }
  }
  if (ignored.length !== (c.ignoredAccts || []).length) await saveConfig({ ignoredAccts: ignored });
}
// Reads one file into groups of transactions, one group per account.
async function readBankFile(f) {
  const text = await f.text(); const kind = detectKind(f.name, text);
  if (kind === 'ofx') return parseOfx(text);
  if (kind === 'qif') return parseQif(text);
  const rows = readCsv(text); if (rows.length < 1) return [];
  let r = resolveMapping(rows, cfg().importProfiles);
  if (r.source === 'guess') { const m = await askMapping(f.name, rows, r); if (!m) return null; r = { ...r, mapping: m }; }
  const by = new Map(); for (const t of applyMapping(rows, r.mapping)) { if (!by.has(t.acct)) by.set(t.acct, []); by.get(t.acct).push(t); }
  return [...by.entries()].map(([acct, list]) => { const withBal = list.filter((t) => t.bal != null); const newest = withBal.length ? withBal.reduce((a, b) => (b.date > a.date ? b : a)) : null; return { acct, number: list.find((t) => t.acctNo)?.acctNo || '', kind: 'cash', balance: newest ? newest.bal : null, rows: list }; });
}
// Reads the chosen files into groups of transactions per account, asking about layouts and accounts as needed.
async function readFiles(files) {
  let all = []; const groups = [];
  for (const f of files) {
    let gs; try { gs = await readBankFile(f); } catch { gs = []; }
    if (gs === null) continue; // the user closed the column check
    if (!gs.some((g) => g.rows.length)) { toast(`No transactions found in ${f.name}. Use your bank's CSV download, or OFX or QIF if it has no CSV.`); continue; }
    for (const g of gs) {
      if (!g.rows.length) continue;
      if (!g.acct) {
        // A card number already linked to an account, or a clear overlap with saved transactions, says which account it is. Otherwise ask.
        let key = (g.cards || []).map((k) => acctFor(k) && k).find(Boolean) || ''; g.how = 'card';
        if (key) { const a = acctFor(key); key = acctKeys(a)[0]; }
        if (!key) { await ensureAllTx(); key = guessAccount(Object.values(S.tx).flat(), g.rows); g.how = 'overlap'; }
        if (!key) { key = await askAccount(f.name); g.how = 'asked'; if (key === null) continue; }
        g.file = f.name; g.guessed = true;
        await rememberCards(key, g.cards);
        g.acct = key; g.rows.forEach((t) => { t.acct = key; });
      }
      groups.push(g); all = all.concat(g.rows);
    }
  }
  if (!all.length) return null;
  await linkAccounts(groups); await saveNumbers(groups);
  return { groups, all, qif: groups.some((g) => g.cards) };
}
async function importFiles(files) {
  const got = await readFiles(files); if (!got) return;
  const { groups, all } = got;
  const c = cfg();
  // Only add what's new. Transactions already here keep their category; nothing already imported is changed.
  const touched = [...new Set(all.map((t) => t.date.slice(0, 7)))];
  let existing = []; for (const m of new Set(touched.flatMap((m) => [mAdd(m, -1), m, mAdd(m, 1)]))) existing = existing.concat(await loadTx(m));
  const fresh = []; for (const g of groups) fresh.push(...newOnly(existing.concat(fresh), g.rows, 3, acctResolver()));
  const byMonth = {}; const stored = new Map();
  for (const t of fresh) { const m = t.date.slice(0, 7); const row = { ...t, cat: classify(t, c).cat, review: true }; stored.set(t, row); (byMonth[m] ||= []).push(row); }
  const added = fresh.length;
  for (const [m, rows] of Object.entries(byMonth)) {
    const merged = (await loadTx(m)).concat(rows).sort((a, b) => b.date.localeCompare(a.date));
    S.tx[m] = merged;
    await writeDoc('tx/' + m, { rows: merged, updatedAt: new Date().toISOString() });
  }
  for (const m of touched) await applySummary(m, true);
  const months = touched.sort();
  S.month = months[months.length - 1]; fillMonthPick();
  const msg = `Imported ${added} new transaction${added === 1 ? '' : 's'} for ${months.map((m) => mLabel(m)).join(', ')}${added ? '. Check them in Spending' : ''}${got.qif ? '. Next time, choose CSV if your bank offers it: it gives balances and better categories.' : ''}`;
  render(true);
  // A QIF file doesn't say which account it's from, so say which one the app chose, and let it be put right.
  const filed = groups.filter((g) => g.guessed).map((g) => ({ g, rows: g.rows.map((t) => stored.get(t)).filter(Boolean), a: acctFor(g.acct) })).filter((x) => x.a && x.rows.length);
  if (!filed.length) { toast(msg); return; }
  const names = [...new Set(filed.map((x) => x.a.name))].join(' and ');
  const t2 = el('div', { class: 'toast', role: 'status' }, `${msg} QIF filed under ${names}. `, el('button', { class: 'btn small', type: 'button', text: 'Wrong account?', style: 'margin-left:8px', onclick: () => { t2.remove(); wrongAccountSheet(filed); } }));
  $$('.toast').forEach((x) => x.remove()); document.body.append(t2); setTimeout(() => t2.remove(), 15000);
}
// Moves transactions imported from a QIF to the account they really came from. The card numbers in the file are
// linked to that account instead, so the next file goes there too. Any that the right account already has are dropped.
async function moveImported(rows, from, to, cards) {
  const toKey = acctKeys(to)[0] || to.id; if (!acctKeys(to).length) to.match = toKey;
  const unlink = (cards || []).filter((k) => acctFor(k) === from);
  if (unlink.length) { from.match = acctKeys(from).filter((k) => !unlink.includes(k)).join(','); await writeDoc('accounts/' + from.id, { ...from }); }
  const add = (cards || []).filter((k) => !acctFor(k)); to.match = [...acctKeys(to), ...add].join(','); await writeDoc('accounts/' + to.id, { ...to });
  await loadAllTx();
  const gone = new Set(rows); const months = new Set(rows.map((t) => t.date.slice(0, 7)));
  for (const m of months) S.tx[m] = (S.tx[m] || []).filter((t) => !gone.has(t));
  const moved = rows.map((t) => ({ ...t, acct: toKey }));
  const keep = newOnly(Object.values(S.tx).flat(), moved, 3, acctResolver());
  for (const t of keep) S.tx[t.date.slice(0, 7)].push(t);
  for (const m of months) { S.tx[m].sort((a, b) => b.date.localeCompare(a.date)); await writeDoc('tx/' + m, { rows: S.tx[m] }); await applySummary(m, false); }
  return { moved: keep.length, dropped: moved.length - keep.length };
}
function wrongAccountSheet(filed) {
  const how = { card: 'by its card number', overlap: 'from transactions already saved', asked: 'as you chose' };
  const body = el('div', { class: 'card' },
    el('p', { class: 'cap muted', text: 'Choose the account each file is really from. Its transactions move there, and its card numbers are linked to that account so the next file goes there too.' }),
    ...filed.map((x, i) => fieldRow(x.g.file || 'QIF file', `${x.rows.length} transaction${x.rows.length === 1 ? '' : 's'}, filed under ${x.a.name} ${how[x.g.how] || ''}`.trim(),
      el('select', { id: 'wa-' + i, class: 'month-pick' }, S.accounts.filter((a) => LIQUID.has(a.type) || a === x.a).map((a) => el('option', { value: a.id, selected: a === x.a }, a.name))), 'wa-' + i)));
  sheet('Wrong account?', body, async () => {
    let moved = 0, dropped = 0;
    for (const [i, x] of filed.entries()) {
      const to = S.accounts.find((a) => a.id === $('#wa-' + i).value); if (!to || to === x.a) continue;
      const r = await moveImported(x.rows, x.a, to, x.g.cards); moved += r.moved; dropped += r.dropped;
    }
    render(true);
    toast(moved || dropped ? `Moved ${moved} transaction${moved === 1 ? '' : 's'}${dropped ? `. ${dropped} ${dropped === 1 ? 'was' : 'were'} already there, so ${dropped === 1 ? 'it was' : 'they were'} removed` : ''}.` : 'Nothing changed');
  }, 'Move');
}

// ---------- duplicates ----------
// Prefer the copy the user changed: recategorised, tagged, or on a category other than the one an import would give it.
const keepScore = (t) => (t.userCat ? 4 : 0) + (t.partner || t.split || t.lumpy !== undefined ? 2 : 0) + (t.cat !== classify(t, cfg()).cat ? 1 : 0);
async function loadAllTx() { try { const all = await store.getAll('tx'); for (const [k, rows] of Object.entries(all)) if (!S.tx[k] && Array.isArray(rows)) { fixRows(rows); S.tx[k] = rows; } } catch {} }
// The files become the record for their accounts and dates: saved transactions there are replaced, keeping your categories and tags.
async function replaceFiles(files) {
  const got = await readFiles(files); if (!got) return;
  await loadAllTx();
  const plan = planReplace(Object.values(S.tx).flat(), got.groups, keepScore, 3, acctResolver());
  const c = cfg(); const rows = plan.rows.map((t) => (t.cat ? t : { ...t, cat: classify(t, c).cat, review: true }));
  const fmt = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
  const spans = got.groups.map((g) => { const ds = g.rows.map((t) => t.date).sort(); const a = acctFor(g.acct); return `${a ? a.name : '…' + g.acct}: ${fmt(ds[0])} to ${fmt(ds[ds.length - 1])}`; });
  const gone = plan.replace.length - plan.carried;
  const body = el('div', { class: 'card' },
    el('p', { text: `This replaces ${plan.replace.length} saved transaction${plan.replace.length === 1 ? '' : 's'} with the ${rows.length} in your file${files.length === 1 ? '' : 's'}.` }),
    el('div', { class: 'list' }, spans.map((x) => el('div', { class: 'row' }, el('span', { class: 'cap', text: x })))),
    el('p', { class: 'cap muted', text: `${plan.carried} keep the category and tags you had.${gone > 0 ? ` ${gone} saved transaction${gone === 1 ? ' isn\'t' : 's aren\'t'} in the files (usually copies imported twice) and will be removed.` : ''} Transactions outside these accounts and dates aren't touched.` }),
    el('p', { class: 'cap muted', text: 'Make a backup first if you want to be able to undo this.' }));
  sheet('Replace with a fresh import?', body, async () => {
    const remove = new Set(plan.replace); const byMonth = {};
    for (const t of rows) (byMonth[t.date.slice(0, 7)] ||= []).push(t);
    const months = new Set([...plan.replace.map((t) => t.date.slice(0, 7)), ...Object.keys(byMonth)]);
    for (const m of months) {
      const kept = (S.tx[m] || []).filter((t) => !remove.has(t));
      S.tx[m] = kept.concat(byMonth[m] || []).sort((a, b) => b.date.localeCompare(a.date));
      await writeDoc('tx/' + m, { rows: S.tx[m] }); await applySummary(m, true);
    }
    const latest = [...months].sort().pop(); if (latest) { S.month = latest; fillMonthPick(); }
    render(true); toast(`Replaced. ${rows.length} transactions, ${plan.carried} with your categories kept.`);
  }, 'Replace');
}
async function duplicatesSheet() {
  await loadAllTx();
  const groups = findDuplicates(Object.values(S.tx).flat(), keepScore, 3, acctResolver());
  if (!groups.length) { toast('No duplicates found'); return; }
  const when = (t) => `${+t.date.slice(8)} ${MONTHS[+t.date.slice(5, 7) - 1]}`;
  const body = el('div', { class: 'card' },
    el('p', { class: 'cap muted', text: `${groups.length} transaction${groups.length === 1 ? '' : 's'} appear more than once: same account, amount and description, within 3 days. Ticked ones keep one copy, the one you changed if you did. Untick any that really happened twice.` }),
    ...groups.map((g, i) => el('label', { style: 'display:flex;gap:10px;align-items:flex-start;padding-block:9px;border-top:1px solid var(--line)' },
      el('input', { type: 'checkbox', id: 'dup-' + i, checked: true, style: 'margin-top:4px' }),
      el('span', { style: 'flex:1;min-width:0' }, el('span', { class: 'row' }, el('span', { text: g.keep.merchant || g.keep.desc }), el('span', { class: 'num', text: $2(g.keep.amt) })),
        el('small', { class: 'cap muted', style: 'display:block', text: `${g.remove.length + 1} copies · ${[g.keep, ...g.remove].map(when).join(', ')}${g.keep.acct ? ' · …' + g.keep.acct : ''} · keeps ${pLabel(g.keep.cat)}` })))));
  sheet('Duplicates', body, async () => {
    const chosen = groups.filter((_, i) => $('#dup-' + i).checked); if (!chosen.length) return;
    const remove = new Set();
    for (const g of chosen) for (const r of g.remove) { remove.add(r); if (r.partner && !g.keep.partner) g.keep.partner = true; if (r.split && !g.keep.split && !g.keep.partner) g.keep.split = r.split; }
    for (const [m, rows] of Object.entries(S.tx)) {
      if (!rows.some((t) => remove.has(t))) continue;
      S.tx[m] = rows.filter((t) => !remove.has(t));
      await writeDoc('tx/' + m, { rows: S.tx[m] }); await applySummary(m, false);
    }
    render(true); toast(`Removed ${remove.size} extra cop${remove.size === 1 ? 'y' : 'ies'}`);
  }, 'Remove extra copies');
}

// ---------- category rules and first-time setup ----------
function rulesSheet() {
  const items = clone(cfg().rules || []); const box = el('div', {});
  const draw = () => box.replaceChildren(...items.map((r, i) => el('div', { style: 'display:flex;gap:8px;padding-block:6px;align-items:center' },
    el('input', { class: 'plain', style: 'flex:1;min-width:0', value: r.match || '', placeholder: 'Words in the description', 'aria-label': 'Words to look for', autocapitalize: 'characters', oninput: (e) => { r.match = e.target.value; } }),
    el('select', { class: 'month-pick', style: 'flex:0 0 8.5rem;min-width:0', 'aria-label': 'Category', onchange: (e) => { r.cat = e.target.value; } }, pickCats(r.cat).map((k) => el('option', { value: k, selected: k === r.cat }, pLabel(k)))),
    el('button', { class: 'btn small', type: 'button', text: '×', 'aria-label': 'Remove rule', onclick: () => { items.splice(i, 1); draw(); } }))),
    el('button', { class: 'btn small', type: 'button', text: 'Add a rule', onclick: () => { items.push({ match: '', cat: mapCat('Other') }); draw(); } }));
  draw();
  sheet('Category rules', el('div', { class: 'card' }, el('p', { class: 'cap muted', text: 'When a description contains these words, the transaction is filed under the category you choose. Your rules come before the built-in ones, and apply to new imports.' }), box),
    () => saveConfig({ rules: items.map((r) => ({ match: String(r.match || '').trim(), cat: r.cat })).filter((r) => r.match) }));
}
// ---------- editing spending categories ----------
// Moves everything filed under one category to another: transactions in every month, month totals typed in by hand,
// category rules and the budget target. Used to rename (into a new name) and to remove (into an existing category).
// list is the category list afterwards; it's set first so the month totals are worked out against it.
async function moveCategory(from, to, list) {
  S.config = { ...(S.config || {}), spendCats: list };
  await loadAllTx();
  for (const [m, rows] of Object.entries(S.tx)) {
    let changed = false; for (const t of rows) if (t.cat === from) { t.cat = to; changed = true; }
    if (changed) { await writeDoc('tx/' + m, { rows }); await applySummary(m, false); }
  }
  for (const [m, d] of Object.entries(S.months)) {
    if (!d?.spend || !(from in d.spend)) continue;
    const spend = { ...d.spend }; spend[to] = r2(n(spend[to]) + n(spend[from])); delete spend[from];
    S.months[m] = { ...d, spend }; await writeDoc('months/' + m, S.months[m]);
  }
  const c = cfg(); const targets = { ...c.targets };
  if (has(targets[from])) { targets[to] = r2(n(targets[to]) + n(targets[from])); delete targets[from]; }
  const catMap = {}; for (const [k, v] of Object.entries(c.catMap || {})) catMap[k] = v === from ? to : v;
  catMap[from] = to; delete catMap[to];
  if (S.catFilter === from) S.catFilter = to;
  return { spendCats: list, targets, catMap, rules: (c.rules || []).map((r) => (r.cat === from ? { ...r, cat: to } : r)) };
}
const catNameTaken = (name, except) => allCats().some((k) => k !== except && k.toLowerCase() === name.toLowerCase());
function categoriesSheet() {
  const box = el('div', { class: 'list' });
  for (const x of catList()) {
    box.append(el('div', { class: 'catrow tap', role: 'button', tabindex: '0', 'aria-label': `Edit ${x.name}`, onclick: () => { close(); categorySheet(x); }, onkeydown: (e) => { if (e.key === 'Enter') { close(); categorySheet(x); } } },
      el('div', { class: 'cat-line' }, catIcon(x.name), el('div', { class: 'cat-body' }, el('div', { class: 'row' }, el('span', { text: x.name }), el('span', { class: 'cap muted', text: x.hidden ? 'Hidden' : 'Edit' }))))));
  }
  const close = sheet('Spending categories', el('div', { class: 'card' },
    el('p', { class: 'cap muted', text: 'Tap a category to rename it, change its icon or colour, hide it or remove it. Income, transfers, mortgage and the partner categories stay as they are, because the totals depend on them.' }),
    box, el('div', { class: 'btns' }, el('button', { class: 'btn small', type: 'button', text: 'Add a category', onclick: () => { close(); categorySheet(null); } }))));
}
function categorySheet(x) {
  const isNew = !x; const cur = x ? { ...x } : { name: '', icon: 'dots', color: 'violet' };
  const name = el('input', { id: 'cat-name', class: 'plain', value: cur.name, maxlength: '32', autocomplete: 'off', 'aria-label': 'Category name' });
  const preview = el('span', {});
  const drawPreview = () => { const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); const pth = document.createElementNS(ns, 'path'); pth.setAttribute('d', ICONS[cur.icon]); svg.append(pth); preview.replaceChildren(el('span', { class: 'ci', style: `--c:var(--c-${cur.color})` }, svg)); };
  const iconBtn = (ic) => { const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); const pth = document.createElementNS(ns, 'path'); pth.setAttribute('d', ICONS[ic]); svg.append(pth);
    return el('button', { class: 'pickbtn', type: 'button', 'data-icon': ic, 'aria-label': ic, 'aria-pressed': ic === cur.icon ? 'true' : 'false', onclick: (e) => { cur.icon = ic; icons.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false')); drawPreview(); } }, svg); };
  const icons = el('div', { class: 'picker', role: 'group', 'aria-label': 'Icon' }, Object.keys(ICONS).map(iconBtn));
  const colours = el('div', { class: 'picker', role: 'group', 'aria-label': 'Colour' }, COLOURS.map((col) => el('button', { class: 'pickbtn swatch', type: 'button', 'data-colour': col, 'aria-label': col, 'aria-pressed': col === cur.color ? 'true' : 'false', style: `--c:var(--c-${col})`, onclick: (e) => { cur.color = col; colours.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false')); drawPreview(); } })));
  const hidden = el('input', { type: 'checkbox', id: 'cat-hidden', checked: !!cur.hidden });
  const oneOff = el('input', { type: 'checkbox', id: 'cat-oneoff', checked: !!(cur.oneOff ?? (x && lumpyCats().has(x.name))) });
  drawPreview();
  const body = el('div', { class: 'card' },
    el('div', { style: 'display:flex;gap:10px;align-items:center' }, preview, el('div', { style: 'flex:1;min-width:0' }, name)),
    el('p', { class: 'cap muted', text: 'Icon' }), icons,
    el('p', { class: 'cap muted', text: 'Colour' }), colours,
    el('label', { style: 'display:flex;gap:10px;align-items:flex-start;padding-top:12px' }, oneOff, el('span', {}, 'Count as one-off spending', el('small', { class: 'cap muted', style: 'display:block', text: 'For bills that come once or twice a year, like rego. They\'re left out of everyday spending, so they don\'t throw out the month.' }))),
    isNew ? null : el('label', { style: 'display:flex;gap:10px;align-items:flex-start;padding-top:12px' }, hidden, el('span', {}, 'Hide from category lists', el('small', { class: 'cap muted', style: 'display:block', text: 'Its transactions still count. Use this for a category you no longer need but want to keep the history of.' }))));
  if (!isNew) {
    const others = spendCats().filter((k) => k !== x.name);
    const moveTo = el('select', { id: 'cat-moveto', class: 'month-pick', 'aria-label': 'Move to' }, others.map((k) => el('option', { value: k, selected: k === mapCat('Other') }, k)));
    const removeBox = el('div', { hidden: true },
      fieldRow('Move its transactions to', 'Its rules and budget target move too', moveTo, 'cat-moveto'),
      el('div', { class: 'btns' }, el('button', { class: 'btn small danger', type: 'button', text: `Remove ${x.name}`, onclick: async () => {
        const to = moveTo.value; if (!to) return;
        await saveConfig(await moveCategory(x.name, to, catList().filter((k) => k.name !== x.name)));
        close(); toast(`Removed ${x.name}. Its transactions are now under ${to}.`); categoriesSheet();
      } })));
    if (others.length) body.append(el('div', { class: 'btns' }, el('button', { class: 'btn small', type: 'button', text: 'Remove this category', onclick: (e) => { e.currentTarget.remove(); removeBox.hidden = false; } })), removeBox);
  }
  const close = sheet(isNew ? 'New category' : `Edit ${x.name}`, body, async () => {
    const nm = name.value.trim().replace(/\s+/g, ' ');
    if (!nm) { toast('Give the category a name'); return false; }
    if (catNameTaken(nm, x?.name)) { toast(`There's already a category called ${nm}`); return false; }
    const entry = { name: nm, icon: cur.icon, color: cur.color, oneOff: oneOff.checked, ...(hidden.checked && !isNew ? { hidden: true } : {}) };
    if (isNew) {
      const catMap = { ...(cfg().catMap || {}) }; delete catMap[nm]; // a new category with an old name takes that name back
      // New categories go just above Other, so they're easy to find in lists and on Edit targets.
      const list = [...catList()]; const at = list.findIndex((k) => k.name === mapCat('Other')); list.splice(at < 0 ? list.length : at, 0, entry);
      await saveConfig({ spendCats: list, catMap });
      toast(`Added ${nm}`);
    } else {
      const list = catList().map((k) => (k.name === x.name ? entry : k));
      const wasOneOff = lumpyCats().has(x.name);
      await saveConfig(nm !== x.name ? await moveCategory(x.name, nm, list) : { spendCats: list });
      if (wasOneOff !== entry.oneOff) { await loadAllTx(); for (const [m, rows] of Object.entries(S.tx)) if (S.months[m] && rows.some((t) => t.cat === nm)) await applySummary(m, false); render(); }
      toast(nm !== x.name ? `Renamed ${x.name} to ${nm}` : 'Saved');
    }
    setTimeout(categoriesSheet, 280);
  });
}
const SETUP_ACCOUNTS = [['Everyday account', 'cash', true], ['Savings account', 'cash', true], ['Credit card', 'card', true], ['Super', 'super', true], ['Shares, ETFs and crypto', 'invest', false], ['Home', 'property', false], ['Home loan', 'mortgage', false], ['Offset account', 'offset', false], ['Car', 'vehicle', false], ['Car loan', 'loan', false]];
function setupSheet() {
  const hh = el('select', { id: 'su-hh', class: 'month-pick' }, el('option', { value: 'solo' }, 'Just me'), el('option', { value: 'partner' }, 'Me and a partner'));
  const pRow = fieldRow("Partner's name", 'Shown in the app', el('input', { id: 'su-pname', class: 'plain', autocomplete: 'off' }), 'su-pname'); pRow.hidden = true;
  hh.addEventListener('change', () => { pRow.hidden = hh.value !== 'partner'; });
  const body = el('div', { class: 'card' },
    el('p', { class: 'cap muted', text: 'Two quick questions, then you can import a file from your bank. You can change all of this later.' }),
    fieldRow('Who is this for?', null, hh, 'su-hh'), pRow,
    el('h3', { text: 'What do you want to track?', style: 'margin-top:8px' }),
    ...SETUP_ACCOUNTS.map(([name, , on], i) => el('label', { style: 'display:flex;gap:10px;align-items:center;padding-block:7px;border-top:1px solid var(--line)' }, el('input', { type: 'checkbox', id: 'su-a' + i, checked: on }), name)),
    el('p', { class: 'cap muted', text: 'Add, rename or remove accounts any time in Wealth.' }));
  sheet('Set up Wealth Tracker', body, async () => {
    const partner = hh.value === 'partner';
    const accounts = SETUP_ACCOUNTS.filter((_, i) => $('#su-a' + i).checked).map(([name, type], i) => ({ id: 'a' + Date.now().toString(36) + i, name, type, ownerPct: 100, order: i, ...(type === 'invest' ? { note: 'Value comes from the Invest tab' } : {}) }));
    if (!accounts.length) { toast('Choose at least one thing to track'); return false; }
    const config = { hasPartner: partner, partnerName: partner ? $('#su-pname').value.trim() : '', partnerCards: [], partnerNames: [], rentPayees: [], rules: [], recurring: [], billsMoved: true, goals: [], mortgageShare: partner ? 0.5 : 1, childSupport: 0, everydayTarget: 3000, fixed: { rent: 0, carLoan: 0 }, sinking: [], goal: { cash: 10000 } };
    try { await store.replaceAll({ config, accounts, months: {}, tx: {}, holdings: [] }); } catch { toast("Couldn't save. Try again."); return false; }
    await setMeta('since', new Date().toISOString());
    await reloadAll(); S.month = thisMonth(); fillMonthPick(); go('checkin');
    toast('All set. Import a file from your bank, or key in your balances.');
  }, 'Start');
}

// ---------- mortgage what-if ----------
// Balance, rate, repayment and linked offset for each loan in month m. A shared offset is counted once, against the highest-rate loan.
function loanInputs(accts, m, historic) {
  const used = new Set();
  return [...accts].sort((a, b) => n(b.rate) - n(a.rate)).map((a) => {
    const b = balanceFor(a, m); let offset = 0;
    if (a.offsetId && !used.has(a.offsetId)) { used.add(a.offsetId); const o = S.accounts.find((x) => x.id === a.offsetId); offset = Math.max(0, (o && balanceFor(o, m)?.v) || 0); }
    return { balance: Math.abs(b?.v || 0), rate: historic ? rateAt(a.rateHistory, m, a.rate) : n(a.rate), repayment: n(a.repayment), offset };
  });
}
function dualChart(host, base, scen) {
  host.replaceChildren();
  const W = Math.max(280, host.clientWidth || 320), H = 170, pad = { l: 4, r: 4, t: 12, b: 22 };
  const len = Math.max(base.length, scen.length, 2), hi = Math.max(base[0] || 0, scen[0] || 0, 1);
  const x = (i) => pad.l + (i * (W - pad.l - pad.r)) / (len - 1), y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / hi);
  const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Loan balance over time, now and with your changes');
  const mk = (t, a) => { const e = document.createElementNS(ns, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); svg.append(e); return e; };
  const path = (s) => { const step = Math.max(1, Math.ceil(s.length / 160)); const pts = s.map((v, i) => [i, v]).filter(([i]) => i % step === 0 || i === s.length - 1); return pts.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(''); };
  mk('line', { x1: 0, x2: W, y1: y(0), y2: y(0), stroke: 'var(--line)', 'stroke-width': 1 });
  mk('path', { d: path(base), fill: 'none', stroke: 'var(--muted)', 'stroke-width': 2, 'stroke-dasharray': '5 5', 'stroke-linecap': 'round' });
  mk('path', { d: path(scen), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const lab = (i, anchor, txt) => { const t = mk('text', { x: Math.min(W - 2, Math.max(2, x(i))), y: H - 6, 'text-anchor': anchor }); t.textContent = txt; };
  lab(0, 'start', 'Now'); lab(len - 1, 'end', mLabel(mAdd(thisMonth(), len - 1)));
  if (scen.length < base.length - 6 && scen.length > 12) lab(scen.length - 1, 'middle', mLabel(mAdd(thisMonth(), scen.length - 1)));
  host.append(svg);
}
const fmtSpan = (m) => `${Math.floor(m / 12)}y ${m % 12}m`;
function whatIfSheet(accts) {
  const m = S.month; const loans = loanInputs(accts, m);
  const owing = loans.reduce((s, l) => s + l.balance, 0);
  if (!owing || loans.some((l) => l.balance && (!l.rate || !l.repayment))) { toast('Add a balance, interest rate and repayment for the loan first'); if (accts.length === 1) accountSheet(accts[0]); return; }
  const base = simulate(loans); const out = el('div', {}); const chart = el('div', { class: 'chart' });
  const line = (l, v, cls) => el('div', { class: 'row', style: 'padding-block:6px;border-top:1px solid var(--line)' }, el('span', { text: l }), el('span', { class: 'num ' + (cls || ''), text: v }));
  const when = (s) => (s.paidOff ? mLabel(mAdd(thisMonth(), s.months), true) : 'Never, at this repayment');
  const calc = () => {
    const s = simulate(loans, { extraMonthly: n($('#wi-extra').value), lumpSum: n($('#wi-lump').value), extraOffset: n($('#wi-offset').value) });
    const changed = n($('#wi-extra').value) || n($('#wi-lump').value) || n($('#wi-offset').value);
    out.replaceChildren(line('Paid off, as things are', when(base)), line('Interest from here', base.paidOff ? $0(base.interest) : '—'),
      ...(changed ? [line('Paid off, with your changes', when(s), 'pos'), line('Interest from here', s.paidOff ? $0(s.interest) : '—', 'pos'),
        ...(base.paidOff && s.paidOff ? [line('You save', `${$0(base.interest - s.interest)} and ${fmtSpan(base.months - s.months)}`, 'pos')] : [])] : [el('p', { class: 'cap muted', style: 'padding-top:8px', text: 'Enter an amount above to compare.' })]));
    dualChart(chart, base.series, s.series);
  };
  const inp = (id, label, sub) => { const w = moneyInput(id, null, label); w.querySelector('input').addEventListener('input', calc); return fieldRow(label, sub, w, id); };
  const totalOffset = loans.reduce((s, l) => s + l.offset, 0);
  const notes = [];
  for (const a of accts) {
    if (a.rateType === 'fixed') notes.push(`${a.name} is fixed${a.fixedUntil ? ` until ${mLabel(a.fixedUntil, true)}` : ''}. Extra repayments on a fixed loan can be capped or attract break fees, so check with your lender.`);
    const h = sortHistory(a.rateHistory); if (h.length < 2) continue;
    const bals = []; for (let k = h[1].date.slice(0, 7); k <= m; k = mAdd(k, 1)) { const l = loanInputs([a], k)[0]; if (balanceFor(a, k)) bals.push({ m: k, bal: Math.max(0, l.balance - l.offset) }); }
    const c = rateChangeCost(h, bals);
    if (c && c.months) notes.push(`${a.name}: since the rate moved off ${c.base}% in ${mLabel(c.from.slice(0, 7), true)} (now ${c.now}%), you've paid about ${$0(Math.abs(c.cost))} ${c.cost >= 0 ? 'more' : 'less'} interest over ${c.months} month${c.months > 1 ? 's' : ''}.`);
  }
  const body = el('div', { class: 'card' },
    el('p', { class: 'cap muted', text: `${$0(owing)} owing${totalOffset ? `, with ${$0(totalOffset)} in the offset` : ''}. ${loans.map((l) => `${l.rate}% · ${$0(l.repayment)}/mo`).join(' and ')}.` }),
    inp('wi-extra', 'Extra repayment', 'Each month'), inp('wi-lump', 'One-off lump sum', 'Paid now'), inp('wi-offset', 'Extra in the offset', 'Kept there'),
    out, chart, el('div', { class: 'legend' }, el('span', { style: '--c:var(--muted)', text: 'As things are' }), el('span', { style: '--c:var(--accent)', text: 'With your changes' })),
    ...notes.map((t) => el('p', { class: 'cap muted', text: t })),
    el('p', { class: 'cap muted', text: 'Assumes the rate and repayments stay as they are now. A guide, not financial advice.' }),
    accts.length === 1 ? el('button', { class: 'btn small', type: 'button', text: 'Edit loan details', onclick: () => { $$('.sheet-bg').forEach((b) => b.remove()); accountSheet(accts[0]); } }) : null);
  sheet(accts.length === 1 ? `What if: ${accts[0].name}` : 'What if: all home loans', body);
  setTimeout(calc, 0);
}

// ---------- house ledger ----------
const LEDGER_TYPES = { mortgage: 'Mortgage repayments', rates: 'Council rates', insurance: 'Building insurance', repairs: 'Repairs and maintenance', partner: 'Partner contributions' };
let allTxP = null, allTxDone = false;
// Building insurance is found by payee in the transactions, so the ledger needs every month's transactions loaded.
function ensureAllTx() { if (!allTxP) allTxP = store.getAll('tx').then((all) => { for (const [k, rows] of Object.entries(all)) if (!S.tx[k] && Array.isArray(rows)) { fixRows(rows); S.tx[k] = rows; } }).catch(() => {}).then(() => { allTxDone = true; }); return allTxP; }
function ledgerTotals(house, fy) {
  const lg = house.ledger || {}; const insurers = (lg.insurers || []).map((x) => x.toUpperCase()).filter(Boolean);
  const morts = S.accounts.filter((a) => a.type === 'mortgage');
  const share = 1 - n(cfg().mortgageShare); const lk = loanAcctMap();
  const t = { mortgage: 0, tracked: 0, interest: 0, actual: 0, estimated: false, rates: 0, insurance: 0, repairs: 0, partner: 0, loans: {} };
  for (const m of sortedMonths()) {
    if (fy !== 'all' && fyOf(m + '-01') !== fy) continue;
    const d = S.months[m] || {}; const paid = n(d.mortgagePaid);
    t.mortgage += paid; t.tracked += paid; t.rates += n(d.spend?.[mapCat('Council rates')]); t.repairs += n(d.spend?.[mapCat('Home repairs')]);
    // The partner pays their share of every repayment (Settings > Household, your mortgage share).
    if (partnerOn()) t.partner += paid * share;
    // Interest: what the loan accounts actually charged when their transactions are imported; otherwise an estimate.
    if (has(d.mortgageInterest)) {
      t.interest += n(d.mortgageInterest); t.actual += n(d.mortgageInterest);
      for (const x of S.tx[m] || []) { const a = x.acct && lk.get(x.acct); if (!a || a.type !== 'mortgage') continue; const l = (t.loans[a.id] ||= { name: a.name, paid: 0, interest: 0 }); if (x.amt > 0) l.paid += x.amt; else if (isInterest(x)) l.interest -= x.amt; }
    } else if (paid > 0) { t.estimated = true; t.interest += Math.min(paid, loanInputs(morts, m, true).reduce((s, l) => s + (Math.max(0, l.balance - l.offset) * l.rate) / 1200, 0)); }
    if (insurers.length) for (const x of S.tx[m] || []) if (x.cat === mapCat('Insurance') && x.amt < 0 && insurers.some((p) => ((x.merchant || '') + ' ' + (x.desc || '')).toUpperCase().includes(p))) t.insurance -= x.amt;
  }
  const manual = (lg.manual || []).filter((e) => (fy === 'all' || +e.fy === fy) && e.type in t);
  for (const e of manual) t[e.type] += n(e.amount);
  // Repayments typed in for earlier years get the partner's share too, unless their contribution for that year was typed in.
  if (partnerOn()) for (const e of manual) if (e.type === 'mortgage' && !manual.some((x) => x.type === 'partner' && x.fy === e.fy)) t.partner += n(e.amount) * share;
  t.total = t.mortgage + t.rates + t.insurance + t.repairs; t.net = t.total - t.partner;
  return t;
}
function renderLedger() {
  const card = $('#w-ledger'); const house = S.accounts.find((a) => a.type === 'property');
  card.hidden = !house; if (!house) return;
  const years = [...new Set([...sortedMonths().map((m) => fyOf(m + '-01')), ...((house.ledger?.manual || []).map((e) => +e.fy).filter(Boolean)), fyOf(thisMonth() + '-01')])].sort((a, b) => b - a);
  if (S.ledgerFy !== 'all' && !years.includes(S.ledgerFy)) S.ledgerFy = fyOf(S.month + '-01');
  const sel = el('select', { class: 'month-pick', 'aria-label': 'Financial year', onchange: (e) => { S.ledgerFy = e.target.value === 'all' ? 'all' : +e.target.value; renderLedger(); } },
    [...years.map((y) => [y, fyLabel(y)]), ['all', 'All years']].map(([v, l]) => el('option', { value: v, selected: v === S.ledgerFy }, l)));
  const t = ledgerTotals(house, S.ledgerFy);
  const row = (l, sub, v, cls) => el('div', { class: 'row' }, el('span', {}, l, sub ? el('small', { class: 'cap muted', style: 'display:block', text: sub }) : null), el('span', { class: 'num ' + (cls || ''), text: v }));
  const hasInsurer = (house.ledger?.insurers || []).length > 0;
  card.replaceChildren(el('div', { class: 'row' }, el('h2', { text: 'House ledger' }), el('button', { class: 'btn small', type: 'button', text: 'Edit', onclick: () => ledgerSheet(house) })),
    el('div', { class: 'row' }, el('span', { class: 'cap muted', text: `Paid toward ${house.name}` }), sel),
    el('div', { class: 'list' },
      row(LEDGER_TYPES.mortgage, t.tracked > 0 ? `${t.estimated ? 'About ' : ''}${$0(t.interest)} interest and ${$0(Math.max(0, t.tracked - t.interest))} off the loan${t.estimated && t.actual ? `. ${$0(t.actual)} of the interest is from your loan accounts, the rest estimated` : ''}` : 'Import your home loan accounts\' transactions to count every repayment', $0(t.mortgage)),
      ...Object.values(t.loans).filter(() => Object.keys(t.loans).length > 1).map((l) => el('div', { class: 'row', style: 'padding-left:12px' }, el('span', { class: 'cap' }, l.name, el('small', { class: 'cap muted', style: 'display:block', text: `${$0(l.interest)} interest, ${$0(Math.max(0, l.paid - l.interest))} off the loan` })), el('span', { class: 'num cap', text: $0(l.paid) }))),
      row(LEDGER_TYPES.rates, null, $0(t.rates)),
      row(LEDGER_TYPES.insurance, hasInsurer ? null : 'Add your insurer under Edit to count it', $0(t.insurance)),
      row(LEDGER_TYPES.repairs, `Spending filed as ${mapCat('Home repairs')}`, $0(t.repairs))),
    el('div', { class: 'row', style: 'padding-top:8px;border-top:1px solid var(--line)' }, el('strong', { text: 'Total paid' }), el('strong', { class: 'num', text: $0(t.total) })),
    !partnerOn() ? null : el('div', { class: 'row' }, el('span', {}, `${pName()}'s share`, el('small', { class: 'cap muted', style: 'display:block', text: `${pct(1 - n(cfg().mortgageShare))} of the mortgage repayments` })), el('span', { class: 'num', text: '−' + $0(t.partner).replace('−', '') })),
    el('div', { class: 'row' }, el('strong', { text: 'Your net contribution' }), el('strong', { class: 'num', text: $0(t.net) })),
    el('p', { class: 'cap muted', text: `From your check-ins and imported transactions, plus anything you add under Edit. Repayments and interest come from your home loan accounts' own transactions when they're imported${t.estimated ? '; for other months, interest is estimated from the loan balance and rate' : ''}.` }));
  if (!allTxDone) ensureAllTx().then(() => { if (S.view === 'wealth') renderLedger(); });
}
function ledgerSheet(house) {
  const lg = clone(house.ledger || {}); const items = (lg.manual || []).map((e) => ({ ...e })); const box = el('div', {});
  const draw = () => box.replaceChildren(...items.map((e) => el('div', { style: 'display:flex;gap:8px;padding-block:6px;align-items:center' },
    el('input', { class: 'plain', style: 'flex:0 0 4.6rem', inputmode: 'numeric', value: e.fy || '', placeholder: 'Year', 'aria-label': 'Financial year ending', oninput: (ev) => { e.fy = parseInt(ev.target.value, 10) || ''; } }),
    el('select', { class: 'month-pick', style: 'flex:1;min-width:0', 'aria-label': 'Type of cost', onchange: (ev) => { e.type = ev.target.value; } }, Object.entries(LEDGER_TYPES).map(([k, v]) => el('option', { value: k, selected: e.type === k }, v))),
    el('div', { class: 'money', style: 'flex:0 0 7rem' }, el('input', { type: 'text', inputmode: 'decimal', value: e.amount || '', placeholder: '0', 'aria-label': 'Amount', oninput: (ev) => { e.amount = n(ev.target.value); } })))),
    el('button', { class: 'btn small', type: 'button', text: 'Add an earlier amount', onclick: () => { items.push({ fy: fyOf(thisMonth() + '-01') - 1, type: 'mortgage', amount: 0 }); draw(); } }));
  draw();
  const body = el('div', { class: 'card' },
    fieldRow('Building insurer', 'Name as it appears on your statement, comma separated', el('input', { id: 'lg-ins', class: 'plain', value: (lg.insurers || []).join(', '), autocapitalize: 'characters' }), 'lg-ins'),
    el('h3', { text: 'Earlier amounts', style: 'margin-top:8px' }),
    el('p', { class: 'cap muted', text: 'For years before the app has your transactions. Enter the year the financial year ended (2025 for 2024–25), the type and the total. Clear an amount to remove it.' }), box);
  sheet('House ledger', body, async () => {
    house.ledger = { insurers: listVal($('#lg-ins').value), manual: items.filter((e) => +e.fy > 1990 && n(e.amount) > 0).map((e) => ({ fy: +e.fy, type: e.type, amount: n(e.amount) })) };
    await writeDoc('accounts/' + house.id, { ...house }); render(); toast('Saved');
  });
}

// ---------- tax year: dividends and sales ----------
const dmy = (d) => d.split('-').reverse().join('/');
// A money box whose placeholder says what it's for, for forms without separate labels.
const mi = (id, ph) => { const w = moneyInput(id, null, ph); w.querySelector('input').placeholder = ph; return w; };
function holdingTaxSections(h, lots, keep, draw) {
  h.divPayments ||= []; h.sales ||= [];
  const today = new Date().toISOString().slice(0, 10);
  const del = (label, fn) => el('td', {}, el('button', { class: 'btn small', type: 'button', text: '×', 'aria-label': label, onclick: () => { keep(); fn(); draw(); } }));
  const th = (...xs) => el('thead', {}, el('tr', {}, xs.map((x) => el('th', { text: x }))));
  const byDate = (arr) => arr.map((x, i) => [x, i]).sort((a, b) => b[0].date.localeCompare(a[0].date));
  const gainBy = {}; for (const d of matchParcels({ ...h, lots }).disposals) gainBy[d.saleDate] = (gainBy[d.saleDate] || 0) + d.gain;
  const lastFr = h.divPayments.length ? h.divPayments[h.divPayments.length - 1].franked : (h.kind === 'crypto' ? 0 : 100);
  return [
    el('h3', { text: 'Dividends', style: 'margin-top:8px' }),
    h.divPayments.length ? el('div', { style: 'overflow-x:auto;max-height:14rem' }, el('table', { class: 'lots' }, th('Date', 'Cash', 'Franked', 'Credit', ''),
      el('tbody', {}, byDate(h.divPayments).map(([p, i]) => el('tr', {}, el('td', { text: dmy(p.date) }), el('td', { class: 'num', text: $2(n(p.amount)) }), el('td', { class: 'num', text: n(p.franked) + '%' }), el('td', { class: 'num', text: $2(frankingCredit(p.amount, p.franked, h.companyTax)) }), del('Remove dividend', () => h.divPayments.splice(i, 1))))))) : el('p', { class: 'cap muted', text: 'No dividends recorded.' }),
    el('div', { class: 'field' }, el('input', { id: 'nd-date', class: 'plain', type: 'date', 'aria-label': 'Date paid', value: today }), mi('nd-amt', 'Cash')),
    fieldRow('Franked', '% shown on your dividend statement', el('input', { id: 'nd-fr', class: 'plain', inputmode: 'decimal', value: lastFr }), 'nd-fr'),
    fieldRow('Units reinvested', 'If any. A purchase is added for you', el('input', { id: 'nd-units', class: 'plain', inputmode: 'decimal' }), 'nd-units'),
    el('button', { class: 'btn small', type: 'button', text: 'Add dividend', onclick: () => {
      const amt = n($('#nd-amt').value), units = n($('#nd-units').value), date = $('#nd-date').value || today; if (!(amt > 0)) { toast('Enter the cash amount'); return; }
      const fr = Math.min(100, Math.max(0, n($('#nd-fr').value)));
      keep(); h.divPayments.push({ date, amount: amt, franked: fr, ...(units > 0 ? { units } : {}) }); h.divPayments.sort((a, b) => a.date.localeCompare(b.date));
      if (units > 0) lots.push({ date, units, price: amt / units, fee: 0, drp: true });
      draw();
    } }),
    el('h3', { text: 'Sales', style: 'margin-top:8px' }),
    h.sales.length ? el('div', { style: 'overflow-x:auto;max-height:14rem' }, el('table', { class: 'lots' }, th('Date', 'Units', 'Price', 'Gain', ''),
      el('tbody', {}, byDate(h.sales).map(([s, i]) => el('tr', {}, el('td', { text: dmy(s.date) }), el('td', { class: 'num', text: fmtUnits(n(s.units)) }), el('td', { class: 'num', text: fmtPrice(n(s.price)) }), el('td', { class: 'num ' + ((gainBy[s.date] || 0) >= 0 ? 'pos' : 'neg'), text: sgn(gainBy[s.date] || 0) }), del('Remove sale', () => h.sales.splice(i, 1))))))) : el('p', { class: 'cap muted', text: 'No sales recorded.' }),
    el('div', { class: 'field' }, el('input', { id: 'ns-date', class: 'plain', type: 'date', 'aria-label': 'Date sold', value: today }), el('input', { id: 'ns-units', class: 'plain', inputmode: 'decimal', placeholder: 'Units', 'aria-label': 'Units sold' })),
    el('div', { class: 'field' }, mi('ns-price', 'Price per unit'), mi('ns-fee', 'Brokerage')),
    fieldRow('Parcels sold', 'Which purchases the sale comes from', el('select', { id: 'ns-method', class: 'month-pick' }, [['fifo', 'Oldest first'], ['maxcost', 'Highest cost first'], ['lifo', 'Newest first']].map(([v, l]) => el('option', { value: v }, l))), 'ns-method'),
    el('button', { class: 'btn small', type: 'button', text: 'Add sale', onclick: () => {
      const u = n($('#ns-units').value), p = n($('#ns-price').value), date = $('#ns-date').value || today; if (!u || !p) { toast('Enter units and price'); return; }
      const sale = { date, units: u, price: p, fee: n($('#ns-fee').value), method: $('#ns-method').value };
      keep(); h.sales.push(sale);
      if (matchParcels({ ...h, lots }).unmatched > 1e-9) { h.sales.pop(); toast(`You held fewer than ${fmtUnits(u)} units on that date`); return; }
      draw();
    } }),
  ];
}
function renderTax() {
  const box = $('#i-tax'); if (!box) return;
  const years = fyList(S.holdings, new Date().toISOString().slice(0, 10)); if (!years.includes(S.fy)) S.fy = years[0];
  const s = fySummary(S.holdings, S.fy);
  const sel = el('select', { class: 'month-pick', id: 'tax-fy', 'aria-label': 'Financial year', onchange: (e) => { S.fy = +e.target.value; renderTax(); } }, years.map((y) => el('option', { value: y, selected: y === S.fy }, fyLabel(y))));
  const line = (l, v, cls, strong) => el('div', { class: 'row', style: 'padding-block:6px;border-top:1px solid var(--line)' }, el(strong ? 'strong' : 'span', { text: l }), el(strong ? 'strong' : 'span', { class: 'num ' + (cls || ''), text: v }));
  box.replaceChildren(el('div', { class: 'row' }, el('h2', { text: 'Tax year' }), sel),
    el('h3', { text: 'Dividends' }),
    ...(s.dividends.length ? [line('Cash dividends', $2(s.cash)), line('Franking credits', $2(s.credits)), line('Grossed-up income', $2(s.grossed), '', true)] : [el('p', { class: 'cap muted', text: 'No dividends recorded in this year. Add them on each holding, or import a CSV.' })]),
    el('h3', { text: 'Capital gains', style: 'margin-top:8px' }),
    ...(s.disposals.length ? [
      el('div', { class: 'list' }, s.disposals.map((d) => el('div', { class: 'row' }, el('span', {}, `${d.ticker} · ${fmtUnits(d.units)} sold ${dmy(d.saleDate)}`, el('small', { class: 'cap muted', style: 'display:block', text: `Bought ${dmy(d.lotDate)} · ${d.discount ? 'held over 12 months' : 'held 12 months or less'}` })), el('span', { class: 'num ' + (d.gain >= 0 ? 'pos' : 'neg'), text: sgn(d.gain, $2) })))),
      line('Gains with the 50% discount', $2(s.discGains)), line('Other gains', $2(s.otherGains)), line('Losses', $2(s.losses)), line('Net capital gain', $2(s.net), '', true),
      ...(s.carried > 0 ? [line('Loss to carry forward', $2(s.carried))] : []),
    ] : [el('p', { class: 'cap muted', text: 'No sales recorded in this year. Add a sale on the holding when you sell.' })]),
    el('div', { class: 'btns', style: 'margin-top:8px' },
      el('button', { class: 'btn small primary', type: 'button', text: 'Export CSV', onclick: async () => { try { await downloadFile(`wealth-tracker-tax-${fyLabel(s.fy).replace('–', '-')}.csv`, taxCsv(s), 'text/csv', 'Save your tax summary'); toast('Tax summary exported'); } catch { toast("Couldn't export. Try again."); } } }),
      el('button', { class: 'btn small', type: 'button', 'data-pick': 'divIn', text: 'Import dividends CSV' })),
    el('p', { class: 'cap muted', text: 'For 1 July to 30 June. Losses come off gains before the discount. Estimates to check against your statements; not tax advice.' }));
}
async function importDividends(file) {
  let rows; try { rows = parseDividendRows(parseCSV(await file.text()), parseDate); } catch { rows = []; }
  if (!rows.length) { toast('No dividends found. The file needs Date, Ticker and Amount columns.'); return; }
  let added = 0; const missing = new Set(), touched = new Set();
  for (const r of rows) {
    const h = S.holdings.find((x) => x.ticker === r.ticker); if (!h) { missing.add(r.ticker); continue; }
    h.divPayments ||= [];
    if (h.divPayments.some((p) => p.date === r.date && Math.abs(n(p.amount) - r.amount) < 0.005)) continue;
    h.divPayments.push({ date: r.date, amount: r.amount, franked: r.franked, ...(r.units ? { units: r.units } : {}) }); touched.add(h); added++;
  }
  for (const h of touched) { h.divPayments.sort((a, b) => a.date.localeCompare(b.date)); await writeDoc('holdings/' + h.id, { ...h }); }
  render();
  toast(`${added} dividend${added === 1 ? '' : 's'} added` + (missing.size ? `. Not in your holdings: ${[...missing].join(', ')}` : ''));
}

// ---------- reminders (Android app) ----------
const ordinal = (n) => { const sfx = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (sfx[(v - 20) % 10] || sfx[v] || sfx[0]); };
const reminderSettings = () => ({ ...DEFAULT_REMINDERS, ...(cfg().reminders || {}) });
const fmtWhen = (d) => d.toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
// Cancels our pending notifications and schedules the plan. Returns { status, next } where status is 'off', 'set', 'denied' or 'error'.
async function syncReminders(askPermission = false) {
  const LN = NATIVE && plugin('LocalNotifications'); if (!LN) return { status: 'off' };
  try {
    const pending = (await LN.getPending())?.notifications || [];
    const ours = pending.filter((n) => isOurs(Number(n.id))).map((n) => ({ id: Number(n.id) }));
    if (ours.length) await LN.cancel({ notifications: ours });
    const plan = planReminders(reminderSettings(), new Date(), S.meta.lastBackup || S.meta.since);
    if (!plan.length) return { status: 'off' };
    let perm = await LN.checkPermissions();
    if (perm.display !== 'granted' && askPermission) perm = await LN.requestPermissions();
    if (perm.display !== 'granted') return { status: 'denied' };
    try { await LN.createChannel({ id: 'reminders', name: 'Reminders', description: 'Month-end check-in and backup reminders', importance: 3 }); } catch {}
    await LN.schedule({ notifications: plan.map((r) => ({
      id: r.id, title: r.title, body: r.body, channelId: 'reminders',
      schedule: { at: r.at, allowWhileIdle: true }, isExactNotification: false, // a few minutes late is fine; no exact-alarm permission needed
      smallIcon: 'ic_stat_wealth', iconColor: '#6b4eff', extra: { view: r.view, action: r.action || null },
    })) });
    return { status: 'set', next: plan[0].at };
  } catch { return { status: 'error' }; }
}
function remindersCard() {
  const r = reminderSettings();
  if (!NATIVE) return el('div', { class: 'card' }, el('h2', { text: 'Reminders' }), el('p', { class: 'cap muted', text: "Reminder notifications work in the Android app, where they're scheduled on your phone. Here, Home shows a backup reminder when one is due." }));
  const whenSel = el('select', { id: 'rm-checkin', class: 'month-pick' },
    [['off', 'Off'], ['last', 'Last day of the month'], ['first', '1st of the month'], ...Array.from({ length: 28 }, (_, i) => [String(i + 1), `On the ${ordinal(i + 1)}`])]
      .map(([v, l]) => el('option', { value: v, selected: r.checkin === v }, l)));
  const backupSel = el('select', { id: 'rm-backup', class: 'month-pick' }, [['off', 'Off'], ['on', '30 days after my last backup']].map(([v, l]) => el('option', { value: v, selected: r.backup === v }, l)));
  const status = el('p', { class: 'cap muted', id: 'rm-status' });
  return el('div', { class: 'card' }, el('h2', { text: 'Reminders' }),
    el('p', { class: 'cap muted', text: 'Notifications are set on this phone. Nothing is sent anywhere.' }),
    fieldRow('Month-end check-in', 'Opens Check-in when tapped', whenSel, 'rm-checkin'),
    fieldRow('Backup reminder', null, backupSel, 'rm-backup'),
    fieldRow('Time', 'For both reminders', el('input', { id: 'rm-time', class: 'plain', type: 'time', value: r.time }), 'rm-time'),
    status,
    el('div', { class: 'btns' }, el('button', { class: 'btn primary small', type: 'button', text: 'Save reminders', onclick: async () => {
      await saveConfig({ reminders: { checkin: $('#rm-checkin').value, backup: $('#rm-backup').value, time: $('#rm-time').value || '19:00' } });
      const res = await syncReminders(true);
      const msg = res.status === 'set' ? `Reminders set. Next: ${fmtWhen(res.next)}.`
        : res.status === 'off' ? 'Reminders are off.'
        : res.status === 'denied' ? 'Notifications are off for Wealth Tracker. Turn them on in Android Settings > Apps > Wealth Tracker > Notifications, then save again.'
        : "Couldn't set the reminders. Try again.";
      status.textContent = msg; toast(msg);
    } })));
}

// ---------- routing ----------
function fillMonthPick() {
  const sel = $('#monthPick'); const set = new Set(sortedMonths()); set.add(thisMonth()); set.add(mAdd(thisMonth(), -1)); if (S.month) set.add(S.month);
  const list = [...set].sort().reverse(); sel.replaceChildren(...list.map((m) => el('option', { value: m, selected: m === S.month }, mLabel(m, true))));
}
const VIEWS = ['home', 'checkin', 'spend', 'budget', 'invest', 'wealth'];
function go(view) {
  const from = S.view; const dir = VIEWS.indexOf(view) - VIEWS.indexOf(from);
  S.view = view; $('#topTitle').textContent = { home: 'Home', checkin: 'Check-in', spend: 'Spending', budget: 'Budget', invest: 'Invest', wealth: 'Wealth' }[view] || 'Home';
  $$('[data-view]').forEach((s) => { s.hidden = s.dataset.view !== view; });
  $$('.tab').forEach((t) => t.setAttribute('aria-current', t.dataset.tab === view ? 'page' : 'false'));
  try { localStorage.setItem('bm-view', view); } catch {}
  if (location.hash.slice(1) !== view) history.replaceState(null, '', '#' + view);
  const sec = $(`section[data-view="${view}"]`);
  if (from !== view && !calm()) { sec.classList.remove('from-left', 'from-right'); void sec.offsetWidth; sec.classList.add(dir < 0 ? 'from-left' : 'from-right'); }
  playIntro(sec);
  render(true); window.scrollTo(0, 0);
}
function render(force) {
  if (!S.month) return;
  if (S.view === 'home') renderHome();
  else if (S.view === 'checkin') { if (force) renderCheckin(true); }
  else if (S.view === 'spend') renderSpend();
  else if (S.view === 'budget') renderBudget();
  else if (S.view === 'wealth') renderWealth();
  else if (S.view === 'invest') { renderInvest(); if (force && S.ready.months) maybeAutoRefresh(); }
}

// ---------- events ----------
$$('.tab').forEach((t) => t.addEventListener('click', () => { if (t.dataset.tab !== S.view) buzz(); go(t.dataset.tab); }));
$$('section[data-view]').forEach((sec) => sec.addEventListener('animationend', (e) => { if (e.target === sec) sec.classList.remove('from-left', 'from-right'); }));
// Toggles and segmented buttons give a small tick.
document.addEventListener('click', (e) => { if (e.target.closest?.('button.pill, .seg button, .chip')) buzz(); }, true);

// Swipe left or right to move between tabs.
(() => {
  let sx = 0, sy = 0, st = 0, ok = false;
  const blocked = (t) => {
    if (document.querySelector('.sheet-bg')) return true;
    if (t.closest?.('input, select, textarea, .chart, .seg, .tabs, [data-noswipe]')) return true;
    for (let n = t; n && n !== document.body; n = n.parentElement) { if (n.scrollWidth > n.clientWidth + 2) { const ox = getComputedStyle(n).overflowX; if (ox === 'auto' || ox === 'scroll') return true; } }
    return false;
  };
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { ok = false; return; }
    const p = e.touches[0]; sx = p.clientX; sy = p.clientY; st = Date.now();
    ok = sx > 24 && sx < window.innerWidth - 24 && !blocked(e.target); // leave the screen edges to Android's back gesture
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!ok) return; ok = false;
    const p = e.changedTouches[0]; const dx = p.clientX - sx, dy = p.clientY - sy;
    if (Date.now() - st > 700 || Math.abs(dx) < 70 || Math.abs(dx) < 2 * Math.abs(dy)) return;
    const i = VIEWS.indexOf(S.view) + (dx < 0 ? 1 : -1);
    if (i >= 0 && i < VIEWS.length) { buzz(); go(VIEWS[i]); }
  }, { passive: true });
})();
$('#monthPick').addEventListener('change', (e) => { S.month = e.target.value; S.draft = null; S.catFilter = null; render(true); });
$('#pdfIn').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importAccountPdf(f); });
let sq; $('#s-search').addEventListener('input', (e) => { clearTimeout(sq); sq = setTimeout(() => { S.search = e.target.value; renderSpend(); }, 180); });
$('#s-dupes').addEventListener('click', duplicatesSheet);
$('#s-sort').addEventListener('click', () => { S.sort = S.sort === 'amount' ? 'date' : 'amount'; renderSpend(); });
$('#replaceIn').addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) replaceFiles(fs); });
$('#csvIn').addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) importFiles(fs); });
$('#divIn').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importDividends(f); });
$('#restoreIn').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) restoreFromFile(f); });
// File inputs are hidden; any button with data-pick="<input id>" opens that picker.
document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-pick]'); if (b) $('#' + b.dataset.pick)?.click(); });
$('#settingsBtn').addEventListener('click', settingsSheet);
$('#c-save').addEventListener('click', async () => { const m = S.month; const d = S.draft.d; d.notes = $('#c-notes').value.trim(); d.updatedAt = new Date().toISOString(); S.months[m] = clone(d); if (await writeDoc('months/' + m, S.months[m])) { S.draft.dirty = false; toast(`${mLabel(m, true)} saved`); } fillMonthPick(); });
$('#c-reset').addEventListener('click', () => { renderCheckin(true); toast('Changes undone'); });
$('#c-notes').addEventListener('input', (e) => { if (S.draft) { S.draft.dirty = true; S.draft.d.notes = e.target.value; } });
$('#c-addacct').addEventListener('click', () => accountSheet(null));
$('#w-add').addEventListener('click', () => accountSheet(null));
$('#b-edit').addEventListener('click', targetsSheet);
$('#b-sinkedit').addEventListener('click', () => recurringSheet(null, { every: 'year' }));
$('#b-fixedit').addEventListener('click', fixedSheet);
$('#w-goaledit').addEventListener('click', () => goalSheet(null));
$('#h-safe').addEventListener('click', () => go('budget'));
$('#h-safe').addEventListener('keydown', (e) => { if (e.key === 'Enter') go('budget'); });
$('#i-prices').addEventListener('click', pricesSheet);
$('#i-refresh').addEventListener('click', () => refreshFromSheet(true));
$('#i-add').addEventListener('click', () => holdingSheet(null));
let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (S.view === 'home') renderHome(); }, 150); });

// ---------- boot ----------
function pickStartMonth() { const ms = sortedMonths(); return ms.length ? ms[ms.length - 1] : mAdd(thisMonth(), -1); }
function onReady() {
  if (!S.month) { S.month = pickStartMonth(); }
  fillMonthPick(); playIntro($(`section[data-view="${S.view}"]`)); render(S.view !== 'checkin' || !S.draft?.dirty);
}
// Older setups: yearly bills (config.sinking) become yearly recurring charges, asked for their due date in Budget, and
// the single cash goal (config.goal) becomes the first savings goal. Runs once; restoring an older backup runs it again.
async function migrateConfig() {
  const c = S.config; if (!c) return; let changed = false;
  if (!c.billsMoved) {
    const old = Array.isArray(c.sinking) ? c.sinking : OLD_SINKING;
    const add = old.filter((x) => String(x?.name || '').trim() && n(x.yearly) > 0).map((x, i) => ({ id: 'r' + Date.now().toString(36) + i, name: x.name.trim(), amount: n(x.yearly), every: 'year', next: null, words: '' }));
    c.recurring = [...(c.recurring || []), ...add]; c.sinking = []; c.billsMoved = true; changed = true;
  }
  if (Array.isArray(c.spendCats) && c.spendCats.some((x) => x.oneOff === undefined)) {
    const fromLumpy = new Map(); for (const k of LUMPY_CATS) { let v = k; for (let i = 0; i < 10 && c.catMap?.[v]; i++) v = c.catMap[v]; if (v !== k) fromLumpy.set(v, k); }
    const wrong = [];
    c.spendCats = c.spendCats.map((x) => {
      if (x.oneOff !== undefined) return x;
      const orig = fromLumpy.get(x.name); const renamed = orig && CAT_LOOK[orig][0] === x.icon && CAT_LOOK[orig][1] === x.color;
      if (orig && !renamed) wrong.push(x.name);
      return { ...x, oneOff: LUMPY_CATS.has(x.name) || !!renamed };
    });
    c.oneOffFix = wrong; changed = true;
  }
  if (!Array.isArray(c.goals)) { const cash = n((c.goal || DEFAULT_CONFIG.goal).cash); c.goals = cash > 0 ? [{ id: 'g1', name: 'Cash savings', target: cash, date: null, source: 'cash' }] : []; changed = true; }
  if (changed) { try { await store.put('config', 'app', clone(c)); } catch {} }
}
async function loadState() {
  const [config, accounts, months, holdings, meta] = await Promise.all([store.get('config', 'app'), store.getAll('accounts'), store.getAll('months'), store.getAll('holdings'), store.getAll('meta')]);
  S.config = config ?? null; S.accounts = Object.values(accounts); S.months = months; S.holdings = Object.values(holdings); S.tx = {}; S.meta = meta || {};
  S.draft = null; S.catFilter = null; allTxP = null; allTxDone = false;
  await migrateConfig();
  if (S.config?.rules?.some((r) => fixCat(r.cat) !== r.cat)) { S.config.rules = S.config.rules.map((r) => ({ ...r, cat: fixCat(r.cat) })); await store.put('config', 'app', clone(S.config)); }
  S.ready = { config: true, accounts: true, months: true };
  // Months saved before marked purchases moved to the partner's card total (v2), or before loan accounts' own transactions
  // were read as repayments and interest (v3), are worked out again, once. Loan rows still on an older category are refiled.
  ensureAllTx().then(async () => {
    let any = false; const lk = loanAcctMap();
    const fix = S.config?.oneOffFix || [];
    if (fix.length) { for (const [m, rows] of Object.entries(S.tx)) if (S.months[m] && rows.some((t) => fix.includes(t.cat))) { await applySummary(m, false); any = true; } S.config.oneOffFix = []; await writeDoc('app/config', S.config); }
    for (const [m, rows] of Object.entries(S.tx)) {
      if (!S.months[m] || n(S.months[m].sumV) >= 3) continue;
      const loanRows = rows.filter((t) => t.acct && lk.has(t.acct));
      if (!loanRows.length && !rows.some((t) => t.partner)) continue; // split purchases are new, so no older month has one
      for (const t of loanRows) if (!t.userCat) t.cat = lk.get(t.acct).type === 'mortgage' ? 'Mortgage' : 'Car loan';
      if (loanRows.length) await writeDoc('tx/' + m, { rows });
      await applySummary(m, false); any = true;
    }
    if (any) render();
  });
}
async function reloadAll() { await loadState(); S.month = pickStartMonth(); fillMonthPick(); render(true); }
(async function start() {
  let v = location.hash.slice(1); if (!['home', 'checkin', 'spend', 'budget', 'invest', 'wealth'].includes(v)) { try { v = localStorage.getItem('bm-view') || 'home'; } catch { v = 'home'; } }
  S.month = mAdd(thisMonth(), -1); fillMonthPick(); go(v); S.month = null;
  window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h && h !== S.view && ['home', 'checkin', 'spend', 'budget', 'invest', 'wealth'].includes(h)) go(h); });
  try { await loadState(); setSave('Saved on this device'); }
  catch { setSave('Storage unavailable'); toast("This browser won't let the app store data. Private browsing can cause this."); S.ready = { config: true, accounts: true, months: true }; }
  if (hasData() && !S.meta.since) await setMeta('since', new Date().toISOString());
  onReady();
  S.persisted = await store.persist();
  // The Android app ships its files inside the APK, so it needs no service worker.
  if (!NATIVE && 'serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
  if (NATIVE) {
    plugin('LocalNotifications')?.addListener('localNotificationActionPerformed', (e) => {
      const x = e?.notification?.extra || {};
      if (x.view) go(x.view);
      if (x.action === 'backup') settingsSheet();
    });
    syncReminders(); // re-plan the next 12 months every time the app opens
  }
  if (NATIVE) plugin('App')?.addListener('backButton', () => {
    // Back closes an open panel, then returns to Home, then leaves the app.
    const open = $$('.sheet-bg').pop();
    if (open) { open.querySelector('.sheet .row .btn')?.click(); return; }
    if (S.view !== 'home') { go('home'); return; }
    plugin('App').exitApp();
  });
})();
