INSERT INTO tickets (
  ticket_code,
  title,
  requester,
  priority,
  status,
  created_at,
  updated_at,
  description
)
SELECT
  v.ticket_code,
  v.title,
  v.requester,
  v.priority,
  v.status,
  v.created_at,
  v.updated_at,
  v.description
FROM (
  VALUES
    (
      'TCK-1001',
      'Login issue',
      'Alex Morgan',
      'High',
      'Open',
      '2026-11-20T12:00:00Z'::timestamptz,
      '2026-11-20T12:00:00Z'::timestamptz,
      'Unable to sign in to the employee portal after the SSO certificate update. Browser displays an invalid session redirect error.'
    ),
    (
      'TCK-1002',
      'Unable to reset password',
      'Sarah Chen',
      'Medium',
      'Open',
      '2026-11-21T12:00:00Z'::timestamptz,
      '2026-11-21T12:00:00Z'::timestamptz,
      'Password reset verification link expires immediately upon opening, preventing recovery on corporate email.'
    ),
    (
      'TCK-1003',
      'Software installation request',
      'James Wilson',
      'Low',
      'In Progress',
      '2026-11-22T12:00:00Z'::timestamptz,
      '2026-11-22T12:00:00Z'::timestamptz,
      'Requesting license provisioning and managed installation for Figma Desktop and Notion on workstation LT-409.'
    ),
    (
      'TCK-1004',
      'Email synchronization problem',
      'Emily Davis',
      'High',
      'Open',
      '2026-11-23T12:00:00Z'::timestamptz,
      '2026-11-23T12:00:00Z'::timestamptz,
      'Incoming messages in the desktop mail client are delayed by 45+ minutes compared to webmail.'
    ),
    (
      'TCK-1005',
      'Printer connection issue',
      'Michael Brown',
      'Medium',
      'Resolved',
      '2026-11-24T12:00:00Z'::timestamptz,
      '2026-11-24T12:00:00Z'::timestamptz,
      'Third-floor network printer HP LaserJet M507 appears offline on macOS workstations following Wi-Fi profile update.'
    ),
    (
      'TCK-1006',
      'VPN configuration request',
      'Olivia Taylor',
      'Low',
      'Resolved',
      '2026-11-25T12:00:00Z'::timestamptz,
      '2026-11-25T12:00:00Z'::timestamptz,
      'Need WireGuard VPN client profile and split-tunneling setup guide ahead of upcoming remote travel.'
    )
) AS v(ticket_code, title, requester, priority, status, created_at, updated_at, description)
WHERE NOT EXISTS (SELECT 1 FROM tickets LIMIT 1)
ON CONFLICT (ticket_code) DO NOTHING;

SELECT setval(
  'ticket_code_seq',
  GREATEST(
    1006,
    COALESCE(
      (
        SELECT MAX(CAST(SUBSTRING(ticket_code FROM '^TCK-(\d+)$') AS INTEGER))
        FROM tickets
        WHERE ticket_code ~ '^TCK-\d+$'
      ),
      1006
    )
  ),
  true
);
