import { db } from '../database.ts';

export interface AuditEntryInput {
  userId?: number | null;
  username: string;
  role: string;
  action: string;
  recordType: string;
  recordId: string;
  previousValue?: string;
  newValue?: string;
  reason?: string;
}

export function recordActivity(entry: AuditEntryInput): void {
  const countRow = db.prepare('SELECT COALESCE(MAX(id), 0) as maxId FROM Activity_Log').get() as { maxId: number };
  const activityCode = `ACT-${1001 + countRow.maxId}`;
  const nowIso = new Date().toISOString();

  db.prepare(`
    INSERT INTO Activity_Log (
      activity_code, user_id, username, role, action, record_type, record_id,
      previous_value, new_value, reason, timestamp
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    activityCode,
    entry.userId ?? null,
    entry.username,
    entry.role,
    entry.action,
    entry.recordType,
    entry.recordId,
    entry.previousValue ?? '',
    entry.newValue ?? '',
    entry.reason ?? '',
    nowIso
  );
}
