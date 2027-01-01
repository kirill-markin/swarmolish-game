SELECT id, created_at, category, message, email, build, device, screenshot <> '' AS attached
FROM feedback
WHERE created_at >= ?1 AND created_at < ?2 AND created_at <= ?3
ORDER BY created_at DESC, id DESC
LIMIT ?4 OFFSET ?5;
