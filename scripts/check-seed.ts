// One-off integrity check for the marketplace seed. Run with:
//   node --experimental-strip-types scripts/check-seed.ts
import { MARKETPLACE_PROVIDER_SEED, countDistinctSeedProviders } from '../src/lib/marketplace/marketplace-seed.ts';
import { MARKETPLACE_CATEGORIES, MARKETPLACE_FREE_STATUS, isValidCategory, isValidFreeStatus } from '../src/lib/marketplace/marketplace-constants.ts';

const total = MARKETPLACE_PROVIDER_SEED.length;
const distinct = countDistinctSeedProviders();

console.log('=== Marketplace seed integrity ===');
console.log('Total entries:        ', total);
console.log('Distinct slugs:       ', distinct);
console.log('Duplicates:           ', total - distinct);
console.log('Meets 200+ requirement:', total >= 200 ? 'YES ✓' : 'NO ✗');

// Category coverage
const byCat: Record<string, number> = {};
for (const p of MARKETPLACE_PROVIDER_SEED) {
  if (!isValidCategory(p.category)) {
    console.log(`  ✗ INVALID category "${p.category}" on ${p.slug}`);
  }
  byCat[p.category] = (byCat[p.category] || 0) + 1;
}
console.log('\n=== Per-category counts ===');
for (const c of MARKETPLACE_CATEGORIES) {
  console.log(`  ${c.padEnd(12)} ${byCat[c] || 0}`);
}

// Free-status coverage
const byFs: Record<string, number> = {};
let noWebsite = 0;
let unverified = 0;
for (const p of MARKETPLACE_PROVIDER_SEED) {
  if (!isValidFreeStatus(p.freeStatus)) {
    console.log(`  ✗ INVALID freeStatus "${p.freeStatus}" on ${p.slug}`);
  }
  byFs[p.freeStatus] = (byFs[p.freeStatus] || 0) + 1;
  if (!p.website || !/^https?:\/\//.test(p.website)) noWebsite++;
  if (p.verificationStatus === 'unverified') unverified++;
}
console.log('\n=== Per-free-status counts ===');
for (const f of MARKETPLACE_FREE_STATUS) {
  console.log(`  ${f.padEnd(14)} ${byFs[f] || 0}`);
}
console.log('\nEntries with no valid https website:', noWebsite);
console.log('Entries marked unverified:           ', unverified);

// Duplicate-name check (case-insensitive) — names may repeat only across
// genuinely distinct products (e.g. "Google Tag Manager" listed under seo
// and ads is a re-listing, which we flag).
const nameMap: Record<string, string[]> = {};
for (const p of MARKETPLACE_PROVIDER_SEED) {
  const k = p.name.toLowerCase();
  (nameMap[k] ||= []).push(p.slug);
}
const dupNames = Object.entries(nameMap).filter(([, slugs]) => slugs.length > 1);
if (dupNames.length > 0) {
  console.log('\n=== Duplicate display names (review) ===');
  for (const [name, slugs] of dupNames) {
    console.log(`  "${name}": ${slugs.join(', ')}`);
  }
}
