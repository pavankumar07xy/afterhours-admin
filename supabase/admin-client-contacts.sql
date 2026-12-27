BEGIN;

CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Keep privileged access to Auth data outside the exposed API schema.
CREATE OR REPLACE FUNCTION private.admin_client_contacts()
RETURNS TABLE (id uuid, full_name text, email text, phone text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_afterhours_admin() THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT u.id, COALESCE(p.full_name, ''), u.email::text,
    COALESCE(NULLIF(u.phone::text, ''), contact.phone)
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  LEFT JOIN LATERAL (
    SELECT e.phone FROM public.project_enquiries e
    WHERE e.user_id = u.id AND NULLIF(btrim(e.phone), '') IS NOT NULL
    ORDER BY e.created_at DESC, e.id DESC LIMIT 1
  ) contact ON true
  WHERE u.deleted_at IS NULL
  ORDER BY u.created_at DESC, u.id;
END;
$$;

REVOKE ALL ON FUNCTION private.admin_client_contacts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.admin_client_contacts() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_client_contacts()
RETURNS TABLE (id uuid, full_name text, email text, phone text)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT * FROM private.admin_client_contacts();
$$;

REVOKE ALL ON FUNCTION public.admin_client_contacts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_client_contacts() TO authenticated;

COMMIT;
