-- Balanced client logos, fix (owner 2026-12-16). Forward-only (AD-12):
-- `20261216160000_case_study_client_logo_fit.sql` is applied and stays as it is.
--
-- Its `client_logo_fit_check` let a partly measured row through: with one `fit_*`
-- column null and the others set, the "all set" branch is NULL rather than false,
-- and a CHECK passes on NULL. Now the measure is all null or all set, then in range.
-- Rows already stored are all null or all set (the app writes every column at once).

alter table public.client_logo drop constraint client_logo_fit_check;

alter table public.client_logo
  add constraint client_logo_fit_check check (
    num_nonnulls(fit_ratio, fit_optical, fit_crop_x, fit_crop_y, fit_crop_w, fit_crop_h, fit_version) = 0
    or (
      num_nulls(fit_ratio, fit_optical, fit_crop_x, fit_crop_y, fit_crop_w, fit_crop_h, fit_version) = 0
      and fit_ratio > 0
      and fit_optical between 0.5 and 2
      and fit_crop_x between 0 and 1
      and fit_crop_y between 0 and 1
      and fit_crop_w > 0 and fit_crop_w <= 1
      and fit_crop_h > 0 and fit_crop_h <= 1
      and fit_version >= 1
    )
  );
