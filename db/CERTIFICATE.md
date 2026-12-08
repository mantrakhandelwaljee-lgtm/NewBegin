# Supabase root certificate

`supabase-root.crt` is a public CA certificate, not a credential or private key. Downloaded from the authenticated dashboard’s SSL Configuration link:
https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt

Subject: Supabase Root 2021 CA, Supabase Inc. Expires 26 April 2031. SHA-256 fingerprint:
`80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`

`lib/database-tls.ts` uses it only for Supabase database/pooler hostnames and keeps certificate/hostname verification enabled. Update it from Supabase’s official dashboard if their CA rotates. See [Supabase SSL guidance](https://supabase.com/docs/guides/platform/ssl-enforcement).
