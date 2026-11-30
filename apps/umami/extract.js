/**
 * Provenance tool for the Umami gallery entry - post-processing step.
 *
 * pg_dump emits table constraints as separate ALTER TABLE statements, which
 * FigSchema's SQL import does not parse (it links tables from constraints
 * declared inside CREATE TABLE). This script folds them back:
 *
 *   - PRIMARY KEY / UNIQUE (single-column) -> inline table constraints
 *   - FOREIGN KEY (single-column) -> inline, keeping ON DELETE/UPDATE
 *   - CREATE UNIQUE INDEX (single-column) -> inline UNIQUE - Umami ships 9 of
 *     its 13 uniqueness guarantees as unique INDEXES, not constraints; the
 *     3 composite unique indexes are skipped with warnings
 *   - CREATE INDEX (secondary), CREATE SEQUENCE, SET statements -> dropped
 *     (not modeled; the 84 secondary indexes are counted in provenance)
 *
 * pg_dump shape notes handled:
 *   - `public.` schema qualifier and quoted identifiers stripped (umami's
 *     `user` table is a reserved word, so pg_dump quotes it everywhere)
 *   - ALTER statements joined across lines until the terminating `;`
 *   - column lines carry pg_dump's trailing commas - all comma-joined on emit
 *     so the import splits items cleanly
 *
 * Usage: node extract.js > work/umami-3.5.0-import.sql
 * (the raw dump stays in work/, never committed)
 */

const fs = require('fs');
const src = fs.readFileSync(__dirname + '/work/umami-3.5.0.sql', 'utf8').replace(/\r/g, '');

const cleanName = (name) => name.replace(/^public\./, '').replace(/"/g, '');
const stripId = (s) => s.replace(/"/g, '');

const tables = new Map(); // name -> { lines: [], constraints: [] }
const warnings = [];
let pkInlined = 0, uqInlined = 0, fkInlined = 0, skippedComposite = 0;

const lines = src.split('\n');
let i = 0;
while (i < lines.length) {
  const line = lines[i];

  const ct = line.match(/^CREATE TABLE (\S+) \($/);
  if (ct) {
    const name = cleanName(ct[1]);
    const block = { name, lines: [], constraints: [] };
    tables.set(name, block);
    i++;
    while (i < lines.length && !/^\)/.test(lines[i])) {
      block.lines.push(lines[i].trimEnd());
      i++;
    }
    // consume the closer (and any WITH (...) clause) up to the `;`
    while (i < lines.length && !/;\s*$/.test(lines[i])) i++;
    i++;
    continue;
  }

  // fold single-column unique indexes into inline UNIQUE constraints
  const uqIdx = line.match(/^CREATE UNIQUE INDEX \S+ ON (\S+) USING \w+ \(([^)]*)\);$/);
  if (uqIdx) {
    const table = cleanName(uqIdx[1]);
    const cols = uqIdx[2].split(',').map((c) => stripId(c.trim()));
    const target = tables.get(table);
    if (!target) { warnings.push(`unique index for unknown table ${table}`); i++; continue; }
    if (cols.length > 1) {
      skippedComposite++;
      warnings.push(`composite UNIQUE index on ${table} (${cols.join(', ')}) skipped - import models single-column keys`);
    } else {
      target.constraints.push(`  UNIQUE (${cols[0]})`);
      uqInlined++;
    }
    i++;
    continue;
  }

  if (/^ALTER TABLE /.test(line)) {
    let stmt = line;
    while (i < lines.length && !/;\s*$/.test(stmt)) {
      i++;
      stmt += ' ' + lines[i].trim();
    }
    const m = stmt.match(/^ALTER TABLE (?:ONLY )?(\S+)\s+ADD CONSTRAINT (\S+)\s+(PRIMARY KEY|UNIQUE|FOREIGN KEY|CHECK)\s*\(([^)]*)\)\s*(REFERENCES\s+(\S+)\s*\(([^)]*)\))?\s*(.*?);?\s*$/);
    if (!m) { i++; continue; }
    const [, tblRaw, , kind, colsRaw, , refTblRaw, refColsRaw, tail] = m;
    const table = cleanName(tblRaw);
    const cols = colsRaw.split(',').map((c) => stripId(c.trim()));
    const target = tables.get(table);
    if (!target) { warnings.push(`constraint for unknown table ${table}`); i++; continue; }
    if (kind === 'CHECK') { i++; continue; }
    if (cols.length > 1) {
      skippedComposite++;
      warnings.push(`composite ${kind} on ${table} (${cols.join(', ')}) skipped - import models single-column keys`);
      i++; continue;
    }
    if (kind === 'PRIMARY KEY') {
      target.constraints.push(`  PRIMARY KEY (${cols[0]})`);
      pkInlined++;
    } else if (kind === 'UNIQUE') {
      target.constraints.push(`  UNIQUE (${cols[0]})`);
      uqInlined++;
    } else if (refTblRaw) {
      target.constraints.push(`  FOREIGN KEY (${cols[0]}) REFERENCES ${cleanName(refTblRaw)} (${stripId(refColsRaw)}) ${(tail || '').replace(/DEFERRABLE|INITIALLY \w+/g, '').trim()}`.trimEnd());
      fkInlined++;
    }
    i++;
    continue;
  }

  i++;
}

const out = [];
out.push(`-- Umami v3.5.0 database schema (PostgreSQL, fresh install)`);
out.push(`-- Replayed from the project's 27 Prisma migrations, then pg_dump --schema-only,`);
out.push(`-- with pg_dump's ALTER TABLE constraints folded back into their CREATE`);
out.push(`-- TABLE blocks (plus Umami's single-column unique indexes) so FigSchema's`);
out.push(`-- SQL import links the relationships.`);

for (const [name, entry] of tables) {
  const all = [...entry.lines, ...entry.constraints].map((l) => l.replace(/,\s*$/, ''));
  out.push('');
  out.push(`CREATE TABLE ${name} (`);
  out.push(all.join(',\n'));
  out.push(`);`);
}

out.push('');
out.push(`-- ${tables.size} tables, ${fkInlined} foreign keys, ${pkInlined} primary keys, ${uqInlined} unique inlined (1 constraint + 9 unique indexes)`);
for (const warning of warnings) out.push(`-- WARNING: ${warning}`);
process.stdout.write(out.join('\n') + '\n');
