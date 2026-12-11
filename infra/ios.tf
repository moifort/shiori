resource "google_firebase_apple_app" "ios" {
  provider     = google-beta
  project      = google_project.this.project_id
  display_name = "Shiori iOS"
  bundle_id    = var.ios_bundle_id
  team_id      = var.apple_team_id

  depends_on = [google_firebase_project.this]
}

data "google_firebase_apple_app_config" "ios" {
  provider = google-beta
  project  = google_project.this.project_id
  app_id   = google_firebase_apple_app.ios.app_id
}

resource "local_file" "google_service_info_plist" {
  filename        = "${path.root}/../ios/Shiori/GoogleService-Info.plist"
  content_base64  = data.google_firebase_apple_app_config.ios.config_file_contents
  file_permission = "0644"
}

# Palier (the GLP-1 journal, ~/Code/ozempic) signs in with Apple through this
# project rather than standing up its own: its health data stays on the phone,
# Firebase only names the user. Registered from the console on 2026-12-11,
# hence the import; its GoogleService-Info.plist lives in that repository.
resource "google_firebase_apple_app" "palier" {
  provider     = google-beta
  project      = google_project.this.project_id
  display_name = "Palier iOS"
  bundle_id    = "com.polyforms.palier.app"
  team_id      = var.apple_team_id

  depends_on = [google_firebase_project.this]
}

import {
  to = google_firebase_apple_app.palier
  id = "projects/shiori-polyforms/iosApps/1:1055259598529:ios:d5b3d9b904c03928a4fe40"
}
