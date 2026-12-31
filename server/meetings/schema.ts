import {DEFAULT_SPEECH_WORDS} from './automatic.js';
import {initializeSemantic} from './semantic.js';
import {initializeQuality} from './quality.js';
import type postgres from 'postgres';
export async function initializeMeetingWorkflow(sql:postgres.TransactionSql){
  await sql.unsafe(`CREATE TABLE IF NOT EXISTS meeting_meetings(id uuid PRIMARY KEY,title text NOT NULL,meeting_date date,topics jsonb NOT NULL DEFAULT '[]',period text NOT NULL DEFAULT '',research_enabled boolean NOT NULL DEFAULT true,related_sources jsonb NOT NULL DEFAULT '[]',recording_order jsonb NOT NULL DEFAULT '[]',version bigint NOT NULL DEFAULT 0,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),uploaded_at timestamptz NOT NULL DEFAULT clock_timestamp(),deleted_at timestamptz,purged_at timestamptz,merged_into uuid REFERENCES meeting_meetings(id));
  CREATE TABLE IF NOT EXISTS meeting_assets(id uuid PRIMARY KEY,object_path text NOT NULL UNIQUE,storage_mode text NOT NULL,sha256 text NOT NULL UNIQUE,byte_size bigint NOT NULL,duration_ms bigint NOT NULL,content_type text NOT NULL,format text NOT NULL,codec text NOT NULL,verified_at timestamptz NOT NULL DEFAULT clock_timestamp(),purged_at timestamptz);
  ALTER TABLE meeting_recordings ADD COLUMN IF NOT EXISTS meeting_id uuid REFERENCES meeting_meetings(id),ADD COLUMN IF NOT EXISTS part_no integer NOT NULL DEFAULT 1,ADD COLUMN IF NOT EXISTS audio_status text NOT NULL DEFAULT 'available',ADD COLUMN IF NOT EXISTS upload_status text NOT NULL DEFAULT 'pending',ADD COLUMN IF NOT EXISTS asset_id uuid REFERENCES meeting_assets(id),ADD COLUMN IF NOT EXISTS batch_id uuid,ADD COLUMN IF NOT EXISTS fingerprint text,ADD COLUMN IF NOT EXISTS active_transcript_version integer,ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
  INSERT INTO meeting_meetings(id,title,meeting_date,uploaded_at,recording_order) SELECT id,title,meeting_date,coalesce(uploaded_at,created_at),jsonb_build_array(id::text) FROM meeting_recordings WHERE meeting_id IS NULL ON CONFLICT(id) DO NOTHING;
  UPDATE meeting_recordings SET meeting_id=id,upload_status=CASE WHEN state='ready' THEN 'stored' ELSE 'pending' END WHERE meeting_id IS NULL;
  ALTER TABLE meeting_recordings ALTER COLUMN meeting_id SET NOT NULL;
  ALTER TABLE meeting_transcript_versions ADD COLUMN IF NOT EXISTS reason text NOT NULL DEFAULT '',ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'unreviewed',ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,ADD COLUMN IF NOT EXISTS reviewed_by text,ADD COLUMN IF NOT EXISTS provider text,ADD COLUMN IF NOT EXISTS model text,ADD COLUMN IF NOT EXISTS raw_path text;
  UPDATE meeting_recordings r SET active_transcript_version=(SELECT max(version) FROM meeting_transcript_versions v WHERE v.recording_id=r.id) WHERE active_transcript_version IS NULL;
  CREATE INDEX IF NOT EXISTS meeting_recordings_group ON meeting_recordings(meeting_id,part_no);
  CREATE INDEX IF NOT EXISTS meeting_meetings_latest ON meeting_meetings(uploaded_at DESC,id DESC) WHERE deleted_at IS NULL AND merged_into IS NULL;
  CREATE TABLE IF NOT EXISTS meeting_changes(seq bigserial PRIMARY KEY,event_id uuid NOT NULL UNIQUE,meeting_id uuid NOT NULL,op text NOT NULL CHECK(op IN ('upsert','remove')),at timestamptz NOT NULL DEFAULT clock_timestamp());
  CREATE TABLE IF NOT EXISTS meeting_operations(id uuid PRIMARY KEY,meeting_id uuid NOT NULL,request jsonb NOT NULL,response jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp());
  CREATE TABLE IF NOT EXISTS meeting_history(meeting_id uuid NOT NULL,version bigint NOT NULL,doc jsonb NOT NULL,reason text NOT NULL,editor text NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(meeting_id,version));
  CREATE TABLE IF NOT EXISTS meeting_snapshots(id uuid PRIMARY KEY,kind text NOT NULL,body jsonb NOT NULL,watermark bigint NOT NULL DEFAULT 0,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),expires_at timestamptz NOT NULL);
  CREATE TABLE IF NOT EXISTS meeting_admin_sessions(token_hash text PRIMARY KEY,expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp());
  CREATE TABLE IF NOT EXISTS meeting_rate_limits(scope text NOT NULL,identity text NOT NULL,window_at bigint NOT NULL,hits integer NOT NULL DEFAULT 0,bytes bigint NOT NULL DEFAULT 0,PRIMARY KEY(scope,identity,window_at));
  CREATE TABLE IF NOT EXISTS meeting_worker_health(id text PRIMARY KEY,last_seen timestamptz NOT NULL,capabilities jsonb NOT NULL);
  CREATE TABLE IF NOT EXISTS meeting_jobs(id uuid PRIMARY KEY,request_id uuid NOT NULL UNIQUE,type text NOT NULL,meeting_id uuid,recording_id uuid,inputs jsonb NOT NULL,outputs jsonb NOT NULL DEFAULT '{}',state text NOT NULL DEFAULT 'queued',progress integer NOT NULL DEFAULT 0,attempts integer NOT NULL DEFAULT 0,max_attempts integer NOT NULL DEFAULT 5,next_run timestamptz NOT NULL DEFAULT now(),lease_until timestamptz,owner text,error_code text,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),dedup_key text NOT NULL UNIQUE,expires_at timestamptz);
  CREATE INDEX IF NOT EXISTS meeting_jobs_due ON meeting_jobs(next_run,created_at) WHERE state IN ('queued','waiting','running');
  CREATE TABLE IF NOT EXISTS meeting_job_parts(job_id uuid NOT NULL REFERENCES meeting_jobs(id) ON DELETE CASCADE,part_no integer NOT NULL,offset_ms bigint NOT NULL,duration_ms bigint NOT NULL,state text NOT NULL DEFAULT 'queued',attempts integer NOT NULL DEFAULT 0,request_token text,submission jsonb,result jsonb,error_code text,PRIMARY KEY(job_id,part_no));
  CREATE TABLE IF NOT EXISTS meeting_analysis(id uuid PRIMARY KEY,job_id uuid NOT NULL UNIQUE,meeting_id uuid NOT NULL,content jsonb NOT NULL,sources jsonb NOT NULL,state text NOT NULL DEFAULT 'proposed',version integer NOT NULL DEFAULT 1,reviewed_at timestamptz,created_at timestamptz NOT NULL DEFAULT clock_timestamp());`);
  await sql.unsafe(`ALTER TABLE meeting_meetings ADD COLUMN IF NOT EXISTS purge_requested boolean NOT NULL DEFAULT false,ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';
  ALTER TABLE meeting_recordings ADD COLUMN IF NOT EXISTS expected_sha256 text,ADD COLUMN IF NOT EXISTS restore_original_name text;
  CREATE INDEX IF NOT EXISTS meeting_jobs_recording ON meeting_jobs(recording_id,type,created_at DESC);
  CREATE TABLE IF NOT EXISTS meeting_import_parts(id uuid NOT NULL,recording_id uuid NOT NULL,part_no integer NOT NULL,payload jsonb NOT NULL,byte_size integer NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(id,part_no));ALTER TABLE meeting_import_parts ENABLE ROW LEVEL SECURITY`);
  await sql.unsafe(`CREATE TABLE IF NOT EXISTS meeting_automation_settings(id integer PRIMARY KEY CHECK(id=1),doc jsonb NOT NULL,version integer NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT clock_timestamp());ALTER TABLE meeting_automation_settings ENABLE ROW LEVEL SECURITY`);
  await sql.unsafe(`INSERT INTO meeting_automation_settings(id,doc) VALUES(1,$1) ON CONFLICT(id) DO NOTHING`,[sql.json({enabled:true,provider:'clova',boostWords:DEFAULT_SPEECH_WORDS})]);
  await sql.unsafe(`CREATE OR REPLACE FUNCTION meeting_legacy_recording_group() RETURNS trigger LANGUAGE plpgsql AS $owned$
  BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('meeting:'||coalesce(NEW.meeting_id,NEW.id)::text,0));
    IF NEW.meeting_id IS NULL THEN
      INSERT INTO meeting_meetings(id,title,meeting_date,uploaded_at,recording_order) VALUES(NEW.id,NEW.title,NEW.meeting_date,coalesce(NEW.uploaded_at,NEW.created_at),jsonb_build_array(NEW.id::text)) ON CONFLICT(id) DO NOTHING;
      NEW.meeting_id:=NEW.id;
    END IF;
    IF NEW.state='ready' AND NEW.audio_status='available' AND NEW.asset_id IS NULL THEN
      NEW.upload_status:='stored';
      UPDATE meeting_meetings SET uploaded_at=greatest(uploaded_at,NEW.uploaded_at) WHERE id=NEW.meeting_id;
    END IF;
    RETURN NEW;
  END $owned$;
  DROP TRIGGER IF EXISTS meeting_legacy_group ON meeting_recordings;
  CREATE TRIGGER meeting_legacy_group BEFORE INSERT OR UPDATE ON meeting_recordings FOR EACH ROW EXECUTE FUNCTION meeting_legacy_recording_group()`);
  for(const table of ['meeting_meetings','meeting_assets','meeting_changes','meeting_operations','meeting_history','meeting_snapshots','meeting_admin_sessions','meeting_rate_limits','meeting_worker_health','meeting_jobs','meeting_job_parts','meeting_analysis'])await sql.unsafe(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
  await initializeQuality(sql);await initializeSemantic(sql);
}
