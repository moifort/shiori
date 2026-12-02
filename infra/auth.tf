locals {
  apple_sign_in_configured = var.apple_services_id != "" && var.apple_key_id != "" && var.apple_private_key_path != ""
}

resource "google_identity_platform_config" "this" {
  provider                   = google-beta
  project                    = google_project.this.project_id
  autodelete_anonymous_users = false

  sign_in {
    allow_duplicate_emails = false

    # Email and password for the iOS end-to-end run alone: Apple's sheet cannot be driven by
    # a test, so the e2e build signs the test readers in this way (ios/e2e/README.md). Anyone
    # could create a password account once this is on; the server refuses every password
    # sign-in outside TEST_USER_EMAILS (server/system/auth/password-sign-in.ts).
    email {
      enabled           = true
      password_required = true
    }

    anonymous {
      enabled = false
    }
  }

  depends_on = [google_firebase_project.this]
}

# Apple Sign-In, configured as a built-in (default supported) provider.
# The iOS SDK calls OAuthProvider.appleCredential(...) which targets the
# provider id "apple.com", so a custom OIDC config (oidc.apple.com) would
# never be matched and produces "identity provider configuration is not
# found" at runtime.
#
# Identity Platform accepts the Apple key material as a JSON-encoded
# client_secret; it generates the OAuth JWT internally on each sign-in.
resource "google_identity_platform_default_supported_idp_config" "apple" {
  # Skipped entirely when the Apple credentials are blank. The provider cannot be
  # half-configured: Identity Platform rejects an empty client_id, and a resource
  # created with placeholder key material would fail at the first sign-in rather
  # than at apply time, which is the worse place to find out.
  count = local.apple_sign_in_configured ? 1 : 0

  provider  = google-beta
  project   = google_project.this.project_id
  enabled   = true
  idp_id    = "apple.com"
  client_id = var.apple_services_id

  client_secret = jsonencode({
    teamId     = var.apple_team_id
    keyId      = var.apple_key_id
    privateKey = file(var.apple_private_key_path)
  })

  depends_on = [google_identity_platform_config.this]
}
