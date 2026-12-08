# Mauritius data-protection readiness — Docu Blend Studio and K2-X

**Status: external legal/DPO confirmation required.** This checklist is not a legal opinion and does not establish that registration or any other statutory obligation has been completed.

## Why free operation still matters

The Data Protection Act 2017 regulates processing of personal data. The Data Protection Office's published controller/processor guidance addresses public and private organisations and sole traders that process personal data. A service being free, not incorporated or operated as a small project does not automatically establish an exemption.

The operator should ask the Data Protection Office to determine the correct status and registration route for the actual facts, including whether the operator acts as:
- a data controller for account registration, account administration, security, support and service analytics;
- a processor for any processing performed strictly on behalf of another controller;
- both controller and processor for different activities; and
- an organisation that must designate a Data Protection Officer under the applicable 2026 regulations and any case-specific exceptions.

Do not assume that the app's cloud, identity, storage or AI providers are all processors in every circumstance. Their contracts and independent purposes matter.

## Personal data flows to document

At minimum, create a data-flow register for:
- account email, account ID, authentication and session data;
- file names, file contents, folders, revisions, document metadata and quotas;
- browser/device identifiers, IP/request logs, error diagnostics and security events;
- AI prompts, extracted document text, generated output and research queries;
- repository content imported by an administrator;
- support requests and account deletion/access requests.

Map each item to its purpose, lawful basis, controller/processor role, provider, country/region, retention period, access controls and deletion route.

## Before public access

1. Contact the Mauritius Data Protection Office and ask which registration category applies to the operator's circumstances, including the individual application route if relevant.
2. Ask whether registration is required as controller, processor or both, and what evidence/fees apply to a minor operating with a parent/guardian.
3. Ask how the Data Protection (Designation, Tasks and Position of Data Protection Officers) Regulations 2026 apply from 1 January 2027, including whether any small-operator or sole-trader exception applies.
4. Confirm the lawful basis for account, document, diagnostic, AI and support processing.
5. Verify privacy notices against the live Render, Supabase, Neon, Backblaze and AI-provider configuration.
6. Confirm international-transfer safeguards and provider contracts for data processed outside Mauritius.
7. Set and test retention, expiry, backup deletion, account closure and user-rights request procedures.
8. Prepare a personal-data breach response process, including assessment, records, escalation and any required notification.
9. Keep evidence of consent/Terms acceptance separate from the legal basis for processing; accepting Terms is not automatically consent to every processing purpose.

## Operator age and legal capacity

The operator is 17. Involve a parent or legal guardian and a qualified Mauritius lawyer when deciding who is legally responsible for the service, who enters provider contracts, who is the data controller, who signs registration documents and who owns/licences the project assets. Do not publish private identity documents, home addresses or personal identification numbers in GitHub.

## Official starting points

- [Mauritius Data Protection Office](https://dataprotection.govmu.org/)
- [eDPO portal and application guides, including the individual application route](https://dataprotection.govmu.org/Pages/eDPO.aspx)
- [Official Basic Steps for Individuals (2026 PDF)](https://dataprotection.govmu.org/Documents/2026/Basic%20Steps%20to%20submit%20application%20for%20Individuals.pdf)
- [Controller registration information](https://dataprotection.govmu.org/Pages/Home%20-%20Pages/Take%20Action/Data-Controller.aspx)
- [Processor registration information](https://dataprotection.govmu.org/Pages/Home%20-%20Pages/Take%20Action/Data-Processor.aspx)
- [Registration and renewal of controllers/processors](https://dataprotection.govmu.org/Pages/Home%20-%20Pages/Take%20Action/RegistrationRenewal-of-ControllersProcessors.aspx)
- [Data Protection Act 2017](https://dataprotection.govmu.org/Pages/The%20Law/Data-Protection-Act-2017.aspx)
- [Data Protection Office — 2026 guidance and regulations](https://dataprotection.govmu.org/Pages/Downloads/Guidelines-Data-Protection-Act-2017.aspx)

**Important:** the Office's eDPO portal publishes an individual application guide, but the current official guide says an individual applicant must select an individual BRN beginning with `I`, upload the BRN and/or certificate of incorporation plus a National Identity Card, then use MauPass to submit a controller and/or processor application. The published fee schedule currently lists Rs 1,000 for applicants with 0–5 employees. The guide does not explain how a 17-year-old applicant should obtain the BRN, whether a parent/guardian must apply, or whether a different route is available. Do not invent a BRN, use another person's identity, or submit an application under an assumed legal role. Ask the Office in writing and have a parent/guardian and Mauritius-qualified counsel confirm the lawful applicant and authority first.

Section 14 of the Act states the registration rule subject to section 44; the statutory exception must be assessed against the actual facts, not inferred from the service being free or small. Confirm current forms, fees and evidence requirements directly; do not rely on old screenshots or third-party summaries.

## Evidence to retain

- Written DPO guidance on the correct role and registration route
- Registration application, payment receipt and certificate if required
- DPO appointment/qualification evidence if required
- Data-flow map, provider list, contracts and international-transfer assessments
- Current privacy notice versions and Terms acceptance records
- Retention/deletion tests and breach-response records

**Release rule:** do not claim the service is “fully compliant” or “approved by the DPO” unless the relevant authority has actually issued the applicable evidence.


## DPO designation rules effective 1 January 2027

The Data Protection Office's August 2026 communiqué describes a general rule: a controller must designate a staff member as DPO, and the designated DPO must complete the Office's certification programme. The communiqué also provides a limited case-by-case assessment route for specified situations, including sole traders, companies with no employees, and certain micro/small organisations with very limited personnel and no suitable staff member. This is **not a blanket exemption**. The operator should submit the actual staffing, management, processing and data-risk facts to the Office and obtain its assessment; do not assume that being a one-person or under-18 project automatically qualifies.

Official communiqué: [Designation and Certification of Data Protection Officers — August 2026](https://dataprotection.govmu.org/Communique/DPO_Communique_Designation_Certification.pdf)
