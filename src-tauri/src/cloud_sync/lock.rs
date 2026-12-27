//! The recovery code and the locks made from it. Convex keeps only locked
//! text, times and a hash of the access token. The phone does the same in
//! `mobile/src/features/cloud/cloudCrypto.ts`, and `testdata/cloud_sync.json`
//! holds both to one format.
use base64::{engine::general_purpose::STANDARD, Engine as _};
use ring::{aead, hkdf, hmac};
use serde::{Deserialize, Serialize};

use super::records::SyncRecord;

pub(super) const CODE_BYTES: usize = 20;
const ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

pub(super) type Code = [u8; CODE_BYTES];

/// 32 letters and digits in groups of four, without the ones that look alike.
pub(super) fn write_code(code: &Code) -> String {
    let mut text = String::new();
    for chunk in code.chunks(5) {
        let bits = chunk
            .iter()
            .fold(0u64, |bits, byte| bits << 8 | u64::from(*byte));
        for place in (0..8).rev() {
            if text.len() % 5 == 4 {
                text.push('-');
            }
            text.push(ALPHABET[(bits >> (place * 5) & 31) as usize] as char);
        }
    }
    text
}

/// Reads a typed code: any case, any spacing, and O, I and L as they look.
pub(super) fn read_code(text: &str) -> Option<Code> {
    let digits: Vec<u64> = text
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .map(|c| {
            let c = match c.to_ascii_uppercase() {
                'O' => '0',
                'I' | 'L' => '1',
                other => other,
            };
            ALPHABET
                .iter()
                .position(|known| *known as char == c)
                .map(|at| at as u64)
        })
        .collect::<Option<_>>()?;
    if digits.len() != CODE_BYTES * 8 / 5 {
        return None;
    }
    let mut code = [0; CODE_BYTES];
    for (group, out) in digits.chunks(8).zip(code.chunks_mut(5)) {
        let bits = group.iter().fold(0u64, |bits, digit| bits << 5 | digit);
        out.copy_from_slice(&bits.to_be_bytes()[3..]);
    }
    Some(code)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Locked {
    pub(super) key: String,
    pub(super) data: String,
    pub(super) updated_at: i64,
}

/// What a locked record starts with; its JSON follows on the next line.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Head {
    kind: String,
    id: String,
    updated_at: i64,
    deleted: bool,
}

/// The keys one recovery code makes, each for a single use.
pub(super) struct Keys {
    pub(super) token: String,
    row: hmac::Key,
    nonce: hmac::Key,
    seal: aead::LessSafeKey,
}

impl Keys {
    pub(super) fn new(code: &Code) -> Self {
        let root = hkdf::Salt::new(hkdf::HKDF_SHA256, b"hari-learn-sync").extract(code);
        let derive = |info: &str| {
            let mut key = [0u8; 32];
            root.expand(&[info.as_bytes()], hkdf::HKDF_SHA256)
                .and_then(|okm| okm.fill(&mut key))
                .expect("32 bytes is a valid HKDF length");
            key
        };
        let seal = aead::UnboundKey::new(&aead::CHACHA20_POLY1305, &derive("v1 seal"))
            .expect("32 bytes is the key length");
        Self {
            token: hex(&derive("v1 token")),
            row: hmac::Key::new(hmac::HMAC_SHA256, &derive("v1 row")),
            nonce: hmac::Key::new(hmac::HMAC_SHA256, &derive("v1 nonce")),
            seal: aead::LessSafeKey::new(seal),
        }
    }

    fn row_key(&self, kind: &str, id: &str) -> String {
        hex(hmac::sign(&self.row, format!("{kind}\n{id}").as_bytes()).as_ref())
    }

    /// The nonce comes from the content itself, so the same record or file locks
    /// to the same data on every device and two of them never share one.
    fn seal(&self, key: &str, bound: String, mut content: Vec<u8>) -> Result<Vec<u8>, String> {
        let mut signer = hmac::Context::with_key(&self.nonce);
        signer.update(key.as_bytes());
        signer.update(b"\n");
        signer.update(&content);
        let mut nonce = [0u8; aead::NONCE_LEN];
        nonce.copy_from_slice(&signer.sign().as_ref()[..aead::NONCE_LEN]);
        self.seal
            .seal_in_place_append_tag(
                aead::Nonce::assume_unique_for_key(nonce),
                aead::Aad::from(bound),
                &mut content,
            )
            .map_err(|_| "Could not lock this for the online copy".to_string())?;
        let mut data = nonce.to_vec();
        data.append(&mut content);
        Ok(data)
    }

    /// None when it was changed on the way, or locked with another code.
    fn open(&self, bound: String, mut data: Vec<u8>) -> Option<Vec<u8>> {
        if data.len() < aead::NONCE_LEN {
            return None;
        }
        let mut sealed = data.split_off(aead::NONCE_LEN);
        let nonce = aead::Nonce::try_assume_unique_for_key(&data).ok()?;
        let length = self
            .seal
            .open_in_place(nonce, aead::Aad::from(bound), &mut sealed)
            .ok()?
            .len();
        sealed.truncate(length);
        Some(sealed)
    }

    /// Where a file is kept online. `id` names it among all of them.
    pub(super) fn file_key(&self, id: &str) -> String {
        self.row_key("file", id)
    }

    pub(super) fn lock_file(&self, key: &str, content: Vec<u8>) -> Result<Vec<u8>, String> {
        self.seal(key, format!("hari-file|1|{key}"), content)
    }

    pub(super) fn unlock_file(&self, key: &str, data: Vec<u8>) -> Option<Vec<u8>> {
        self.open(format!("hari-file|1|{key}"), data)
    }

    pub(super) fn lock(&self, record: &SyncRecord) -> Result<Locked, String> {
        let key = self.row_key(&record.kind, &record.id);
        let head = Head {
            kind: record.kind.clone(),
            id: record.id.clone(),
            updated_at: record.updated_at,
            deleted: record.deleted,
        };
        let mut text = serde_json::to_string(&head).map_err(|e| e.to_string())?;
        text.push('\n');
        text.push_str(&record.json);
        let data = self.seal(&key, bound(&key, record.updated_at), text.into_bytes())?;
        Ok(Locked {
            key,
            data: STANDARD.encode(data),
            updated_at: record.updated_at,
        })
    }

    pub(super) fn unlock(&self, locked: &Locked) -> Option<SyncRecord> {
        let data = STANDARD.decode(&locked.data).ok()?;
        let text = self.open(bound(&locked.key, locked.updated_at), data)?;
        let text = std::str::from_utf8(&text).ok()?;
        let (head, json) = text.split_once('\n')?;
        let head: Head = serde_json::from_str(head).ok()?;
        let whole = head.updated_at == locked.updated_at
            && self.row_key(&head.kind, &head.id) == locked.key;
        whole.then(|| SyncRecord {
            kind: head.kind,
            id: head.id,
            json: json.to_owned(),
            updated_at: head.updated_at,
            deleted: head.deleted,
        })
    }
}

/// Ties a record's text to its place and time, so the server can't swap them.
fn bound(key: &str, updated_at: i64) -> String {
    format!("hari-learn|1|{key}|{updated_at}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    fn code() -> Code {
        std::array::from_fn(|at| (at * 13 + 7) as u8)
    }

    fn row(id: &str, json: &str, updated_at: i64) -> SyncRecord {
        SyncRecord {
            kind: "card".into(),
            id: id.into(),
            json: json.into(),
            updated_at,
            deleted: false,
        }
    }

    #[test]
    fn a_code_reads_back_however_it_is_typed() {
        let text = write_code(&code());
        assert_eq!(text.len(), 39);
        assert_eq!(read_code(&text), Some(code()));
        assert_eq!(
            read_code(&text.to_lowercase().replace('-', " ")),
            Some(code())
        );
        let alike = write_code(&[0; CODE_BYTES]).replace('0', "O");
        assert_eq!(read_code(&alike), Some([0; CODE_BYTES]));
        assert_eq!(read_code(&text[1..]), None);
        assert_eq!(read_code(&text.replace('-', "!")), None);
    }

    /// The phone's tests read the same file, so both lock records alike.
    #[test]
    fn locks_records_in_the_shared_format() {
        let shared: Value =
            serde_json::from_str(include_str!("../../testdata/cloud_sync.json")).unwrap();
        let code = read_code(shared["code"].as_str().unwrap()).unwrap();
        let keys = Keys::new(&code);
        assert_eq!(keys.token, shared["token"].as_str().unwrap());
        for case in shared["records"].as_array().unwrap() {
            let record: SyncRecord = serde_json::from_value(case["record"].clone()).unwrap();
            let locked: Locked = serde_json::from_value(case["locked"].clone()).unwrap();
            assert_eq!(keys.lock(&record).unwrap(), locked);
            assert_eq!(keys.unlock(&locked), Some(record));
        }
        for case in shared["files"].as_array().unwrap() {
            let text = |name: &str| case[name].as_str().unwrap();
            let key = keys.file_key(text("id"));
            assert_eq!(key, text("key"));
            let content = STANDARD.decode(text("content")).unwrap();
            let data = keys.lock_file(&key, content.clone()).unwrap();
            assert_eq!(STANDARD.encode(&data), text("data"));
            assert_eq!(keys.unlock_file(&key, data), Some(content));
        }
    }

    #[test]
    fn a_changed_or_moved_record_does_not_open() {
        let keys = Keys::new(&code());
        let locked = keys.lock(&row("a", "{}", 5)).unwrap();
        let other = keys.lock(&row("b", "{}", 5)).unwrap();
        let bad = [
            Locked {
                updated_at: 6,
                ..locked.clone()
            },
            Locked {
                key: other.key,
                ..locked.clone()
            },
            Locked {
                data: "AAAA".into(),
                ..locked.clone()
            },
            Locked {
                data: "not base64".into(),
                ..locked.clone()
            },
        ];
        for record in bad {
            assert_eq!(keys.unlock(&record), None);
        }
        assert_eq!(Keys::new(&[1; CODE_BYTES]).unlock(&locked), None);
    }

    #[test]
    fn a_file_opens_only_in_its_own_place() {
        let keys = Keys::new(&code());
        let data = keys.lock_file("here", b"picture".to_vec()).unwrap();
        assert_eq!(
            keys.unlock_file("here", data.clone()),
            Some(b"picture".to_vec())
        );
        assert_eq!(keys.unlock_file("there", data.clone()), None);
        assert_eq!(keys.unlock_file("here", data[1..].to_vec()), None);
        assert_eq!(keys.unlock_file("here", Vec::new()), None);
    }
}
