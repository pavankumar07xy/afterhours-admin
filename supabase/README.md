# Admin database setup

Applied to the existing `afterhours-agency` project (`hclioozqazmtebglbhnl`).

1. `setup-client-accounts.sql` supplies the existing mobile app's profiles and enquiry ownership policies.
2. `setup-admin-access.sql` adds protected admin membership, the current-user admin check, admin enquiry/profile access, and client projects. Enquiry updates are limited to `status`.
3. `verify-admin-access.sql` checks admin, ordinary client, and anonymous permissions using temporary fixtures inside a rolled-back transaction. Run as the database owner.

The requested existing account `pavankumar07xy@gmail.com` was granted membership separately. No signup or automatic membership grant is included. Future grants must be made by a trusted database owner using a verified Auth user UUID:

```sql
INSERT INTO public.app_admins (user_id)
VALUES ('YOUR-AUTH-USER-UUID')
ON CONFLICT (user_id) DO NOTHING;
```

The dashboard can call `supabase.rpc("is_afterhours_admin")` after sign-in. Database policies enforce access independently of the UI.

Security advisor notes: `app_admins` intentionally has no API policies; its grants are revoked. The explicitly requested SECURITY DEFINER function is intentionally callable by authenticated users, accepts no user ID, checks only `auth.uid()`, and uses an empty search path. Supabase also reports the existing disabled leaked-password protection setting.
