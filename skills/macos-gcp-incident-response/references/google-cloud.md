# Google Cloud correlation

For supplied reports or exports, verify the recorded account, project, time window, filter, and any stated limits. Mark missing provenance and coverage. If live reads are authorized, use an existing read-only connector or CLI session on a trusted device. Verify the effective identity, including any configured impersonation, and use explicit identifiers for each approved project, folder, organization, or billing account. Visible resources do not expand that scope. Do not sign in on the suspect Mac, expose tokens or secret values, or create new keys or other persistent credentials.

## Inventory and log coverage

Use the inventory to establish current access and resources. Verify the project ID and number against the approved target. Replace the example identifiers with verified values and keep sensitive output in the approved evidence area.

```sh
gcloud auth list --filter=status:ACTIVE --format='value(account)'
gcloud projects describe PROJECT_ID --format=json
gcloud projects get-iam-policy PROJECT_ID --format=json
gcloud services list --enabled --project=PROJECT_ID --format=json
gcloud iam service-accounts list --project=PROJECT_ID --format=json
gcloud iam service-accounts get-iam-policy SA_EMAIL --project=PROJECT_ID --format=json
gcloud iam service-accounts keys list --iam-account=SA_EMAIL --project=PROJECT_ID --format=json
gcloud logging sinks list --project=PROJECT_ID --format=json
```

- **Access paths.** Inspect project and service-account IAM, including Service Account Token Creator, Workload Identity User, and external principal bindings. Impersonation can occur without creating a key. List key metadata only. Use audit events to establish when access changed. To investigate human account creation, use separately authorized Workspace, Cloud Identity, or identity-provider records.
- **Ongoing costs.** Match unusual SKUs to resources in the approved projects and regions. Check running Vertex AI jobs, deployed endpoints, reservations or provisioned capacity, and relevant compute or storage. Use service-specific read-only list or describe operations. Resources may continue to incur charges after credential revocation or a drop in inference traffic. Record the exact resource, owner, and dependencies for any proposed containment.
- **Log coverage.** For each scope and interval, record accessible buckets or views, retention, exclusions, sink destinations, and the effective audit configuration, including inherited settings and exempted principals. Verify historical settings where possible. Project IAM alone does not establish effective coverage. Admin Activity is always written. Data Access is generally off by default except for BigQuery. Check System Event and Policy Denied where relevant and confirm log type and fields for the specific service and method. Enabling logs requires approval and applies to future requests. Account for cost and privacy before proposing it. [Cloud Audit Logs](https://docs.cloud.google.com/logging/docs/audit), [Data Access configuration and inheritance](https://docs.cloud.google.com/logging/docs/audit/configure-data-access), [service audit documentation](https://docs.cloud.google.com/logging/docs/audit/services).

## Bounded queries

Begin with an explicit UTC interval and the relevant audit log types. Narrow by service or method after confirming where the events are logged. The example uses the entire AuditLog payload type across log categories. Substitute the approved project and incident dates before use. Set `EVIDENCE` to an existing, access-restricted directory approved for raw collection. A new private subdirectory per run keeps retries from overwriting earlier files.

```sh
(
  umask 077
  run_dir=$(mktemp -d "${EVIDENCE:?Set the approved evidence directory}/audit.XXXXXXXX") || exit 1
  status=0
  gcloud logging read \
    'timestamp >= "2026-01-01T00:00:00Z" AND timestamp < "2026-01-02T00:00:00Z" AND protoPayload.@type="type.googleapis.com/google.cloud.audit.AuditLog"' \
    --project=PROJECT_ID --order=asc --limit=1000 --format=json \
    > "$run_dir/results.json" 2> "$run_dir/stderr.txt" || status=$?
  printf '%s\n' "$status" > "$run_dir/exit-status.txt" || exit 1
  printf 'Evidence directory: %s\n' "$run_dir"
  exit "$status"
)
```

Record the effective identity and scope, exact filter, execution time, exit status, and result count when parseable. Treat permission errors, partial or malformed output, and results at the limit as incomplete. Split capped results into adjacent half-open intervals or use authorized pagination or an existing export. If splitting does not resolve saturation, report the gap. Report zero matches only for the actual accessible query and disclose missing coverage, such as unavailable private logs, disabled Data Access, or expired retention. Keep raw results and error text private. Inspect only necessary fields and share sanitized findings. [gcloud logging read](https://docs.cloud.google.com/sdk/gcloud/reference/logging/read), [Logging query language](https://docs.cloud.google.com/logging/docs/view/logging-query-language).

Use this optional clause after validating the relevant services. Keep a broader pass when the service is unknown.

```text
protoPayload.serviceName=("iam.googleapis.com" OR "iamcredentials.googleapis.com" OR "serviceusage.googleapis.com" OR "cloudresourcemanager.googleapis.com" OR "aiplatform.googleapis.com")
```

## Interpreting audit events

- Look for service-account and key creation, IAM changes, API enablement, credential impersonation, and unexpected inference or resource activity. Start with substrings such as `CreateServiceAccount`, `CreateServiceAccountKey`, `EnableService`, and `BatchEnableServices` when versions vary. Inspect full method names and statuses before classifying the activity. Reads, token minting, and inference may require Data Access coverage.
- Record event and receive timestamps, insert ID and log name, service, method, resource, principal, delegation, caller IP and user agent, authorization result, error status, request or operation ID, and key resource name where present. Omit private request payloads from summaries.
- Distinguish a successful request from a completed change. For example, `EnableService` can return a long-running operation. Look for the final outcome. If the supplied record shows a successful status but no completion, report a successful request and leave completion unverified. A current state read can show whether the API is enabled now. [Service Usage `services.enable`](https://docs.cloud.google.com/service-usage/docs/reference/rest/v1/services/enable).
- Check whether `serviceAccountKeyName` or delegation fields support the proposed credential path. A service-account principal establishes the identity presented to the service. A human attribution needs independent evidence. Caller IPs can reflect NAT, proxies, or Google infrastructure. [Service-account audit examples](https://docs.cloud.google.com/iam/docs/audit-logging/examples-service-accounts).
- For model usage, verify the API endpoint, model, location, and credential type. Distinguish the Gemini API used by Google AI Studio (`generativelanguage.googleapis.com`) from Vertex AI, now documented as Gemini Enterprise Agent Platform (`aiplatform.googleapis.com`). Audit logs, inference metadata, and model request/response logging have separate coverage. For inference metadata, check whether the project collected `aiplatform.googleapis.com/inference_request` for the relevant model and interval. Request/response logging can be sampled. Verify the features and settings before drawing conclusions about prompts, token counts, or individual calls. Sensitive payload logging requires approval. [Inference metadata logging](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/capabilities/inference-metadata-logging), [request/response logging](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/capabilities/request-response-logging).

## Billing and chronology

Use existing Billing reports, cost tables, invoices, or an already configured export. Group by project, service, SKU, usage time, location, and currency. Compare with normal usage and approved deployments. Distinguish gross costs, credits, adjustments, taxes, estimated charges, and invoiced amounts. Record the report or export timestamp, its timezone, and the invoice month. Use the query validator or a dry run to estimate BigQuery bytes processed and, for on-demand billing, cost. Verify spending authorization before running a paid query. [BigQuery dry runs](https://docs.cloud.google.com/bigquery/docs/running-queries#dry-run).

Correlate usage time with API metrics, audit events, and containment timestamps. Billing updates can lag and charges posted after containment can reflect earlier usage. A new export may omit the needed historical period. State the observed cost and evidence gaps separately, including any limits on per-key attribution. [Cloud Billing reporting and support](https://docs.cloud.google.com/billing/docs/how-to/resolve-issues).

Alerts-only budgets send notifications. Spend-cap budgets apply to eligible services within a single project and can take time to enforce. Verify the exact project's eligibility, scope, and enforcement behavior before proposing one as containment. [Budgets](https://docs.cloud.google.com/billing/docs/how-to/budgets), [spend-cap budgets](https://docs.cloud.google.com/billing/docs/how-to/budgets-spend-caps).
