CREATE TABLE IF NOT EXISTS wa_pending (
 proof TEXT PRIMARY KEY, challenge TEXT UNIQUE NOT NULL, sender TEXT, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS wa_expiry ON wa_pending(expires);
CREATE TABLE IF NOT EXISTS player_photo (
 id TEXT PRIMARY KEY REFERENCES player(id) ON DELETE CASCADE, jpeg TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS match_photo (
 id TEXT PRIMARY KEY REFERENCES live_match(id) ON DELETE CASCADE, jpeg TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS clear_match_photo AFTER UPDATE OF closed ON live_match
WHEN NEW.closed=1 BEGIN DELETE FROM match_photo WHERE id=NEW.id; END;

-- Optional exact-number lookup. Absence is private.
CREATE TABLE IF NOT EXISTS number_lookup (
 player_id TEXT PRIMARY KEY REFERENCES player(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS appearance_slot (
 match_id TEXT NOT NULL, player_id TEXT NOT NULL, slot INTEGER NOT NULL CHECK(slot BETWEEN 0 AND 23),
 PRIMARY KEY(match_id,player_id), UNIQUE(match_id,slot),
 FOREIGN KEY(match_id,player_id) REFERENCES appearances(match_id,player_id) ON DELETE CASCADE
);
CREATE TRIGGER IF NOT EXISTS confirm_slot AFTER INSERT ON appearance_slot
BEGIN UPDATE appearances SET approved=1 WHERE match_id=NEW.match_id AND player_id=NEW.player_id; END;
CREATE TRIGGER IF NOT EXISTS release_slot AFTER UPDATE OF approved ON appearances WHEN NEW.approved=0
BEGIN DELETE FROM appearance_slot WHERE match_id=NEW.match_id AND player_id=NEW.player_id; END;
CREATE TABLE IF NOT EXISTS public_draw (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES player(id) ON DELETE CASCADE,
 rev INTEGER NOT NULL, body TEXT, changed INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS draw_latest ON public_draw(changed DESC);
CREATE TABLE IF NOT EXISTS recovery_code (
 player_id TEXT PRIMARY KEY REFERENCES player(id) ON DELETE CASCADE,
 digest TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS password_changed AFTER UPDATE OF password_scrypt_v1 ON phone_account
BEGIN
 DELETE FROM recovery_code WHERE player_id=NEW.player_id;
 DELETE FROM player_session WHERE player_id=NEW.player_id;
END;
CREATE INDEX IF NOT EXISTS scorer_matches ON live_match(json_extract(snapshot,'$.scorer.id'),closed);

-- Keep access to scorecards separate from account-owned performance totals.
CREATE TABLE IF NOT EXISTS career_visibility (
 player_id TEXT PRIMARY KEY REFERENCES player(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS career_result (
 player_id TEXT NOT NULL REFERENCES player(id) ON DELETE CASCADE,
 source TEXT NOT NULL, link TEXT NOT NULL, stats TEXT NOT NULL, changed INTEGER NOT NULL,
 PRIMARY KEY(player_id,source)
);
CREATE INDEX IF NOT EXISTS slot_by_player ON appearance_slot(player_id,match_id);
CREATE VIEW IF NOT EXISTS linked_score AS
 SELECT s.player_id, l.id AS link, l.changed, l.snapshot, s.slot
 FROM appearance_slot s JOIN live_match l ON l.id=s.match_id WHERE l.closed=0
 UNION ALL
 SELECT json_extract(l.snapshot,'$.scorer.id'),l.id,l.changed,l.snapshot,json_extract(l.snapshot,'$.scorer.slot')
 FROM live_match l WHERE l.closed=0 AND json_extract(l.snapshot,'$.scorer.id') IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM appearance_slot a WHERE a.match_id=l.id
 AND (a.player_id=json_extract(l.snapshot,'$.scorer.id') OR a.slot=json_extract(l.snapshot,'$.scorer.slot')));
-- Archive only played finals, in the same statement that erases the live snapshot.
CREATE TRIGGER IF NOT EXISTS archive_final BEFORE UPDATE OF closed ON live_match
WHEN OLD.closed=0 AND NEW.closed=1 AND json_extract(OLD.snapshot,'$.final')=1
BEGIN
 INSERT INTO career_result(player_id,source,link,stats,changed)
 SELECT a.player_id,coalesce(json_extract(a.snapshot,'$.source'),a.link),a.link,
 json_extract(a.snapshot,'$.slots."'||a.slot||'"'),a.changed
 FROM linked_score a JOIN player p ON p.id=a.player_id
 WHERE a.link=OLD.id AND json_extract(a.snapshot,'$.slots."'||a.slot||'".sets')>0
 ON CONFLICT(player_id,source) DO UPDATE SET link=excluded.link,stats=excluded.stats,changed=excluded.changed
 WHERE excluded.changed>=career_result.changed;
END;
CREATE TRIGGER IF NOT EXISTS clear_closed_checkins AFTER UPDATE OF closed ON live_match
WHEN NEW.closed=1 BEGIN DELETE FROM appearances WHERE match_id=NEW.id; END;
CREATE TABLE IF NOT EXISTS personal_backup (
 player_id TEXT PRIMARY KEY REFERENCES player(id) ON DELETE CASCADE,
 version TEXT NOT NULL, body TEXT NOT NULL, changed INTEGER NOT NULL
);

-- Removing confirmation overrides an initial roster selection even after a rejoin.
CREATE TABLE IF NOT EXISTS manual_checkin (
 match_id TEXT NOT NULL REFERENCES live_match(id) ON DELETE CASCADE,
 player_id TEXT NOT NULL REFERENCES player(id) ON DELETE CASCADE,
 PRIMARY KEY(match_id,player_id)
);
CREATE TRIGGER IF NOT EXISTS require_manual_confirmation AFTER UPDATE OF approved ON appearances
WHEN NEW.approved=0 AND OLD.approved=1
BEGIN INSERT OR IGNORE INTO manual_checkin VALUES(NEW.match_id,NEW.player_id); END;
CREATE TRIGGER IF NOT EXISTS clear_manual_checkins AFTER UPDATE OF closed ON live_match
WHEN NEW.closed=1 BEGIN DELETE FROM manual_checkin WHERE match_id=NEW.id; END;

-- An account can play and officiate. Pausing the listing preserves prior duties.
CREATE TABLE IF NOT EXISTS umpire_profile(
 player_id TEXT PRIMARY KEY REFERENCES player(id) ON DELETE CASCADE,
 active INTEGER NOT NULL CHECK(active IN (0,1))
);
CREATE TABLE IF NOT EXISTS umpire_duty(
 link TEXT PRIMARY KEY REFERENCES live_match(id) ON DELETE CASCADE,
 source TEXT UNIQUE NOT NULL,
 official TEXT NOT NULL REFERENCES umpire_profile(player_id) ON DELETE CASCADE,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','accepted','declined')),
 assigned INTEGER NOT NULL, completed INTEGER, locked INTEGER NOT NULL DEFAULT 0,
 teams TEXT NOT NULL, event TEXT, wins TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS umpire_history ON umpire_duty(official,state,completed);
CREATE TABLE IF NOT EXISTS umpire_vote(
 link TEXT NOT NULL REFERENCES umpire_duty(link) ON DELETE CASCADE,
 voter TEXT NOT NULL REFERENCES player(id) ON DELETE CASCADE,
 rating INTEGER NOT NULL CHECK(typeof(rating)='integer' AND rating BETWEEN 1 AND 10),
 PRIMARY KEY(link,voter)
);
CREATE INDEX IF NOT EXISTS umpire_voter ON umpire_vote(voter,link);
-- Freeze the voters at close, before live check-ins disappear. Re-sharing a
-- scorecard must not move the votes or add participants to a previous duty.
CREATE TABLE IF NOT EXISTS umpire_participant(
 link TEXT NOT NULL REFERENCES umpire_duty(link) ON DELETE CASCADE,
 voter TEXT NOT NULL REFERENCES player(id) ON DELETE CASCADE,
 PRIMARY KEY(link,voter)
);
CREATE INDEX IF NOT EXISTS umpire_participant_player ON umpire_participant(voter,link);
CREATE TRIGGER IF NOT EXISTS umpire_keep_voters BEFORE UPDATE OF closed ON live_match
WHEN NEW.closed=1 AND OLD.closed=0 AND EXISTS(SELECT 1 FROM umpire_duty WHERE link=OLD.id AND completed IS NOT NULL)
BEGIN
 INSERT OR IGNORE INTO umpire_participant(link,voter)
 SELECT s.link,s.player_id FROM linked_score s JOIN player p ON p.id=s.player_id WHERE s.link=OLD.id
 AND json_extract(s.snapshot,'$.slots."'||s.slot||'".sets')>0;
END;
-- Never trust a request's player id or a client-supplied list of eligible voters.
CREATE VIEW IF NOT EXISTS umpire_eligible AS
 SELECT d.link,d.official,s.player_id AS voter
 FROM umpire_duty d JOIN linked_score s ON s.link=d.link
 WHERE d.state='accepted' AND d.completed IS NOT NULL AND d.official<>s.player_id
 AND json_extract(s.snapshot,'$.slots."'||s.slot||'".sets')>0
 UNION ALL
 SELECT d.link,d.official,c.voter FROM umpire_duty d
 JOIN umpire_participant c ON c.link=d.link
 WHERE d.state='accepted' AND d.completed IS NOT NULL AND d.official<>c.voter;
CREATE VIEW IF NOT EXISTS umpire_summary AS
 SELECT u.player_id AS id,u.active,p.handle,coalesce(a.name,p.handle) AS name,
 (SELECT count(*) FROM umpire_duty d WHERE d.official=u.player_id AND d.state='accepted' AND d.completed IS NOT NULL) AS matches,
 (SELECT count(*) FROM umpire_eligible e JOIN umpire_vote v ON v.link=e.link AND v.voter=e.voter WHERE e.official=u.player_id) AS votes,
 (SELECT round(avg(v.rating),1) FROM umpire_eligible e JOIN umpire_vote v ON v.link=e.link AND v.voter=e.voter WHERE e.official=u.player_id) AS average
 FROM umpire_profile u JOIN player p ON p.id=u.player_id LEFT JOIN phone_account a ON a.player_id=p.id;
-- Invitations are created only by the authenticated score publishing path.
-- Keeping them inside the write prevents late or rejected score revisions from changing a duty.
CREATE VIEW IF NOT EXISTS umpire_invitation AS
 SELECT l.id AS link, coalesce(json_extract(l.snapshot,'$.source'),l.id) AS source,
 u.player_id AS official,l.changed AS assigned,json_extract(l.snapshot,'$.teams') AS teams,
 json_extract(l.snapshot,'$.tournament.name') AS event,json_extract(l.snapshot,'$.wins') AS wins,
 CASE WHEN json_extract(l.snapshot,'$.playedFinal')=1 THEN l.changed END AS completed,
 json_extract(l.snapshot,'$.final') AS locked
 FROM live_match l JOIN umpire_profile u ON u.player_id=json_extract(l.snapshot,'$.umpire')
 WHERE l.closed=0 AND u.active=1
 AND NOT EXISTS(SELECT 1 FROM umpire_duty d WHERE d.source=coalesce(json_extract(l.snapshot,'$.source'),l.id))
 AND NOT EXISTS(
  SELECT 1 FROM linked_score s WHERE s.link=l.id AND s.player_id=u.player_id);
CREATE TRIGGER IF NOT EXISTS umpire_first AFTER INSERT ON live_match
WHEN NEW.closed=0 AND json_extract(NEW.snapshot,'$.umpire') IS NOT NULL
BEGIN
 INSERT OR IGNORE INTO umpire_duty(link,source,official,assigned,teams,event,wins,completed,locked)
 SELECT * FROM umpire_invitation WHERE link=NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS umpire_change AFTER UPDATE OF snapshot ON live_match
WHEN NEW.closed=0 AND (json_extract(NEW.snapshot,'$.umpire') IS NOT NULL OR EXISTS(SELECT 1 FROM umpire_duty WHERE link=NEW.id))
BEGIN
 DELETE FROM umpire_duty WHERE link=NEW.id AND locked=0 AND json_type(NEW.snapshot,'$.umpire') IS NOT NULL
 AND official IS NOT json_extract(NEW.snapshot,'$.umpire');
 INSERT OR IGNORE INTO umpire_duty(link,source,official,assigned,teams,event,wins,completed,locked)
 SELECT * FROM umpire_invitation WHERE link=NEW.id AND json_extract(OLD.snapshot,'$.final')=0
 AND NOT EXISTS(SELECT 1 FROM umpire_duty WHERE link=NEW.id);
 UPDATE umpire_duty SET
  completed=CASE WHEN json_extract(NEW.snapshot,'$.playedFinal')=1 THEN coalesce(completed,NEW.changed) END,
  wins=json_extract(NEW.snapshot,'$.wins'),locked=max(locked,json_extract(NEW.snapshot,'$.final'))
 WHERE link=NEW.id AND (json_extract(NEW.snapshot,'$.final')=1 OR completed IS NOT NULL);
END;
CREATE TRIGGER IF NOT EXISTS umpire_close AFTER UPDATE OF closed ON live_match
WHEN NEW.closed=1 BEGIN DELETE FROM umpire_duty WHERE link=NEW.id AND completed IS NULL; END;
