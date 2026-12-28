CREATE TABLE IF NOT EXISTS live_match (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, rev INTEGER NOT NULL,
 snapshot TEXT, changed INTEGER NOT NULL, closed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS player(id TEXT PRIMARY KEY, handle TEXT UNIQUE NOT NULL, credential TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS follows(user TEXT NOT NULL REFERENCES player(id) ON DELETE CASCADE, kind TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY(user,kind,target));
CREATE INDEX IF NOT EXISTS followed_by ON follows(kind,target,user);
CREATE TABLE IF NOT EXISTS appearances(match_id TEXT NOT NULL REFERENCES live_match(id), player_id TEXT NOT NULL REFERENCES player(id) ON DELETE CASCADE, approved INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(match_id,player_id));
CREATE INDEX IF NOT EXISTS playing ON appearances(player_id,approved,match_id);
CREATE INDEX IF NOT EXISTS latest_score ON live_match(closed,changed DESC);
CREATE INDEX IF NOT EXISTS tournament_scores ON live_match(json_extract(snapshot,'$.tournament.id'),closed,changed DESC);
CREATE TRIGGER IF NOT EXISTS remove_player_follows AFTER DELETE ON player BEGIN DELETE FROM follows WHERE kind='player' AND target=OLD.id; END;
CREATE TABLE IF NOT EXISTS phone_account (
  phone TEXT PRIMARY KEY,
  player_id TEXT NOT NULL UNIQUE REFERENCES player(id) ON DELETE CASCADE,
  handle TEXT NOT NULL, name TEXT NOT NULL, position TEXT NOT NULL,
  salt TEXT NOT NULL, password_scrypt_v1 TEXT NOT NULL
);
-- Register the public identity and private login in one atomic SQLite statement.
CREATE TRIGGER IF NOT EXISTS create_phone_player BEFORE INSERT ON phone_account
WHEN NOT EXISTS(SELECT 1 FROM player WHERE id=NEW.player_id)
BEGIN
  INSERT INTO player(id,handle,credential) VALUES(NEW.player_id,NEW.handle,lower(hex(randomblob(32))));
END;
CREATE TABLE IF NOT EXISTS player_session (
  digest TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES player(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS player_session_expiry ON player_session(expires);
CREATE TABLE IF NOT EXISTS login_limit (bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, attempts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS login_limit_expiry ON login_limit(expires);
CREATE TABLE IF NOT EXISTS phone_verification (
  digest TEXT PRIMARY KEY, phone TEXT NOT NULL, existing_player TEXT, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS phone_verification_expiry ON phone_verification(expires);
CREATE TABLE IF NOT EXISTS verified_password_player (
  player_id TEXT PRIMARY KEY REFERENCES player(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS email_code (email TEXT PRIMARY KEY, digest TEXT NOT NULL, expires INTEGER NOT NULL);
