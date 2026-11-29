-- LEG-05 : preuve de l'acceptation des conditions d'utilisation et de la politique de confidentialité.
-- Nullable : un compte antérieur à ces documents n'a pas d'acceptation enregistrée.
ALTER TABLE "account" ADD COLUMN "terms_accepted_at" TIMESTAMPTZ(3),
ADD COLUMN "terms_version" VARCHAR(16);

ALTER TABLE "account" ADD CONSTRAINT "account_terms_both_or_none"
  CHECK (("terms_accepted_at" IS NULL) = ("terms_version" IS NULL));
