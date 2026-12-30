# Phone to PC sync, version 1

The contract between `mobile/` (Android, sender) and `desktop/` (Windows, receiver).
The transfer is one way: the phone sends new clients, the PC never sends client data back.
The PC side is in `desktop/src/main/sync/`; `desktop/tests/reference-phone.ts` is a small
reference phone to copy from.

## Rules the phone must follow

1. Give each new client a random UUID (v4, lower case) when it is created, and never change it.
2. Delete a client from the phone **only** after a response that decrypts correctly and says
   `saved` or `already`. A timeout, an HTTP error or a response that does not decrypt means "keep it".
3. Sending the same client again is always safe: the PC answers `already`.
4. Do not search for existing clients or show duplicates. The PC handles them.

## 1. Pairing

The PC shows a QR code with this text:

    clientportfolio://pair?d=<base64url of the JSON below, no padding>

```json
{
  "v": 1,
  "pc": "0b0e7c0e-5b7e-4b43-9a55-0f8f1f3f2a11",
  "hosts": ["192.168.1.20"],
  "port": 47800,
  "secret": "<32 random bytes, base64url, no padding>"
}
```

`hosts` lists every IPv4 address of the PC, most likely first. Try them in order.
The secret works for one phone, for 10 minutes.

The phone calls `POST /v1/pair`, encrypted with `secret` (see section 3), with `X-Device: pairing`:

```json
{ "name": "Samsung Galaxy A54" }
```

and receives:

```json
{ "device": "<uuid>", "key": "<32 bytes, base64url>" }
```

Store `pc`, `port`, `device`, `key` and the host that worked. Keep `key` in encrypted storage
(Android Keystore). Everything afterwards uses `key`; the secret is no longer valid.

## 2. Finding the PC

The PC's address can change. In order:

1. Try the last host that worked, with `GET /v1/ping`. It is not encrypted and answers
   `{ "app": "client-portfolio", "v": 1, "pc": "<uuid>" }`. Check that `pc` is the paired one.
2. Otherwise broadcast a UDP packet to port **47801**, on the Wi-Fi network, with the text
   `client-portfolio?1 <pc uuid>`. The matching PC replies to the sender with
   `{ "app": "client-portfolio", "v": 1, "pc": "<uuid>", "port": 47800 }`.
   The host is the address the reply came from. Send it 3 times, one second apart, then give up.

Neither answer proves that it is the right PC. Only an encrypted response does (section 3).

The PC tries TCP ports 47800 to 47805 and uses the first free one, so always use the port
from the QR code or from discovery, never a constant.

Plain `http` is used, so the Android app needs a network security configuration that allows
cleartext traffic. The content itself is encrypted.

## 3. Encryption

AES-256-GCM, 12-byte random nonce, 16-byte tag. Never reuse a nonce with the same key.

A request or response body is binary (`Content-Type: application/octet-stream`):

    nonce (12 bytes) | ciphertext | tag (16 bytes)

The plaintext is UTF-8 JSON. The additional authenticated data (AAD) is UTF-8 text:

- request: `v1|request|<path>|<X-Device header>`, for example `v1|request|/v1/clients|3f0c…`
- response: `v1|response|<path>|<X-Device header>|<request nonce, base64url>`

The request nonce in the response AAD ties each answer to its question, so an old or forged
"saved" answer never decrypts.

## 4. Sending a client

`POST /v1/clients`, one client per request, header `X-Device: <device>`, encrypted with `key`:

```json
{
  "id": "7f8a4c1e-1f0e-4d55-9d0b-0c2f8a5e6b77",
  "name": "Nom du client",
  "phone": "98 000 000",
  "address": "Rue, ville",
  "tags": ["Filtres", "Fiat"],
  "createdAt": "2026-12-30T15:20:00Z",
  "photo": "<JPEG, standard base64>"
}
```

| Field | Rule |
|---|---|
| `id` | required, UUID |
| `name` | required, 1 to 200 characters |
| `phone`, `address` | string, may be empty, at most 50 and 500 characters |
| `tags` | array of strings, may be empty, at most 50 tags of 100 characters |
| `createdAt` | required, ISO 8601 UTC |
| `photo` | JPEG or `null`, at most 3 MB before base64. Upright pixels (EXIF rotation applied), longest side about 1200 px, quality about 80, no GPS data |

Response (HTTP 200, encrypted): `{ "status": "saved" }` or `{ "status": "already" }`.
`already` also covers a client that was received and later deleted on the PC.

`POST /v1/ping` with an encrypted `{}` answers `{ "ok": true }`. Use it to show that the PC is ready.

## 5. Errors

Errors are not encrypted, so treat them as hints and never delete anything because of one.
The body is `{ "error": "<code>" }`.

| HTTP | Code | Meaning |
|---|---|---|
| 400 | `invalid` | The content breaks a rule above. Keep the client and show it as refused |
| 401 | `unauthorized` | Unknown device, wrong key, or a QR code replaced by a newer one. Offer to pair again, keep the clients |
| 403 | `pairing_expired` | QR code already used or older than 10 minutes. Show a new QR code on the PC |
| 404 | `not_found` | Unknown path |
| 413 | `too_large` | Body over 5 MB |
| 500 | `failed` | The PC could not save. Try again later |

## 6. File for the USB cable

When the Wi-Fi is down, the phone writes a file named `nouveaux-clients-AAAA-MM-JJ.clients.json`
in its Download folder, and the user imports it on the PC:

```json
{ "format": "client-portfolio-export", "v": 1, "clients": [ … ] }
```

Each entry has the same fields as in section 4. The file is not encrypted.

The PC cannot confirm this import to the phone, so the phone keeps its clients. At the next
Wi-Fi sync the PC answers `already` for them and the phone deletes them, and the file, then.
