-- Balanced client logos (owner 2026-12-16), owned by the `case-study` module (AD-1,
-- AD-22). Forward-only (AD-12): no applied migration is edited.
--
-- Each logo's measured drawing, computed once with sharp when the logo is confirmed
-- (or by the backfill): `fit_ratio` (width / height of the drawing without its margin),
-- `fit_optical` (visual weight correction, 0.85–1.15) and the drawing's box as
-- fractions (0–1) of the whole image (`fit_crop_*`). The slides use them to give every
-- client logo the same visual weight as MAC's; the stored file is never changed (an
-- SVG stays as uploaded). All null: not measured yet, and the logo shows as before.
-- `fit_version` is the measuring algorithm's version. RLS and the revokes on
-- `client_logo` stay as they are.

alter table public.client_logo
  add column fit_ratio real null,
  add column fit_optical real null,
  add column fit_crop_x real null,
  add column fit_crop_y real null,
  add column fit_crop_w real null,
  add column fit_crop_h real null,
  add column fit_version smallint null;

alter table public.client_logo
  add constraint client_logo_fit_check check (
    (
      fit_ratio is null and fit_optical is null and fit_crop_x is null and fit_crop_y is null
      and fit_crop_w is null and fit_crop_h is null and fit_version is null
    )
    or (
      fit_ratio > 0
      and fit_optical between 0.5 and 2
      and fit_crop_x between 0 and 1
      and fit_crop_y between 0 and 1
      and fit_crop_w > 0 and fit_crop_w <= 1
      and fit_crop_h > 0 and fit_crop_h <= 1
      and fit_version >= 1
    )
  );
