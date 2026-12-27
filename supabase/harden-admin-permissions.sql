BEGIN;

-- Administrators may update status, but not ownership or original submissions.
REVOKE UPDATE ON public.project_enquiries FROM PUBLIC, anon, authenticated;
-- Table-level REVOKE does not remove separately granted column privileges.
DO $$
DECLARE columns_to_revoke text;
BEGIN
  SELECT string_agg(quote_ident(attname), ', ')
  INTO columns_to_revoke
  FROM pg_attribute
  WHERE attrelid = 'public.project_enquiries'::regclass
    AND attnum > 0 AND NOT attisdropped;
  EXECUTE 'REVOKE UPDATE (' || columns_to_revoke ||
    ') ON public.project_enquiries FROM PUBLIC, anon, authenticated';
END;
$$;
GRANT UPDATE (status) ON public.project_enquiries TO authenticated;

-- Existing admin UPDATE RLS policy still applies.
ALTER TABLE public.project_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_admins ENABLE ROW LEVEL SECURITY;

COMMIT;
