-- View: public.recent_activity_items

-- DROP VIEW public.recent_activity_items;

CREATE OR REPLACE VIEW public.recent_activity_items
 AS
 SELECT s.id,
    s.project_id,
    s.status,
    u.id AS member_user_id,
    u.full_name AS member_name,
        CASE
            WHEN u.full_name IS NOT NULL AND length(TRIM(BOTH FROM u.full_name)) > 0 THEN upper("left"(split_part(TRIM(BOTH FROM u.full_name), ' '::text, 1), 1) || COALESCE("left"(split_part(TRIM(BOTH FROM u.full_name), ' '::text, 2), 1), ''::text))
            WHEN u.email IS NOT NULL THEN upper("left"(u.email::text, 2))
            ELSE NULL::text
        END AS member_initials,
    (COALESCE(a.name, 'Activity'::character varying)::text || ' • '::text) || COALESCE(s.status::text, 'UNKNOWN'::text) AS message,
    p.name AS project_name,
    GREATEST(0, floor(EXTRACT(epoch FROM now() - s.updated_at) / 60::numeric)::integer) AS minutes_ago,
        CASE COALESCE(s.status::text, ''::text)
            WHEN 'PLANNED'::text THEN '#452103'::text
            WHEN 'SCHEDULED'::text THEN '#141B41'::text
            WHEN 'IN_PROGRESS'::text THEN '#177E89'::text
            WHEN 'COMPLETED'::text THEN '#FFC857'::text
            WHEN 'BLOCKED'::text THEN '#FC814A'::text
            WHEN 'CANCELLED'::text THEN '#DC2626'::text
            ELSE '#141B41'::text
        END AS accent_color
   FROM activity_schedules s
     JOIN projects p ON p.id = s.project_id
     LEFT JOIN activities a ON a.id = s.activity_id
     LEFT JOIN project_members pm ON pm.id = s.project_member_id
     LEFT JOIN users u ON u.id = pm.user_id;

ALTER TABLE public.recent_activity_items
    OWNER TO postgres;
