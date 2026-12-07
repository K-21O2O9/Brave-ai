# K2-X Identity — Privacy Notice

**Effective date:** 8 December 2026  
**Service operator:** K210209♤ Studios  
**Contact:** K210209.studios@gmail.com

## 1. Information handled

When an account is created, the service stores the submitted email address, a salted password hash, a unique account identifier, account status and account creation time. It does not store a readable copy of the user's password.

When shared storage is used, the service stores file names, file types, sizes, ownership, application source, timestamps, expiry information and the file's private data chunks.

The service also stores session-token hashes and limited operational security records, including hashed network-address identifiers for rate limiting and hashed user-agent values for session records.

## 2. Why information is used

Information is used to:
- create and authenticate accounts;
- maintain signed-in sessions;
- enforce per-account and platform storage limits;
- associate files with their owners;
- provide uploads, downloads and deletion;
- prevent abuse and apply rate limits;
- expire files and maintain service health.

## 3. Email settings

Email verification, verification messages and email-based password recovery are disabled in the current configuration. Users can register and sign in without receiving an email. Users who lose their password must contact the service administrator for manual assistance.

## 4. File storage and retention

Files are stored in private Cloudflare D1-backed chunks. A file is scheduled to expire seven days after upload begins. Cleanup runs periodically. Account records may remain until the account is deleted by the administrator or another documented retention process applies.

Do not use this service as the only copy of important files. Expired or deleted files may not be recoverable. Service-provider backups and operational retention may be governed by Cloudflare's own policies.

## 5. Access and disclosure

The public portal displays aggregate service statistics, not personal account details or individual file records. A user's private files are returned only after session validation and an ownership check. Administrator endpoints require a valid session and a server-verified administrator role.

Information may be processed by Cloudflare as the infrastructure provider under its applicable terms and privacy documentation. Information may also be disclosed when required by law or to address abuse, security incidents or service integrity.

## 6. Security

The service uses password hashing, random session tokens stored as hashes, session expiry, rate limiting, origin checks, server-side authorization and database-enforced storage limits. No internet service can guarantee absolute security. Users should use unique passwords and protect their devices and sign-in sessions.

## 7. Your choices

Users may delete their own stored files through the account panel. Account deletion and manual account administration are handled by the designated administrator. Contact K210209.studios@gmail.com for account deletion or privacy requests.

## 8. Updates

This notice may be revised as the service changes. The effective date above will be updated when material changes are made.
