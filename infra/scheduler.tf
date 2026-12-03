# Refreshes the admin metrics projection (user counts, subscribers, App Store
# revenue, GCP bill) once a day, before anyone in France is awake. The endpoint
# is idempotent and admin-token gated, so the scheduler authenticates exactly
# like the CI migration step does.
resource "google_cloud_scheduler_job" "refresh_admin_metrics" {
  project   = google_project.this.project_id
  region    = var.region
  name      = "refresh-admin-metrics"
  schedule  = "0 6 * * *"
  time_zone = "Europe/Paris"

  # The refresh calls App Store Connect (~30 daily reports) and BigQuery; give
  # it the function's full 180s rather than the scheduler's shorter default.
  attempt_deadline = "180s"

  retry_config {
    retry_count = 3
  }

  http_target {
    http_method = "POST"
    uri         = "${google_cloudfunctions2_function.server.service_config[0].uri}/admin/refresh-metrics"
    headers = {
      Authorization = "Bearer ${local.admin_token_value}"
    }
  }

  depends_on = [google_project_service.apis]
}

# Passes over every reader who left the Audible sync on, once a night: titles
# bought since the last pass are catalogued, and imported books follow the
# listening. Runs before the metrics refresh and well before anyone in France is
# awake, so a reader wakes up to a library already up to date.
#
# The endpoint answers 200 even when a reader's sync failed — the body carries
# the counts — so a retry here means the whole population is read again, not one
# revoked device. It is idempotent: what makes a title new is a purchase date the
# previous run already moved past.
resource "google_cloud_scheduler_job" "sync_audible_libraries" {
  project   = google_project.this.project_id
  region    = var.region
  name      = "sync-audible-libraries"
  schedule  = "0 4 * * *"
  time_zone = "Europe/Paris"

  # The job stops on its own after two minutes of the function's 180s ceiling and
  # leaves the readers it could not reach for the next night, so the deadline is
  # the ceiling rather than the scheduler's shorter default.
  attempt_deadline = "180s"

  retry_config {
    retry_count = 1
  }

  http_target {
    http_method = "POST"
    uri         = "${google_cloudfunctions2_function.server.service_config[0].uri}/admin/sync-audible"
    headers = {
      Authorization = "Bearer ${local.admin_token_value}"
    }
  }

  depends_on = [google_project_service.apis]
}

# Passes over every reader who left the Kindle sync on, once a night: titles
# acquired since the last pass are catalogued, and books Kindle newly marks read
# move to read. Its own job rather than a step of the Audible one: the two
# connections are independent, and a reader without a Kindle is never visited.
# Half an hour after the Audible pass, so the two never race on one library.
#
# Answers 200 with the counts even when a reader's pass failed, and is
# idempotent, so a retry re-reads Amazon and finds nothing new to do.
resource "google_cloud_scheduler_job" "sync_kindle_libraries" {
  project   = google_project.this.project_id
  region    = var.region
  name      = "sync-kindle-libraries"
  schedule  = "30 4 * * *"
  time_zone = "Europe/Paris"

  # The job stops on its own after two minutes of the function's 180s ceiling.
  attempt_deadline = "180s"

  retry_config {
    retry_count = 1
  }

  http_target {
    http_method = "POST"
    uri         = "${google_cloudfunctions2_function.server.service_config[0].uri}/admin/sync-kindle"
    headers = {
      Authorization = "Bearer ${local.admin_token_value}"
    }
  }

  depends_on = [google_project_service.apis]
}

# Keeps Découvrir and the sagas' release dates fresh: each hourly run reads again
# the libraries last read a day ago, then looks up on the web the sagas anybody
# follows whose watch is a week old, until two minutes are spent, so the work is
# spread across the week rather than paid for in one burst. Answers 200 with the
# counts, like the Audible sync, so a retry never re-runs everybody for one saga.
resource "google_cloud_scheduler_job" "refresh_discover" {
  project   = google_project.this.project_id
  region    = var.region
  name      = "refresh-discover"
  schedule  = "15 * * * *"
  time_zone = "Europe/Paris"

  attempt_deadline = "180s"

  retry_config {
    retry_count = 0
  }

  http_target {
    http_method = "POST"
    uri         = "${google_cloudfunctions2_function.server.service_config[0].uri}/admin/refresh-discover"
    headers = {
      Authorization = "Bearer ${local.admin_token_value}"
    }
  }

  depends_on = [google_project_service.apis]
}

# The winners of every award ceremony after the latest one known, read off
# Wikidata once a morning, so a ceremony is shown within a day of Wikidata
# recording it. No model call: a winner's edition is looked up only once a
# reader awaits it, by the hourly pass.
resource "google_cloud_scheduler_job" "watch_award_winners" {
  project   = google_project.this.project_id
  region    = var.region
  name      = "watch-award-winners"
  schedule  = "30 6 * * *"
  time_zone = "Europe/Paris"

  attempt_deadline = "180s"

  retry_config {
    retry_count = 1
  }

  http_target {
    http_method = "POST"
    uri         = "${google_cloudfunctions2_function.server.service_config[0].uri}/admin/watch-award-winners"
    headers = {
      Authorization = "Bearer ${local.admin_token_value}"
    }
  }

  depends_on = [google_project_service.apis]
}

# Pushes the volumes that came out to the readers who follow their saga and left
# the alert on, once a morning. No model call: the hourly pass already holds the
# dates, and a volume is pushed once, so a retry sends nothing twice.
resource "google_cloud_scheduler_job" "send_release_alerts" {
  project   = google_project.this.project_id
  region    = var.region
  name      = "send-release-alerts"
  schedule  = "0 9 * * *"
  time_zone = "Europe/Paris"

  attempt_deadline = "180s"

  retry_config {
    retry_count = 1
  }

  http_target {
    http_method = "POST"
    uri         = "${google_cloudfunctions2_function.server.service_config[0].uri}/admin/send-release-alerts"
    headers = {
      Authorization = "Bearer ${local.admin_token_value}"
    }
  }

  depends_on = [google_project_service.apis]
}

# Names, once a week, the volumes newly announced in the sagas each reader
# follows, in one notification. No model call: the hourly pass already holds
# the dates, and a volume is named once, so a retry sends nothing twice.
resource "google_cloud_scheduler_job" "send_release_digest" {
  project   = google_project.this.project_id
  region    = var.region
  name      = "send-release-digest"
  schedule  = "0 18 * * 0"
  time_zone = "Europe/Paris"

  attempt_deadline = "180s"

  retry_config {
    retry_count = 1
  }

  http_target {
    http_method = "POST"
    uri         = "${google_cloudfunctions2_function.server.service_config[0].uri}/admin/send-release-digest"
    headers = {
      Authorization = "Bearer ${local.admin_token_value}"
    }
  }

  depends_on = [google_project_service.apis]
}

# Makes the month's discoveries on the first and tells the readers they are
# there: every ten minutes from ten in the morning to eight at night, so the
# notification lands while readers are awake, a few readers a run — a
# selection is a minute or two of Claude, about €0.10 each. Only readers who
# had a selection before and left the alert on are visited; the second day
# takes the ones a failed generation left behind. Answers 200 with the counts,
# and a retry would only find the readers already made, so none is set.
resource "google_cloud_scheduler_job" "generate_discoveries" {
  project   = google_project.this.project_id
  region    = var.region
  name      = "generate-discoveries"
  schedule  = "*/10 10-19 1,2 * *"
  time_zone = "Europe/Paris"

  attempt_deadline = "180s"

  retry_config {
    retry_count = 0
  }

  http_target {
    http_method = "POST"
    uri         = "${google_cloudfunctions2_function.server.service_config[0].uri}/admin/generate-discoveries"
    headers = {
      Authorization = "Bearer ${local.admin_token_value}"
    }
  }

  depends_on = [google_project_service.apis]
}

# Seeks the covers of an imported Goodreads library every quarter of an hour, so
# they keep coming once the app is closed, on iOS and Android alike. Free cover
# sources only (Amazon, Open Library, ePagine). With nobody waiting a run is one
# Firestore query on the `seekingCovers` flag and nothing else: about 2,900
# reads a month, inside the free tier. A 1,500-book library is done in about
# an hour of runs (up to forty covers a pass, a dozen passes a run).
#
# Answers 200 with the counts, and is idempotent: a book whose cover was sought
# has left the list, so a retry picks up where the last run stopped.
resource "google_cloud_scheduler_job" "seek_goodreads_covers" {
  project   = google_project.this.project_id
  region    = var.region
  name      = "seek-goodreads-covers"
  schedule  = "*/15 * * * *"
  time_zone = "Europe/Paris"

  # The run stops on its own after two minutes of the function's 180s ceiling.
  attempt_deadline = "180s"

  retry_config {
    retry_count = 1
  }

  http_target {
    http_method = "POST"
    uri         = "${google_cloudfunctions2_function.server.service_config[0].uri}/admin/seek-goodreads-covers"
    headers = {
      Authorization = "Bearer ${local.admin_token_value}"
    }
  }

  depends_on = [google_project_service.apis]
}

# The catalogue pass: Kindle ebooks imported without an ISBN looked up in the
# free catalogues (BnF, Open Library), about two dozen a run at one a second.
# A Firestore query on the `awaitingCatalogue` flag, which only a book still to
# be looked up carries: a few thousand reads a month, inside the free tier. No
# model call, nothing billed.
#
# Answers 200 with the counts, and is idempotent: a book looked up has left the
# list, so a retry picks up where the last run stopped.
resource "google_cloud_scheduler_job" "complete_from_catalogues" {
  project   = google_project.this.project_id
  region    = var.region
  name      = "complete-from-catalogues"
  schedule  = "*/15 * * * *"
  time_zone = "Europe/Paris"

  # The run stops on its own after two minutes of the function's 180s ceiling.
  attempt_deadline = "180s"

  retry_config {
    retry_count = 1
  }

  http_target {
    http_method = "POST"
    uri         = "${google_cloudfunctions2_function.server.service_config[0].uri}/admin/complete-from-catalogues"
    headers = {
      Authorization = "Bearer ${local.admin_token_value}"
    }
  }

  depends_on = [google_project_service.apis]
}
