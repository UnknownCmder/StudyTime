# Backend setup

The backend uses MySQL. Existing SQLite data is not imported; the old SQLite file, if present, is left untouched.

`mysql2` is the MySQL driver dependency in `package.json` and `package-lock.json`. The backend uses its Promise API so route handlers and database functions can sequence queries with `async`/`await` and route failures through Express error handling.

1. Install and start MySQL Server, then use the database and tables you already created. If the database itself does not exist yet, create it once:

   ```sql
   CREATE DATABASE studytime CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```

2. Copy `.env.example` to `.env`, then set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, and a long random `SESSION_SECRET` for your machine.
   Defaults connect to `localhost:3306`, user `root`, and database `studytime`.
3. Install dependencies and start the app from the repository root as usual. At startup, `database/db.js` applies pending SQL files from `database/migrations`, then checks the MySQL connection before the API starts.

The MySQL account needs permission to create the migration tracking table, apply pending migrations, and run the application's queries against its tables. Database queries are defined in `database/db.js`; route files call its functions. Do not use a production password in `.env.example`.

## Stopwatch timestamps

The browser sends only the action and active record ID for start, pause, resume, and stop. The backend creates those timestamps. Stop fixes `end_time` immediately, before the subject/detail dialog opens, so time spent in that dialog is not counted as study or rest. Finishing then sends the selected subject and optional detail to attach to that stopped record. This keeps saved study/rest durations independent of the browser's clock.

## User table requirements

The application stores a scrypt password hash in `users.hashed_pw`. The current hash format is 168 characters, so `VARCHAR(300)` is wide enough. If your table still uses `pw VARCHAR(30)`, rename and widen it before using signup:

```sql
ALTER TABLE users CHANGE COLUMN pw hashed_pw VARCHAR(300) NOT NULL;
```

Signup also relies on a unique constraint for `user_text_id` so duplicate account IDs are rejected by MySQL.

## Study-time counters

The home page reads daily/monthly rankings from `GET /api/studyStats/rankings`. Expired counters and zero-time entries are excluded, and equal times share a rank (1, 1, 3).

The statistics page uses `GET /api/studyStats?date=YYYY-MM-DD&month=YYYY-MM`. It requires a login session and reads only that user's data. The lifetime total comes from `users.total_study_time`. Subject breakdowns use completed `study_record` entries minus rest time, attributed to the record's UTC start date, matching the existing counters. The calendar sends the selected date and its month together. All new SQL is in `database/db.js`.

Run the isolated tests with `node --test tests/studyStats.test.js` from `backend`. These do not require a database; SQL execution needs separate verification against live MySQL.

When a study record is completed, its elapsed seconds minus `rest_time` are added in the same transaction to the subject's `daily_study_time`, `monthly_study_time`, `yearly_study_time`, and `total_study_time`, the user's `users.total_study_time`, and the user's `daily_time` and `monthly_time` values in `rank_time`. Deleting a completed record subtracts that record's credited study seconds. Shortening its end time subtracts only the decrease in credited study seconds. The server uses `rank_time.recorded_date` to reset `daily_time` after a UTC day changes and `monthly_time` after its UTC month changes, checking at startup and once per minute. Successful login updates `users.last_signin` to the current UTC date.
