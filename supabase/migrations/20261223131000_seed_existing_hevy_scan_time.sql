-- Preserve the completed-scan time of connections created before separate freshness checks.
update private.hevy_sync_state s
set last_scan_at=c.last_successful_sync_at
from public.provider_connections c
where c.id=s.connection_id and c.user_id=s.user_id and c.backfill_scan_complete
  and s.last_scan_at is null and c.last_successful_sync_at is not null;
