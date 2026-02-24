# intervals-icu (OpenClaw plugin)

Direct Intervals.icu REST/OpenAPI integration for OpenClaw (no MCP bridge required).

## Included tools

- `intervals_icu_request`
- `intervals_icu_list_activities`
- `intervals_icu_get_activity`
- `intervals_icu_search_activities_full`
- `intervals_icu_get_profile`
- `intervals_icu_get_events`
- `intervals_icu_create_event`
- `intervals_icu_get_wellness_for_date`

## Credentials

Store credentials on disk (not in git):

`~/.opencode/intervals-icu.env`

```env
INTERVALS_ICU_API_KEY=...
INTERVALS_ICU_ATHLETE_ID=i...
```

## OpenClaw plugin config

This plugin expects config entry `plugins.entries["intervals-icu"]` in `~/.openclaw/openclaw.json`.

Default config:

```json
{
  "enabled": true,
  "baseUrl": "https://intervals.icu",
  "credentialsFile": "/home/node/.opencode/intervals-icu.env",
  "apiKeyEnv": "INTERVALS_ICU_API_KEY",
  "athleteIdEnv": "INTERVALS_ICU_ATHLETE_ID",
  "timeoutMs": 30000
}
```

## Deploy/update from repo to runtime extension path

Runtime path used by OpenClaw:

`~/.openclaw/extensions/intervals-icu`

Copy files from this repo to runtime path, then restart gateway.
