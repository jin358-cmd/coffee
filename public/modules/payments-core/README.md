# Chaoxi Payment Core boundaries

The merchant payment and courier settlement UIs are separate modules with separate RLS. Amounts use integer minor units. Provider adapters are reserved for LINE Pay, Apple Pay, Taiwan Pay, JKOPay and WeChat Pay, but none is enabled without a server-held merchant credential and backend verification.

Manual entries are always `manual_unverified`. Approval of a refund/settlement request is an auditable decision, not proof that money moved. Original transactions are never deleted. Do not put provider secrets or sensitive payment data in browser files.
