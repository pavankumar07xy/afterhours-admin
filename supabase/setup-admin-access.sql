-- Apply setup-client-accounts.sql first. Membership is granted separately by the database owner.
BEGIN;

-- Administrator membership.
CREATE TABLE IF NOT EXISTS public.app_admins (
  user_id uuid PRIMARY KEY
    REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_admins ENABLE ROW LEVEL SECURITY;

-- Ordinary API users cannot read or change admin membership.
REVOKE ALL ON public.app_admins
FROM PUBLIC, anon, authenticated;

-- Check membership for the current authenticated user.
-- This function does not accept an arbitrary user ID.
CREATE OR REPLACE FUNCTION public.is_afterhours_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.app_admins
    WHERE (SELECT auth.uid()) IS NOT NULL
      AND user_id = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.is_afterhours_admin()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.is_afterhours_admin()
TO authenticated;

ALTER TABLE public.project_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Admins can read all enquiries.
GRANT SELECT ON public.project_enquiries
TO authenticated;

DROP POLICY IF EXISTS "Admins read all enquiries"
ON public.project_enquiries;

CREATE POLICY "Admins read all enquiries"
ON public.project_enquiries
FOR SELECT TO authenticated
USING ((SELECT public.is_afterhours_admin()));

-- Only admins can update enquiry records.
REVOKE UPDATE ON public.project_enquiries FROM PUBLIC, anon, authenticated;
GRANT UPDATE (status) ON public.project_enquiries TO authenticated;

DROP POLICY IF EXISTS "Admins update enquiries"
ON public.project_enquiries;

CREATE POLICY "Admins update enquiries"
ON public.project_enquiries
FOR UPDATE TO authenticated
USING ((SELECT public.is_afterhours_admin()))
WITH CHECK ((SELECT public.is_afterhours_admin()));

-- Admins can view client profiles.
GRANT SELECT ON public.profiles TO authenticated;

DROP POLICY IF EXISTS "Admins read client profiles"
ON public.profiles;

CREATE POLICY "Admins read client profiles"
ON public.profiles
FOR SELECT TO authenticated
USING ((SELECT public.is_afterhours_admin()));




CREATE TABLE IF NOT EXISTS public.client_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  client_id uuid REFERENCES auth.users(id)
    ON DELETE SET NULL,

  title text NOT NULL
    CHECK (char_length(trim(title)) BETWEEN 2 AND 150),

  description text NOT NULL DEFAULT '',

  status text NOT NULL DEFAULT 'planning'
    CHECK (
      status IN (
        'planning',
        'in_progress',
        'review',
        'completed'
      )
    ),

  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_projects_client_id
ON public.client_projects(client_id);

ALTER TABLE public.client_projects ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.client_projects FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
ON public.client_projects TO authenticated;

-- Clients can only read projects assigned to them.
DROP POLICY IF EXISTS "Clients read assigned projects"
ON public.client_projects;

CREATE POLICY "Clients read assigned projects"
ON public.client_projects
FOR SELECT TO authenticated
USING (client_id = (SELECT auth.uid()));

-- Admins can read all projects.
DROP POLICY IF EXISTS "Admins read projects"
ON public.client_projects;

CREATE POLICY "Admins read projects"
ON public.client_projects
FOR SELECT TO authenticated
USING ((SELECT public.is_afterhours_admin()));

-- Admins can create projects.
DROP POLICY IF EXISTS "Admins create projects"
ON public.client_projects;

CREATE POLICY "Admins create projects"
ON public.client_projects
FOR INSERT TO authenticated
WITH CHECK ((SELECT public.is_afterhours_admin()));

-- Admins can update projects.
DROP POLICY IF EXISTS "Admins update projects"
ON public.client_projects;

CREATE POLICY "Admins update projects"
ON public.client_projects
FOR UPDATE TO authenticated
USING ((SELECT public.is_afterhours_admin()))
WITH CHECK ((SELECT public.is_afterhours_admin()));

-- Admins can delete projects.
DROP POLICY IF EXISTS "Admins delete projects"
ON public.client_projects;

CREATE POLICY "Admins delete projects"
ON public.client_projects
FOR DELETE TO authenticated
USING ((SELECT public.is_afterhours_admin()));

COMMIT;
