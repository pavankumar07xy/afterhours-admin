-- Run as the database owner. All fixtures and changes are rolled back.
BEGIN;
INSERT INTO auth.users (id) VALUES
  ('11111111-1111-4111-8111-111111111111'),
  ('22222222-2222-4222-8222-222222222222');
INSERT INTO public.app_admins (user_id)
VALUES ('11111111-1111-4111-8111-111111111111');
INSERT INTO public.profiles (id, full_name) VALUES
  ('11111111-1111-4111-8111-111111111111', 'Verification admin'),
  ('22222222-2222-4222-8222-222222222222', 'Verification client');
INSERT INTO public.client_projects (client_id, title) VALUES
  ('11111111-1111-4111-8111-111111111111', 'Verification admin project'),
  ('22222222-2222-4222-8222-222222222222', 'Verification client project');
INSERT INTO public.project_enquiries
  (user_id, full_name, email, service, preferred_contact, project_description)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'Verification admin', 'admin@example.com', 'Branding', 'Email', 'Verification enquiry for admin access'),
  ('22222222-2222-4222-8222-222222222222', 'Verification client', 'client@example.com', 'Branding', 'Email', 'Verification enquiry for client access');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
DO $$
DECLARE affected integer;
BEGIN
  ASSERT NOT public.is_afterhours_admin(), 'Client must not be an admin';
  ASSERT (SELECT count(*) = 1 FROM public.profiles), 'Client must see only own profile';
  ASSERT (SELECT count(*) = 1 FROM public.project_enquiries), 'Client must see only own enquiry';
  ASSERT (SELECT count(*) = 1 FROM public.client_projects), 'Client must see only assigned project';
  BEGIN
    INSERT INTO public.app_admins (user_id) VALUES (auth.uid());
    RAISE EXCEPTION 'Client granted admin membership';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM * FROM public.app_admins;
    RAISE EXCEPTION 'Client read admin membership';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.client_projects (title) VALUES ('Unauthorized project');
    RAISE EXCEPTION 'Client created a project';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.client_projects SET status = 'completed';
  GET DIAGNOSTICS affected = ROW_COUNT;
  ASSERT affected = 0, 'Client updated a project';
  DELETE FROM public.client_projects;
  GET DIAGNOSTICS affected = ROW_COUNT;
  ASSERT affected = 0, 'Client deleted a project';
  UPDATE public.project_enquiries SET status = 'contacted';
  GET DIAGNOSTICS affected = ROW_COUNT;
  ASSERT affected = 0, 'Client changed enquiry status';
END;
$$;

SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
DO $$
DECLARE affected integer; project_id uuid;
BEGIN
  ASSERT public.is_afterhours_admin(), 'Admin check failed';
  ASSERT (SELECT count(*) >= 2 FROM public.profiles), 'Admin cannot read profiles';
  ASSERT (SELECT count(*) >= 2 FROM public.project_enquiries), 'Admin cannot read enquiries';
  ASSERT (SELECT count(*) >= 2 FROM public.client_projects), 'Admin cannot read projects';
  UPDATE public.project_enquiries SET status = 'contacted'
  WHERE user_id = '22222222-2222-4222-8222-222222222222';
  GET DIAGNOSTICS affected = ROW_COUNT;
  ASSERT affected = 1, 'Admin cannot change enquiry status';
  BEGIN
    UPDATE public.project_enquiries SET full_name = 'Unauthorized edit'
    WHERE user_id = '22222222-2222-4222-8222-222222222222';
    RAISE EXCEPTION 'Admin changed a protected enquiry field';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  INSERT INTO public.client_projects (title) VALUES ('Verification CRUD project') RETURNING id INTO project_id;
  UPDATE public.client_projects SET status = 'review' WHERE id = project_id;
  GET DIAGNOSTICS affected = ROW_COUNT;
  ASSERT affected = 1, 'Admin project update failed';
  DELETE FROM public.client_projects WHERE id = project_id;
  GET DIAGNOSTICS affected = ROW_COUNT;
  ASSERT affected = 1, 'Admin project delete failed';
END;
$$;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
DO $$
BEGIN
  BEGIN
    PERFORM public.is_afterhours_admin();
    RAISE EXCEPTION 'Anonymous caller executed admin check';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM * FROM public.client_projects;
    RAISE EXCEPTION 'Anonymous caller read projects';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM * FROM public.project_enquiries;
    RAISE EXCEPTION 'Anonymous caller read enquiries';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
RESET ROLE;
SELECT 'Admin, client, and anonymous access assertions passed; fixtures rolled back.' AS result;
ROLLBACK;
