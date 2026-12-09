# The Goodreads cover passes, started by an import instead of a clock. An import
# whose books still lack a cover queues one task for its reader; each task seeks
# covers for about two minutes (free sources only: Amazon, Open Library,
# ePagine) and queues the next while some remain. No import, no task, no run:
# this replaced a scheduler job that woke the function every quarter of an hour
# (2,880 runs a month) to find, nearly always, nobody waiting.
#
# Each task is named after its reader, import and remaining count, so the
# import, a retried task and the settings page never start two chains. A task
# that fails is retried with backoff for up to a day, then dropped; the reader's
# next look at the Goodreads settings page, or POST /admin/seek-goodreads-covers
# with no reader, starts the chain again. Cloud Tasks is free under a million
# operations a month: a 1,500-book import is a handful.
locals {
  cover_tasks_queue = "projects/${var.project_id}/locations/${var.region}/queues/goodreads-covers"
}

resource "google_cloud_tasks_queue" "goodreads_covers" {
  project  = google_project.this.project_id
  location = var.region
  name     = "goodreads-covers"

  # Two readers' links at once at most, as the scheduled pass served them: every
  # lookup leaves from the same few Google addresses towards the free sources.
  rate_limits {
    max_dispatches_per_second = 1
    max_concurrent_dispatches = 2
  }

  # A failing link cannot loop hot: a minute, then doubling to an hour between
  # attempts, for at most a day.
  retry_config {
    max_attempts       = 10
    max_retry_duration = "86400s"
    min_backoff        = "60s"
    max_backoff        = "3600s"
    max_doublings      = 6
  }

  # Every task goes to this function's admin route with the admin bearer, set
  # here rather than in each task: no secret is written into a task, and only
  # this queue's configuration holds it, as the scheduler jobs' do.
  http_target {
    http_method = "POST"

    uri_override {
      scheme                    = "HTTPS"
      host                      = trimprefix(google_cloudfunctions2_function.server.service_config[0].uri, "https://")
      uri_override_enforce_mode = "ALWAYS"
      path_override {
        path = "/admin/seek-goodreads-covers"
      }
    }

    header_overrides {
      header {
        key   = "Authorization"
        value = "Bearer ${local.admin_token_value}"
      }
    }
  }

  depends_on = [google_project_service.apis]
}

# The function queues the links itself: the narrowest role, on this queue alone.
# The tasks carry no OIDC token, so the runtime needs no actAs on any account.
resource "google_cloud_tasks_queue_iam_member" "function_enqueuer" {
  project  = google_project.this.project_id
  location = var.region
  name     = google_cloud_tasks_queue.goodreads_covers.name
  role     = "roles/cloudtasks.enqueuer"
  member   = "serviceAccount:${google_service_account.function.email}"
}
