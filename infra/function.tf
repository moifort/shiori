resource "google_service_account" "function" {
  project      = google_project.this.project_id
  account_id   = "shiori-runtime"
  display_name = "Shiori runtime"
}

resource "google_project_iam_member" "function_firestore" {
  project = google_project.this.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.function.email}"
}

# Deleting an account ends with deleting its Firebase Auth user, which needs
# Firebase Authentication admin rights: without them the wipe stops at its last
# step with "insufficient permission", every trace of data already gone.
resource "google_project_iam_member" "function_firebase_auth" {
  project = google_project.this.project_id
  role    = "roles/firebaseauth.admin"
  member  = "serviceAccount:${google_service_account.function.email}"
}

# Android notifications go through Firebase Cloud Messaging, signed with the
# runtime's own credentials. Without this role every send was refused with a
# 403 on cloudmessaging.messages.create (Sentry SHIORI-NODE-1Q, from
# 2026-12-01). The admin role is the narrowest predefined one holding that
# permission: the viewer role cannot send.
resource "google_project_iam_member" "function_fcm" {
  project = google_project.this.project_id
  role    = "roles/firebasecloudmessaging.admin"
  member  = "serviceAccount:${google_service_account.function.email}"
}

# The admin metrics read actual GCP spend from the billing export in BigQuery:
# the function runs the query job here. The export itself belongs to the billing
# account and lives in vinarium-prod (dataset billing_export), where reading it
# was granted by hand — this deploy account cannot grant on another project.
# The project-scoped viewer below covers an export moved here later.
resource "google_project_iam_member" "function_bigquery_job_user" {
  project = google_project.this.project_id
  role    = "roles/bigquery.jobUser"
  member  = "serviceAccount:${google_service_account.function.email}"
}

resource "google_project_iam_member" "function_bigquery_data_viewer" {
  project = google_project.this.project_id
  role    = "roles/bigquery.dataViewer"
  member  = "serviceAccount:${google_service_account.function.email}"
}

# Cloud Functions Gen 2 builds run in Cloud Build under the default Compute
# service account. In a fresh project that role binding is not granted by
# default, so the first deploy fails with "missing permission on the build
# service account". We bind it explicitly to make bootstrap deterministic.
data "google_compute_default_service_account" "default" {
  project    = google_project.this.project_id
  depends_on = [google_project_service.apis]
}

resource "google_project_iam_member" "compute_default_builder" {
  project = google_project.this.project_id
  role    = "roles/cloudbuild.builds.builder"
  member  = "serviceAccount:${data.google_compute_default_service_account.default.email}"
}

resource "google_secret_manager_secret_iam_member" "function" {
  for_each  = google_secret_manager_secret.this
  project   = google_project.this.project_id
  secret_id = each.value.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.function.email}"
}

resource "google_storage_bucket" "source" {
  project                     = google_project.this.project_id
  name                        = "${google_project.this.project_id}-fn-source"
  location                    = local.bucket_location
  force_destroy               = true
  uniform_bucket_level_access = true

  depends_on = [google_project_service.apis]
}

data "archive_file" "source" {
  type        = "zip"
  source_dir  = "${path.root}/../.output/server"
  output_path = "${path.root}/../.output/server-source.zip"
}

resource "google_storage_bucket_object" "source" {
  name   = "source-${data.archive_file.source.output_md5}.zip"
  bucket = google_storage_bucket.source.name
  source = data.archive_file.source.output_path
}

resource "google_cloudfunctions2_function" "server" {
  provider = google-beta
  project  = google_project.this.project_id
  name     = "shiori-server"
  location = var.region

  build_config {
    runtime     = "nodejs22"
    entry_point = "server"

    source {
      storage_source {
        bucket = google_storage_bucket.source.name
        object = google_storage_bucket_object.source.name
      }
    }
  }

  service_config {
    # Cloud Functions defaults to one request per instance on a third of a CPU,
    # and Cloud Run refuses more on less than a whole one. On 2026-10-15, 577
    # requests started 221 instances, each 4 to 8 s cold. The requests mostly
    # wait on Firestore and the models, so one instance serves them together.
    # The globals are per-instance on purpose and the request cache lives on
    # the event, so nothing leaks between requests.
    #
    # Sixteen at once, from eight until 2026-11-10: an opening used to send
    # about nine requests, which spilled onto a second cold instance, and a
    # return from the background still sends four or more per reader (the
    # home's two, Actu's, the library's, Découvrir's when open). Sixteen is
    # bounded by memory, not by the CPU: an idle instance holds about 170 MB
    # (the built bundle, measured on a Mac), and the heaviest request, a scan,
    # about 40 MB while its photo is decoded and re-encoded. Sixteen scans at
    # once is 640 MB on top, which still leaves some 200 MB of the 1 Gi for the
    # collector's slack: no mix of requests can push an instance out of memory.
    # Raise it only with the memory.
    available_memory                 = "1Gi"
    available_cpu                    = "1"
    max_instance_request_concurrency = 16
    # A cold scan was measured at 55s end to end; the 60s Vinarium inherited
    # 504s the request after the models have already been paid for. Mirrors
    # `timeoutSeconds` in nitro.config.ts, which Terraform does not read, and
    # the app waits this long plus a margin (ScanAPI.swift): raise all three
    # together.
    timeout_seconds       = 180
    max_instance_count    = 100
    min_instance_count    = 0
    service_account_email = google_service_account.function.email

    environment_variables = {
      NITRO_FIREBASE_PROJECT_ID = google_project.this.project_id
      # Public, not credentials: the app's App Store id is printed on its store
      # page, and a Firebase uid names an account without opening it. Plain
      # environment variables, so Secret Manager holds only real secrets.
      NITRO_PREMIUM_USER_IDS    = var.premium_user_ids
      NITRO_PREMIUM_USER_EMAILS = var.premium_user_emails
      NITRO_TEST_USER_EMAILS    = var.test_user_emails
      # Admin metrics identifiers — the only real secret of the set, the .p8
      # key, rides the secret_environment_variables block below.
      NITRO_ASC_ISSUER_ID     = var.asc_issuer_id
      NITRO_ASC_KEY_ID        = var.asc_key_id
      NITRO_ASC_VENDOR_NUMBER = var.asc_vendor_number
      NITRO_GCP_BILLING_TABLE = var.gcp_billing_table
      NITRO_GA4_PROPERTY_ID   = var.ga4_property_id
      # Push notifications: the key id and its team are identifiers; the .p8
      # rides the secret_environment_variables block below.
      NITRO_APNS_KEY_ID  = var.apns_key_id
      NITRO_APNS_TEAM_ID = var.apns_key_id != "" ? var.apple_team_id : ""
      # The private bucket holding the cover and avatar photos (see storage.tf).
      NITRO_ATTACHMENTS_BUCKET = google_storage_bucket.attachments.name

      # The App Links file lists the certificates the Android app is signed with.
      NITRO_ANDROID_CERT_SHA256 = join(",", var.android_cert_sha256)

      # The queue the Goodreads cover passes chain through (tasks.tf), named
      # rather than referenced: the queue routes to this function's URI, so a
      # reference would loop. The function's own deterministic Cloud Run URL is
      # what a task falls back to; the queue's routing overrides it.
      NITRO_COVER_TASKS_QUEUE = local.cover_tasks_queue
      NITRO_SELF_URL          = "https://shiori-server-${google_project.this.number}.${var.region}.run.app"
    }

    dynamic "secret_environment_variables" {
      for_each = google_secret_manager_secret.this
      content {
        key        = "NITRO_${replace(upper(secret_environment_variables.key), "-", "_")}"
        project_id = google_project.this.project_id
        secret     = secret_environment_variables.value.secret_id
        version    = "latest"
      }
    }
  }

  depends_on = [
    google_project_iam_member.function_firestore,
    google_project_iam_member.function_fcm,
    google_storage_bucket_iam_member.function_attachments,
    google_service_account_iam_member.function_token_creator,
    google_project_iam_member.compute_default_builder,
    google_secret_manager_secret_iam_member.function,
  ]
}

# Auth is enforced inside the function itself (server/middleware/auth.ts
# verifies the Firebase ID token), so the underlying Cloud Run service is
# left publicly invokable.
resource "google_cloud_run_service_iam_member" "invoker" {
  project  = google_project.this.project_id
  location = var.region
  service  = google_cloudfunctions2_function.server.name
  role     = "roles/run.invoker"
  member   = "allUsers"

  depends_on = [google_org_policy_policy.allow_public_iam]
}

# Every deploy builds a container image into this repository, which Cloud
# Functions creates on its first deploy and never prunes: 273 images and 10 GB
# by 2026-10-15, the only infrastructure line growing on the bill. Any image is
# rebuilt from its commit, so only the running one is worth keeping — and the
# one before it: a deploy that fails after its build leaves a newer image than
# the running one, which a keep count of one would then delete.
import {
  to = google_artifact_registry_repository.functions
  id = "projects/${var.project_id}/locations/${var.region}/repositories/gcf-artifacts"
}

resource "google_artifact_registry_repository" "functions" {
  project       = google_project.this.project_id
  location      = var.region
  repository_id = "gcf-artifacts"
  format        = "DOCKER"
  description   = "This repository is created and used by Cloud Functions for storing function docker images."

  cleanup_policy_dry_run = false

  cleanup_policies {
    id     = "delete-every-version"
    action = "DELETE"
    condition {
      tag_state = "ANY"
    }
  }

  cleanup_policies {
    id     = "keep-the-two-latest"
    action = "KEEP"
    most_recent_versions {
      keep_count = 2
    }
  }

  lifecycle {
    # Cloud Functions labels the repository it created; leave its label alone.
    ignore_changes = [labels]
  }
}
