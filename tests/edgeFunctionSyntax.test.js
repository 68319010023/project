import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'

const functionsDir = new URL('../supabase/functions/', import.meta.url)

for (const dir of readdirSync(functionsDir, { withFileTypes: true })) {
  if (!dir.isDirectory() || dir.name.startsWith('.') || dir.name.startsWith('_')) continue
  const entry = new URL(`${dir.name}/index.ts`, functionsDir)

  test(`Edge Function ${dir.name} parses as an ES module`, () => {
    const source = stripTypeScriptTypes(readFileSync(entry, 'utf8'))
    const result = spawnSync(process.execPath, ['--input-type=module', '--check'], {
      input: source, encoding: 'utf8',
    })
    assert.equal(result.status, 0, result.stderr)
  })
}
