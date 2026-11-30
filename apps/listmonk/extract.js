/**
 * Provenance tool for the Listmonk gallery entry - converter step.
 *
 * Listmonk commits its fresh-install schema as one SQL file per app
 * (`schema.sql` at the repo root - Postgres dialect). This converts it to
 * importer-shaped SQL:
 *
 *   - column-level `PRIMARY KEY` / `UNIQUE` lifted to table-level constraints
 *   - column-level `REFERENCES ... ON DELETE/UPDATE` FKs kept inline (the
 *     importer links from them - Listmonk ships 19 engine FKs)
 *   - composite table-level PK/UNIQUE -> skipped with warnings
 *   - standalone CREATE INDEX / CREATE UNIQUE INDEX dropped with warnings
 *     (Listmonk's unique indexes are all composite, partial or expression
 *     based - none single-column)
 *   - ENUM CREATE TYPE definitions, CREATE EXTENSION, DROP statements, the
 *     settings INSERT (data, not schema) and the 3 materialized views
 *     dropped - all counted for provenance
 *
 * Usage: node extract.js > work/listmonk-6.2.0-import.sql
 */

const fs = require('fs');
const src = fs.readFileSync(__dirname + '/work/listmonk-6.2.0.sql', 'utf8').replace(/\r/g, '');

const tables = new Map(); // name -> { lines: [], constraints: [] }
const warnings = [];
let pkLifted = 0, uqLifted = 0, fkInline = 0, checksStripped = 0, skippedComposite = 0;
let enums = 0, secondaryIndexes = 0, uniqueIndexesSkipped = 0, matViews = 0, extension = false, insertsDropped = 0;

const lines = src.split('\n');
let i = 0;

function processIndexStatement(line) {
  if (/^DROP INDEX/.test(line)) return; // the DROP half of a paired statement - not an index definition
  const isUnique = /^CREATE UNIQUE INDEX/.test(line);
  const named = line.match(/^CREATE (?:UNIQUE )?INDEX \S+ ON ("?[a-zA-Z0-9_]+"?) \(([^)]*)\)/);
  if (isUnique) {
    uniqueIndexesSkipped++;
    const where = /WHERE/.test(line) ? ' (partial)' : '';
    const expr = /LOWER\(|::|\+\)/.test(line) ? ' (expression)' : '';
    if (named && !named[2].includes(',') && !/WHERE|LOWER/.test(line)) {
      const target = tables.get(named[1].replace(/"/g, ''));
      const col = named[2].trim().replace(/"/g, '');
      if (target) {
        target.constraints.push(`  UNIQUE (${col})`);
        uniqueIndexesSkipped--;
        warnings.push(`unique index ${line.split(' ')[3]} on ${target.name} inlined`);
        return;
      }
    }
    warnings.push(`unique index skipped${expr}${where}: ${line.trim().slice(0, 90)}`);
  } else {
    secondaryIndexes++;
  }
}

while (i < lines.length) {
  const line = lines[i];

  // enum types - listmonk pairs them: `DROP TYPE IF EXISTS x CASCADE; CREATE TYPE x AS ENUM (...);`
  if (/^DROP TYPE /.test(line) || /^CREATE TYPE /.test(line)) {
    enums += (line.match(/CREATE TYPE/g) || []).length;
    i++;
    continue;
  }

  if (/^CREATE EXTENSION /.test(line)) { extension = true; i++; continue; }

  // settings INSERT (multi-line until terminating `);`-with-semicolon line)
  if (/^INSERT INTO /.test(line)) {
    insertsDropped++;
    while (i < lines.length && !/;\s*$/.test(lines[i])) i++;
    i++;
    continue;
  }

  // materialized views (multi-line CREATE ... AS ...;)
  if (/^CREATE MATERIALIZED VIEW /.test(line)) {
    matViews++;
    while (i < lines.length && !/;\s*$/.test(lines[i])) i++;
    i++;
    continue;
  }
  if (/^DROP MATERIALIZED VIEW /.test(line)) { i++; continue; }

  // bare DROP TABLE
  if (/^DROP TABLE IF EXISTS /.test(line)) { i++; continue; }

  // index statements - listmonk pairs them on one line:
  // `DROP INDEX IF EXISTS x; CREATE INDEX y ON t(...);` - split and process each
  if (/^DROP INDEX IF EXISTS /.test(line) && /CREATE (UNIQUE )?INDEX/.test(line)) {
    for (const stmt of line.split(/;\s*/).filter((s) => s.trim())) {
      processIndexStatement(stmt.trim().replace(/;$/, '') + ';');
    }
    i++;
    continue;
  }
  if (/^DROP INDEX IF EXISTS /.test(line)) { i++; continue; }
  if (/^CREATE (UNIQUE )?INDEX /.test(line)) {
    processIndexStatement(line);
    i++;
    continue;
  }

  const ct = line.match(/^CREATE TABLE ("?[a-zA-Z0-9_]+"?) \($/);
  if (ct) {
    const name = ct[1];
    const block = { name, lines: [], constraints: [] };
    tables.set(name, block);
    i++;
    while (i < lines.length && !/^\)/.test(lines[i])) {
      const l = lines[i].trim();
      // drop comment lines and blank lines inside blocks
      if (l && !l.startsWith('--')) block.lines.push(l.replace(/,\s*$/, ''));
      i++;
    }
    i++; // closer
    continue;
  }

  i++;
}

// post-pass: lift column-level keys, count inline FKs, separate constraints
for (const [, block] of tables) {
  const cols = [];
  for (const l of block.lines) {
    if (/^(PRIMARY KEY|UNIQUE|FOREIGN KEY|CHECK)\b/.test(l)) {
      const m = l.match(/^(PRIMARY KEY|UNIQUE)\s*\((.*)\)$/);
      if (m) {
        if (m[2].includes(',')) { skippedComposite++; warnings.push(`composite ${m[1]} on ${block.name} (${m[2]}) skipped - import models single-column keys`); }
        else if (m[1] === 'PRIMARY KEY') { block.constraints.push(`  PRIMARY KEY (${m[2]})`); pkLifted++; }
        else { block.constraints.push(`  UNIQUE (${m[2]})`); uqLifted++; }
        continue;
      }
      if (/^FOREIGN KEY/.test(l)) { block.constraints.push(`  ${l}`); continue; }
      checksStripped++;
      continue;
    }
    let col = l;
    // column-level PRIMARY KEY (e.g. `id SERIAL PRIMARY KEY`, `id TEXT NOT NULL PRIMARY KEY`)
    if (/\bPRIMARY KEY\b/.test(col)) {
      col = col.replace(/\s*PRIMARY KEY\b/, '').trimEnd();
      const name = col.match(/^"?(\w+)"?/)[1];
      block.constraints.push(`  PRIMARY KEY (${name})`);
      pkLifted++;
    }
    // column-level UNIQUE (careful: UNIQUE index names contain the word but those are standalone lines, already handled)
    if (/\bUNIQUE\b/.test(col)) {
      col = col.replace(/\s*UNIQUE\b/, '').trimEnd();
      const name = col.match(/^"?(\w+)"?/)[1];
      block.constraints.push(`  UNIQUE (${name})`);
      uqLifted++;
    }
    if (/\bREFERENCES\b/.test(col)) fkInline++;
    cols.push(col);
  }
  block.lines = cols;
}

const out = [];
out.push(`-- Listmonk v6.2.0 database schema (PostgreSQL, fresh install)`);
out.push(`-- Converted from the project's committed schema.sql (the file fresh`);
out.push(`-- installations load), with column-level keys lifted to table-level`);
out.push(`-- constraints so FigSchema's SQL import reads every key. Enum types`);
out.push(`-- (14), materialized views (3) and secondary indexes are dropped from`);
out.push(`-- the import but counted in the entry's provenance.`);

for (const [, block] of tables) {
  const all = [...block.lines, ...block.constraints].map((l) => l.replace(/,\s*$/, ''));
  out.push('');
  out.push(`CREATE TABLE ${block.name} (`);
  out.push(all.join(',\n'));
  out.push(`);`);
}

out.push('');
out.push(`-- ${tables.size} tables, ${fkInline} foreign keys, ${pkLifted} primary keys lifted, ${uqLifted} uniques inlined`);
out.push(`-- dropped: ${enums} enum types, ${matViews} materialized views, ${secondaryIndexes} secondary indexes, ${uniqueIndexesSkipped} composite/partial/expression unique indexes, ${insertsDropped} data INSERT, extension pgcrypto=${extension}`);
for (const warning of warnings) out.push(`-- WARNING: ${warning}`);
process.stdout.write(out.join('\n') + '\n');
