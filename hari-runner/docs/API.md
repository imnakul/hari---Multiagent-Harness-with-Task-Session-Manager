# hari-runner API

Address: `http://127.0.0.1:4777`. Send and receive JSON. Every request except `/v1/health` needs this header:

```
Authorization: Bearer <output of `hari-runner token`>
```

| Request | What it does |
| --- | --- |
| `GET /v1/health` | Is it running? Needs no token |
| `GET /v1/providers` | Shows what is installed, signed in or on hold |
| `POST /v1/providers/:id/resume` | Tries a provider that is on hold again now |
| `POST /v1/generate` | Runs a prompt and waits for the answer |
| `POST /v1/jobs` | Creates a job, for now or later |
| `GET /v1/jobs?status=queued&limit=50` | Lists jobs, newest first. Both filters are optional, and `limit` goes up to 200 |
| `GET /v1/jobs/:id` | Shows one job |
| `POST /v1/jobs/:id/cancel` | Cancels a waiting or running job |
| `POST /v1/jobs/:id/retry` | Runs a failed, missed or cancelled job again |
| `POST /v1/schedules` | Creates a repeating job |
| `GET /v1/schedules` | Lists schedules |
| `PATCH /v1/schedules/:id` | Pauses or resumes: `{"enabled": false}` |
| `DELETE /v1/schedules/:id` | Deletes a schedule and cancels its unfinished jobs |

## Request fields

For `generate`, `jobs`, and `request` inside a schedule. Unknown fields are refused, so typing mistakes do not go unnoticed.

| Field | Meaning |
| --- | --- |
| `prompt` | Required. Up to 200,000 characters |
| `system` | Standing instructions, such as tone or language |
| `provider` | `claude`, `codex` or `antigravity`. Default: `defaultProvider` in the settings |
| `fallback` | Providers it may switch to, in order. Default: `fallback` in the settings |
| `model` | Model name for `provider`. Fallback providers use their own default |
| `schema` | JSON Schema with `"type": "object"`, up to 6,000 characters. The answer is checked against it |
| `timeoutSeconds` | 10 to 600. Default: 180 |

Only for `jobs`:

| Field | Meaning |
| --- | --- |
| `runAt` | Date and time with an offset, such as `2027-01-15T09:00:00+05:30`. Default: now |
| `usefulForMinutes` | How long after `runAt` the answer is still worth having. Default: 1440 (24 hours) |
| `idempotencyKey` | The same key returns the first job instead of making another |

For `schedules`: `name`, `cron` (five parts, at most once every 5 minutes), `timezone` (such as `Asia/Kolkata`, default: this computer's), `usefulForMinutes`, and `request`.

## Answer from `generate`

```json
{
  "text": "{\"caption\":\"Chai first.\"}",
  "json": { "caption": "Chai first." },
  "provider": "claude",
  "model": "<name of the model used>",
  "warnings": [],
  "jobId": "98119858-2f75-4809-88a9-a4b794ec5826"
}
```

`json` is there only when you sent a `schema`. `warnings` tells you, for example, that Claude used paid extra usage. If your app closes the connection, the job is cancelled.

Many HTTP clients give up after about 5 minutes. For long work, create a job and read it later.

## A job

| Field | Meaning |
| --- | --- |
| `status` | `queued`, `running`, `succeeded`, `failed`, `missed` or `cancelled` |
| `waitingFor` | `limit`, `login` or `null`. Explains why a queued job is waiting |
| `nextAttemptAt` | When it will be tried next |
| `usefulUntil` | After this time it becomes `missed` |
| `attempts` | Failed attempts so far. Waiting for a limit or sign-in does not count |
| `result` | Same as the `generate` answer, without `jobId` |
| `error` | The last problem: `code`, `message`, and sometimes `provider` and `resetAt` |
| `scheduleId`, `request`, `runAt`, `createdAt`, `startedAt`, `finishedAt` | Where the job came from, and its times |

A schedule also shows `nextRunAt`, `lastRunAt` and `skippedRuns`. A run is skipped when the previous one is unfinished, or when the computer was off for several runs.

## Errors

```json
{ "error": { "code": "limit_reached", "message": "The plan limit has been reached.", "provider": "claude", "resetAt": "2027-01-15T06:30:00.000Z" } }
```

| Code | HTTP | Meaning | What your app can do |
| --- | --- | --- | --- |
| `invalid_request` | 400 or 413 | Something in the request is wrong | Fix it. `message` names the field |
| `unauthorized` | 401 | Missing or wrong token | Use the output of `hari-runner token` |
| `forbidden` | 403 | Unknown web page or host name | Add the page to `allowedOrigins` |
| `not_found` | 404 | No such job, schedule, provider or address | |
| `limit_reached` | 429 | The plan is at its limit | Wait until `resetAt`, or for the `Retry-After` seconds |
| `login_required` | 503 | Not signed in | Ask the user to run `hari-runner login <provider>` |
| `not_installed` | 503 | The provider's tool is missing or too old | Show `message` |
| `billing_mismatch` | 503 | The job would be billed somewhere other than the chosen place, so it was stopped | Show `message` |
| `model_unavailable` | 422 | The model does not exist or is not on this plan | Choose another model |
| `refused` | 422 | The AI declined | Change the prompt |
| `tool_blocked` | 502 | The AI tried to use a tool | Ask for text only in the prompt |
| `invalid_output` | 502 | The answer was empty, cut off or did not match the schema | Try again, or simplify the schema |
| `timeout` | 504 | No answer in time | Raise `timeoutSeconds` |
| `provider_error` | 502 | A problem at the provider | Try again later |
| `cancelled` | 409 | The job was cancelled | |
| `missed` | 503 | The job was not run while it was still useful | Retry it if you still need it |
| `internal_error` | 500 | A bug or a full disk | Look at the hari-runner window |

Your app can also see `missed` and `cancelled` as an `error.code` inside a job.
