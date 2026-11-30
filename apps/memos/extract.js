/**
 * Provenance tool for the Memos gallery entry - converter step.
 *
 * Memos commits its fresh-install schema as one SQL file per driver
 * (`store/migration/postgres/LATEST.sql` - the project's own README says
 * fresh installations use it). This converts it to importer-shaped SQL:
 *
 *   - column-level `PRIMARY KEY` / `UNIQUE` re-emitted as table-level
 *     constraint lines (the importer reads both, but table-level is the
 *     dump shape every other entry uses)
 *   - the standalone `CREATE UNIQUE INDEX` folded into an inline UNIQUE
 *     (single-column; Memos ships 1)
 *   - standalone `CREATE INDEX` (8 secondary) dropped - not modeled
 *   - composite table-level PK/UNIQUE kept in the file? No: skipped with
 *     warnings (the import models single-column keys), counted in provenance
 *   - CHECK tails on column lines stripped with a warning (not modeled)
 *   - quoted identifiers preserved verbatim (`"user"` stays quoted - the
 *     importer reads quoted names positionally)
 *
 * Usage: node extract.js > work/memos-26.11.3-import.sql
 */

const fs = require('fs');
const src = fs.readFileSync(__dirname + '/work/memos-26.11.3.sql', 'utf8').replace(/\r/g, '');

const tables = new Map(); // name -> { lines: [], constraints: [] }
const warnings = [];
let pkMoved = 0, uqMoved = 0, uqIdxInlined = 0, idxDropped = 0, checksStripped = 0, skippedComposite = 0;

const stripKey = (line, key) => line.replace(new RegExp('\\s*' + key + '\\b'), '').trimEnd();

const lines = src.split('\n');
let i = 0;
while (i < lines.length) {
  const line = lines[i];

  const ct = line.match(/^CREATE TABLE ("?[a-zA-Z0-9_]+"?) \($/);
  if (ct) {
    const name = ct[1];
    const block = { name, lines: [], constraints: [] };
    tables.set(name, block);
    i++;
    while (i < lines.length && !/^\)/.test(lines[i])) {
      const l = lines[i].trim();
      if (l) block.lines.push(l.replace(/,\s*$/, ''));
      i++;
    }
    i++; // closer
    continue;
  }

  // standalone index statements (may span lines until `;`)
  if (/^CREATE (UNIQUE )?INDEX /.test(lines[i])) {
    let stmt = lines[i];
    while (i < lines.length && !/;\s*$/.test(stmt)) {
      i++;
      stmt += ' ' + lines[i].trim();
    }
    const uq = stmt.match(/^CREATE UNIQUE INDEX \S+ ON ("?[a-zA-Z0-9_]+"?) \(([^)]*)\)/);
    if (uq) {
      const target = tables.get(uq[1]);
      const cols = uq[2].split(',').map((c) => c.trim().replace(/"/g, ''));
      if (!target) { warnings.push(`unique index for unknown table ${uq[1]}`); }
      else if (cols.length > 1) { skippedComposite++; warnings.push(`composite UNIQUE index on ${uq[1]} (${cols.join(', ')}) skipped`); }
      else { target.constraints.push(`  UNIQUE (${cols[0]})`); uqIdxInlined++; }
    } else {
      idxDropped++;
    }
    i++;
    continue;
  }

  i++;
}

// post-pass per table: lift column-level keys, strip CHECK tails, split
// table-level constraints out of the column list
for (const [, block] of tables) {
  const cols = [];
  for (const l of block.lines) {
    // table-level constraint lines
    if (/^(PRIMARY KEY|UNIQUE|FOREIGN KEY|CHECK)\b/.test(l)) {
      const m = l.match(/^(PRIMARY KEY|UNIQUE|FOREIGN KEY|CHECK)\s*\((.*)\)$/s);
      if (m) {
        if (m[1] === 'PRIMARY KEY') {
          if (m[2].includes(',')) { skippedComposite++; warnings.push(`composite PRIMARY KEY on ${block.name} (${m[2]}) skipped - import models single-column keys`); }
          else { block.constraints.push(`  PRIMARY KEY (${m[2]})`); pkMoved++; }
          continue;
        }
        if (m[1] === 'UNIQUE') {
          if (m[2].includes(',')) { skippedComposite++; warnings.push(`composite UNIQUE on ${block.name} (${m[2]}) skipped - import models single-column keys`); }
          else { block.constraints.push(`  UNIQUE (${m[2]})`); uqMoved++; }
          continue;
        }
        if (m[1] === 'FOREIGN KEY') { block.constraints.push(`  FOREIGN KEY (${m[2]})`); continue; }
        // CHECK table-level
        checksStripped++;
        warnings.push(`CHECK on ${block.name} (${m[2].slice(0, 40)}...) not modeled`);
        continue;
      }
    }
    // column line: CHECK tail?
    const cm = l.match(/^(\w+) .*\bCHECK\s*\(/);
    let col = l;
    if (/\bCHECK\s*\(/.test(col)) {
      col = col.replace(/\s*CHECK\s*\([^)]*\)/, '');
      checksStripped++;
      warnings.push(`CHECK tail stripped from ${block.name}.${l.match(/^(\w+)/)[1]}`);
    }
    // column-level PRIMARY KEY / UNIQUE
    if (/\bPRIMARY KEY\b/.test(col)) {
      col = stripKey(col, 'PRIMARY KEY');
      const name = col.match(/^"?(\w+)"?/)[1];
      block.constraints.push(`  PRIMARY KEY (${name})`);
      pkMoved++;
    }
    if (/\bUNIQUE\b/.test(col)) {
      col = stripKey(col, 'UNIQUE');
      const name = col.match(/^"?(\w+)"?/)[1];
      block.constraints.push(`  UNIQUE (${name})`);
      uqMoved++;
    }
    cols.push(col);
  }
  block.lines = cols;
}

const out = [];
out.push(`-- Memos 26.11.3 database schema (PostgreSQL, fresh install)`);
out.push(`-- Converted from the project's committed store/migration/postgres/LATEST.sql`);
out.push(`-- (the file fresh installations load), with column-level keys lifted to`);
out.push(`-- table-level constraints and the single-column unique index inlined so`);
out.push(`-- FigSchema's SQL import reads every key.`);

for (const [, block] of tables) {
  const all = [...block.lines, ...block.constraints].map((l) => l.replace(/,\s*$/, ''));
  out.push('');
  out.push(`CREATE TABLE ${block.name} (`);
  out.push(all.join(',\n'));
  out.push(`);`);
}

out.push('');
out.push(`-- ${tables.size} tables, ${pkMoved} primary keys lifted, ${uqMoved} column uniques + ${uqIdxInlined} unique index inlined, ${idxDropped} secondary indexes dropped, ${checksStripped} CHECKs not modeled`);
for (const warning of warnings) out.push(`-- WARNING: ${warning}`);
process.stdout.write(out.join('\n') + '\n');
