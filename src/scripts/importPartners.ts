import { readFile } from 'node:fs/promises'
import { pool } from '../db/pool.js'
import { transaction } from '../expert/reviews.js'
import { importDirectory, partnerSql } from '../partners/directory.js'

try {
  if (!process.argv[2] || process.argv[3] !== '--apply')
    throw Error('Expected a private roster JSON path followed by --apply')
  const document = JSON.parse(await readFile(process.argv[2], 'utf8'))
  console.log(
    await transaction(async (db) => {
      await db.query(partnerSql)
      return importDirectory(db, document)
    }),
  )
} finally {
  await pool.end()
}
