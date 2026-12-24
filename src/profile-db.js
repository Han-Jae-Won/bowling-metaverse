'use strict';
/*
 * 프로필(레벨·코인·랭킹)을 외부 Postgres에 보관한다. DATABASE_URL이 있을 때만 쓴다.
 * 무료 서버는 쉬거나 다시 배포될 때 파일이 지워지므로, 기록을 남기려면 서버 밖에 저장해야 한다.
 * 표는 하나(profiles: id, data jsonb)이고 처음 연결할 때 스스로 만든다.
 */
const TABLE_SQL = `create table if not exists bowling_profiles (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
)`;

class ProfileDb {
  constructor(url) {
    const { Pool } = require('pg');
    this.pool = new Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000 });
    // 쉬는 연결이 끊겨도(무료 DB의 자동 절전 등) 서버가 죽지 않게. 다음 저장 때 다시 연결된다
    this.pool.on('error', (e) => console.error('[profile-db] 연결 끊김:', e.message));
  }

  async load() {
    await this.pool.query(TABLE_SQL);
    // 이 표는 서버만 쓴다. Supabase처럼 표를 웹 API로 공개하는 곳에서도 밖에서 읽거나 고치지 못하게 잠근다
    await this.pool.query('alter table bowling_profiles enable row level security');
    const { rows } = await this.pool.query('select id, data from bowling_profiles');
    return rows.map((r) => [r.id, r.data]);
  }

  /** 바뀐 프로필들을 한 번에 저장 */
  async save(profiles) {
    if (!profiles.length) return;
    await this.pool.query(
      `insert into bowling_profiles (id, data, updated_at)
       select x->>'id', x, now() from jsonb_array_elements($1::jsonb) as x
       on conflict (id) do update set data = excluded.data, updated_at = now()`,
      [JSON.stringify(profiles)],
    );
  }

  close() { return this.pool.end(); }
}

module.exports = { ProfileDb };
