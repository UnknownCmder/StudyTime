const fs = require('fs/promises')
const path = require('path')
const { pool } = require('./connectDB')

const migrationsDirectory = path.join(__dirname, 'migrations')
const migrationLockName = 'studytime_schema_migrations'

function getAddedColumns(sql) {
    const tableMatch = sql.match(/\bALTER\s+TABLE\s+`?([\w]+)`?/i)
    const columnMatches = [...sql.matchAll(/\bADD\s+COLUMN\s+`?([\w]+)`?/gi)]

    if (!tableMatch || columnMatches.length === 0) return null

    // Adopt a migration when every column it adds is already present. This covers
    // schema changes that were applied manually before automatic migrations existed.
    const supportedSql = sql
        .replace(/--[^\r\n]*/g, '')
        .replace(/\bALTER\s+TABLE\s+`?[\w]+`?/i, '')
        .replace(/\bADD\s+COLUMN\s+`?[\w]+`?\s+[^,;]+/gi, '')
        .replace(/[\s,;]+/g, '')

    if (supportedSql.length > 0) return null

    return {
        table: tableMatch[1],
        columns: columnMatches.map((match) => match[1]),
    }
}

async function migrationIsAlreadyApplied(connection, sql) {
    const addedColumns = getAddedColumns(sql)
    if (!addedColumns) return false

    const [rows] = await connection.query(
        `SELECT COLUMN_NAME
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
        [addedColumns.table],
    )
    const existingColumns = new Set(rows.map((row) => row.COLUMN_NAME))
    return addedColumns.columns.every((column) => existingColumns.has(column))
}

async function runMigrations() {
    const connection = await pool.getConnection()
    let lockAcquired = false

    try {
        const [lockRows] = await connection.query('SELECT GET_LOCK(?, 30) AS acquired', [migrationLockName])
        lockAcquired = lockRows[0].acquired === 1
        if (!lockAcquired) throw new Error('Timed out waiting for the database migration lock')

        await connection.query(`
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version varchar(255) NOT NULL PRIMARY KEY,
                applied_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `)

        const migrationFiles = (await fs.readdir(migrationsDirectory))
            .filter((file) => file.endsWith('.sql'))
            .sort()

        for (const version of migrationFiles) {
            const [appliedRows] = await connection.query(
                'SELECT version FROM schema_migrations WHERE version = ?',
                [version],
            )
            if (appliedRows.length > 0) continue

            const sql = await fs.readFile(path.join(migrationsDirectory, version), 'utf8')
            if (await migrationIsAlreadyApplied(connection, sql)) {
                console.log(`Migration already present; recording ${version}`)
            } else {
                console.log(`Applying migration ${version}`)
                await connection.query(sql)
            }

            await connection.query('INSERT INTO schema_migrations (version) VALUES (?)', [version])
        }
    } finally {
        if (lockAcquired) {
            await connection.query('SELECT RELEASE_LOCK(?)', [migrationLockName])
        }
        connection.release()
    }
}

module.exports = { runMigrations }
