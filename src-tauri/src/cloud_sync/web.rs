//! Requests to the user's own Convex project (`cloud/sync`).
use std::io::Read;
use std::time::Duration;

use serde_json::Value;

const TIMEOUT: Duration = Duration::from_secs(60);
/// A file of the largest size on a slow line.
const FILE_TIMEOUT: Duration = Duration::from_secs(300);
const REPLY_MAX: u64 = 64_000_000;

/// The address requests go to, from either address Convex's dashboard shows.
/// Only Convex's own hosts: the access token goes there.
pub(super) fn clean_url(text: &str) -> Result<String, String> {
    let wrong = || {
        "Paste your Convex project’s address, like https://happy-otter-123.convex.site".to_string()
    };
    let text = text.trim();
    let text = if text.contains("://") {
        text.to_owned()
    } else {
        format!("https://{text}")
    };
    let url = url::Url::parse(&text).map_err(|_| wrong())?;
    let host = url.host_str().unwrap_or_default();
    let name = host
        .strip_suffix(".convex.site")
        .or_else(|| host.strip_suffix(".convex.cloud"))
        .ok_or_else(wrong)?;
    let plain = |part: &str| {
        !part.is_empty()
            && part
                .chars()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
    };
    let good = url.scheme() == "https"
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && name.split('.').count() <= 2
        && name.split('.').all(plain);
    good.then(|| format!("https://{name}.convex.site"))
        .ok_or_else(wrong)
}

#[derive(Debug)]
pub(crate) enum Fault {
    /// Sync is off, so there is nothing to do.
    Off,
    /// There is no online copy with this code any more.
    Missing,
    /// The online copy belongs to another recovery code.
    Code,
    /// This file isn't online, or not yet.
    NoFile,
    /// Convex can't answer now; worth trying again by itself.
    Busy(String),
    /// The network is away; worth trying again by itself.
    Later(String),
    Said(String),
}

impl Fault {
    pub(crate) fn said(error: impl std::fmt::Display) -> Self {
        Self::Said(error.to_string())
    }

    pub(super) fn message(self) -> String {
        match self {
            Self::Off => "Online sync is off.".into(),
            Self::Missing => "There’s no online copy with this recovery code.".into(),
            Self::Code => "This online copy opens with a different recovery code.".into(),
            Self::NoFile => "This file isn’t in the online copy.".into(),
            Self::Busy(message) | Self::Later(message) | Self::Said(message) => message,
        }
    }
}

impl From<String> for Fault {
    fn from(message: String) -> Self {
        Self::Said(message)
    }
}

fn read_fault(path: &str, status: u16, body: &str) -> Fault {
    let error = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|body| body["error"].as_str().map(str::to_owned));
    match (status, error.as_deref()) {
        (404, Some("missing")) => Fault::Missing,
        (404, Some("file")) => Fault::NoFile,
        (401 | 403, Some("code")) => Fault::Code,
        // Learn's functions came first, so a project can have only those.
        (404, _) if path.starts_with("/learn/") => Fault::Said(
            "This Convex project isn’t set up for Hari yet. See cloud/sync/README.md.".into(),
        ),
        (404, _) => Fault::Said(
            "Your Convex project needs Hari’s newest functions for this. Run npm run deploy in cloud/sync.".into(),
        ),
        (429 | 500..=599, _) => Fault::Busy(format!(
            "Convex couldn’t answer just now ({status}). Hari tries again by itself."
        )),
        _ => Fault::Said(format!("Convex refused the request ({status}).")),
    }
}

/// The user's project, as one set of devices may use it.
pub(super) struct Site<'a> {
    pub(super) url: &'a str,
    pub(super) token: &'a str,
}

impl Site<'_> {
    pub(super) fn post(&self, path: &str, body: &Value) -> Result<Value, Fault> {
        let reply = self.send(
            path,
            "application/json",
            body.to_string().as_bytes(),
            TIMEOUT,
        )?;
        serde_json::from_slice(&reply).map_err(|_| unreadable())
    }

    /// Keeps a locked file online.
    pub(super) fn put_file(&self, key: &str, data: &[u8]) -> Result<(), Fault> {
        let path = format!("/file/put?key={key}");
        self.send(&path, "application/octet-stream", data, FILE_TIMEOUT)
            .map(|_| ())
            .map_err(|fault| match fault {
                // Sending a large file again and again wouldn't help.
                Fault::Busy(_) => Fault::Said(
                    "Convex didn’t keep a file. Your project’s file storage may be full: see Usage in the Convex dashboard. Text still syncs.".into(),
                ),
                other => other,
            })
    }

    /// None when no device has sent it yet.
    pub(super) fn get_file(&self, key: &str) -> Result<Option<Vec<u8>>, Fault> {
        let body = serde_json::json!({ "key": key }).to_string();
        match self.send(
            "/file/get",
            "application/json",
            body.as_bytes(),
            FILE_TIMEOUT,
        ) {
            Ok(data) => Ok(Some(data)),
            Err(Fault::NoFile) => Ok(None),
            Err(fault) => Err(fault),
        }
    }

    fn send(
        &self,
        path: &str,
        content_type: &str,
        body: &[u8],
        timeout: Duration,
    ) -> Result<Vec<u8>, Fault> {
        let agent = ureq::AgentBuilder::new()
            .timeout(timeout)
            .redirects(0)
            .build();
        let read = |response: ureq::Response| {
            let mut data = Vec::new();
            response
                .into_reader()
                .take(REPLY_MAX)
                .read_to_end(&mut data)
                .map(|_| data)
                .map_err(|_| offline())
        };
        match agent
            .post(&format!("{}{path}", self.url))
            .set("authorization", &format!("Bearer {}", self.token))
            .set("content-type", content_type)
            .send_bytes(body)
        {
            Ok(response) if response.status() == 200 => read(response),
            Ok(response) => Err(read_fault(path, response.status(), "")),
            Err(ureq::Error::Status(status, response)) => {
                let body = read(response).unwrap_or_default();
                Err(read_fault(path, status, &String::from_utf8_lossy(&body)))
            }
            Err(ureq::Error::Transport(_)) => Err(offline()),
        }
    }
}

pub(super) fn unreadable() -> Fault {
    Fault::Said("Convex sent an answer Hari can’t read.".into())
}

fn offline() -> Fault {
    Fault::Later("Couldn’t reach Convex. Hari tries again when you’re online.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_convex_addresses_are_used() {
        for good in [
            "https://happy-otter-123.convex.site",
            " https://happy-otter-123.convex.cloud/ ",
            "happy-otter-123.convex.cloud",
        ] {
            assert_eq!(
                clean_url(good).unwrap(),
                "https://happy-otter-123.convex.site"
            );
        }
        assert_eq!(
            clean_url("https://a-1.eu-west-1.convex.cloud").unwrap(),
            "https://a-1.eu-west-1.convex.site"
        );
        for bad in [
            "",
            "http://a.convex.site",
            "https://a.convex.site:8080",
            "https://user@a.convex.site",
            "https://convex.site",
            "https://a.convex.site.example.com",
            "https://example.com/a.convex.site",
        ] {
            assert!(clean_url(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn tells_a_deleted_copy_from_a_project_without_sync() {
        let fault = |path: &str, status: u16, body: &str| read_fault(path, status, body);
        assert!(matches!(
            fault("/sync", 404, r#"{"error":"missing"}"#),
            Fault::Missing
        ));
        assert!(matches!(
            fault("/file/get", 404, r#"{"error":"file"}"#),
            Fault::NoFile
        ));
        let none = "No matching routes found";
        assert!(fault("/learn/sync", 404, none).message().contains("set up"));
        assert!(fault("/sync", 404, none)
            .message()
            .contains("npm run deploy"));
        assert!(matches!(
            fault("/sync", 403, r#"{"error":"code"}"#),
            Fault::Code
        ));
        assert!(matches!(fault("/sync", 503, ""), Fault::Busy(_)));
    }
}
