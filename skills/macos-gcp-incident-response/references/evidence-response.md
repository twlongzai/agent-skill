# Evidence, containment, and billing support

## Acquire and track evidence

Before collecting, agree on the destination, access, and retention. Prefer investigator-controlled encrypted storage or an approved evidence repository. A private folder restricts access but does not encrypt its contents. Avoid sync folders and locations the suspected malware can access. Document the limitations of live collection. For high-impact compromise, legal hold, or full disk or memory acquisition, involve qualified incident responders.

Give each artifact an evidence ID. Record what someone else would need to verify the acquisition or repeat the query:

- Case ID, source host and path or cloud resource and query, operator, and authority.
- UTC start and end, source timestamps and timezone, and known clock skew.
- Tool and version, command, privileges, exit status, and side effects.
- Relevant file metadata, including size, owner, mode, extended attributes, and whether it is a symlink.
- Destination, SHA-256 of the acquired bytes, source hash when feasible, and copy verification result.
- Each custody transfer, including who, when, why, how, and the receiving hash.

Capture metadata first. Verify the parent path and check that the authorized source is a regular file. Record any symlink and verify its target separately before reading it. Copy without executing the file or traversing links, and preserve metadata where the tool supports it. Hash the copy and, when practical, the source before and after. If the source changes, retain both observations and flag the copy’s limits. Keep originals separate from working and redacted copies, with separate hashes. Record any limits on preserving timestamps, extended attributes, and resource forks. Use hashes to verify bytes and record provenance separately.

Build the timeline from evidence IDs and timestamps. Separate a recorded event from what it suggests. For example, a launch job pointing to a file and a successful cloud key creation are two observations. Credential theft and a connection between those events remain hypotheses until supported. Treat indicators from articles as leads and report the limits of a negative inspection.

## Choose and verify a response

Address ongoing harm first and preserve a recovery path. Select only the actions the evidence supports. Verify the exact target and check workload dependencies before requesting any required approval.

| Evidence | Scoped action and verification |
| --- | --- |
| Evidence of abuse involving a specific credential | Prefer disabling it where supported and reversible. Explain affected workloads, any irreversible deletion, and the risk of remaining sessions or tokens. Check credential state and later audit activity. |
| Active suspicious host behavior | Consider isolation with a recovery path that preserves access for responders. Account for losing the remote session. Capture volatile evidence when feasible before isolation or restart. |
| Suspicious persistence tied to a specific job and file | Preserve the job definition and resolved target before an approved unload or quarantine. Check how it could relaunch and verify the job and process state afterward. |
| Ongoing cloud spend linked to a resource, identity, or API | Scope the restriction to the implicated target. Verify dependencies and current Google behavior before broader API or billing changes, which can cause outages or data loss. Check resource state and review usage after billing data updates. |
| Compromised access or uncertain system integrity | Rotate affected secrets from a trusted device and review sessions, MFA, and unauthorized IAM grants. Consider a trusted rebuild if system integrity remains uncertain. Keep replacement secrets private and avoid creating long-lived keys as a routine response. |

Set a baseline and success criteria for the approved action. Record its result and verify with fresh checks. State the observation window and remaining coverage gaps. Use a user-approved schedule if a later billing check is needed.

## Draft or submit a billing-support case

Draft from the available facts. Provide the draft inline unless the user requested a file or another authorized destination. Use labeled gaps for missing identifiers, timing, or amounts. Separate the review window from the first and last suspected unauthorized use, and distinguish observed gross cost, the estimated amount in dispute, and the amount invoiced. Keep the report factual even when the abuse or its source remains uncertain.

Include the affected billing account and projects, case contact and case ID when available, affected services and SKUs, currency, data freshness, and the basis for disputing the charges. Cite evidence IDs for discovery, activity, and any approved containment. Ask Google to investigate and review an adjustment for any charges tied to unauthorized usage. Include only the sanitized attachments needed to support the request, with hashes where applicable. Exclude secrets, recovery codes, full payment-card data, and unnecessary personal information.

Before submission, verify the user's billing-account role and the current authenticated route. Google documents direct contact for Billing Account Administrators, a Support Contact Troubleshooter for some other cases, and a reseller route for reseller-managed accounts. Check which unrecognized-charge process applies based on whether the user has a Cloud Billing account. [Get Cloud Billing support](https://docs.cloud.google.com/support/docs/get-billing-support) and [Resolve Cloud Billing issues](https://docs.cloud.google.com/billing/docs/how-to/resolve-issues).

Identify exactly what would be shared and where, then obtain any required authorization before sending or uploading it. Verify the case was created before reporting submission. Preserve the submitted version, case ID, submission time, and any support response. Record agreed follow-up dates and report an adjustment only after confirmation.
