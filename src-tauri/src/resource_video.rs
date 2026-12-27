//! Fork (Hari, L-581): keeps the video of a saved link in the Resources
//! library, with its details and subtitles.
//!
//! The work is done by yt-dlp, which talks to the video's own site, with Deno
//! (YouTube needs a JavaScript runtime) and ffmpeg (joins picture and sound).
//! They are downloaded once, when the owner turns video saving on, and are not
//! part of the app: Deno and ffmpeg are pinned below by checksum; yt-dlp stops
//! working when sites change, so its newest official release is used.

use crate::resource_library::{item_dir, media_target, MediaEntry};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{mpsc, LazyLock, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

const PROGRESS_EVENT: &str = "monocode-resource-video";
/// The most one file may be to sync online too (`ONLINE_MAX_BYTES`).
const MAX_VIDEO: u64 = 1024 * 1024 * 1024;
const HEIGHTS: [u32; 5] = [1080, 720, 480, 360, 240];
const RELEASE: &str = "https://github.com/yt-dlp/yt-dlp/releases/latest/download";
const UPDATE_AFTER: u64 = 3 * 24 * 60 * 60;
/// After a failure a newer yt-dlp is looked for sooner.
const RECHECK_AFTER: u64 = 60 * 60;
const DETAILS_TIMEOUT: Duration = Duration::from_secs(180);
/// A download that says nothing for this long has stopped.
const SILENCE: Duration = Duration::from_secs(300);
const PROGRESS_MARK: &str = "HARI ";
const STOPPED: &str = "Stopped";
const TOO_LARGE: &str = "Video too large";

// ---------------------------------------------------------------- programs

/// A program inside a zip, at a fixed address and with a known checksum.
struct Pinned {
    name: &'static str,
    url: &'static str,
    sha256: &'static str,
    bytes: u64,
}

struct Programs {
    /// yt-dlp's file name in its releases.
    ytdlp: &'static str,
    pinned: [Pinned; 2],
}

macro_rules! pinned {
    ($name:literal, $url:literal, $sha:literal, $bytes:literal) => {
        Pinned {
            name: $name,
            url: concat!("https://files.pythonhosted.org/packages/", $url),
            sha256: $sha,
            bytes: $bytes,
        }
    };
}

/// Deno 2.9.10 from its own PyPI package, ffmpeg 9.0.2 from imageio-ffmpeg's.
fn programs() -> Option<Programs> {
    let (ytdlp, deno, ffmpeg) = match (std::env::consts::OS, std::env::consts::ARCH) {
        ("windows", arch) => {
            let deno = pinned!(
                "deno",
                "3a/c6/b5170c7e5b9dc6953bd2eaa3d0ddbf1225ae1ec4edefee79eb86a98c14fd/deno-2.9.10-py3-none-win_amd64.whl",
                "d3adbccdb1e5e33d3ba738f75ae9ad690957dd82da461510a87cee5131042b66",
                43_116_278
            );
            if arch == "aarch64" {
                (
                    "yt-dlp_arm64.exe",
                    deno,
                    pinned!(
                        "ffmpeg",
                        "7f/d3/577da0f5ad1f7baec1e7c2052bf6a837de4799b634754a36374348da0184/imageio_ffmpeg-0.8.2-py3-none-win_arm64.whl",
                        "bfff5584740caa1e84375f53d3e7dc2dd12051d5c56e3bc3611c76c6e2300c76",
                        37_500_044
                    ),
                )
            } else {
                (
                    "yt-dlp.exe",
                    deno,
                    pinned!(
                        "ffmpeg",
                        "d9/07/73b19acba7237928a8199c5526d9370b842bf51db457c4cbe835d7d2b9cd/imageio_ffmpeg-0.8.2-py3-none-win_amd64.whl",
                        "c5d528e1daa9c17c71d7a600c31e1a0983ca739a20dd014159b2b7431b0b1ea7",
                        38_893_844
                    ),
                )
            }
        }
        ("macos", "aarch64") => (
            "yt-dlp_macos",
            pinned!(
                "deno",
                "e5/d7/ab82fc094f40477c2cbb641406dc32ecbff5edd6800c9674d62e725de975/deno-2.9.10-py3-none-macosx_11_0_arm64.whl",
                "20287722931cebd2c08783ae781fb798d54a96b8d0d982e732e6aa609ae8a3fb",
                39_618_823
            ),
            pinned!(
                "ffmpeg",
                "dc/4d/6dd3d55215c69761ffcdd5042ac761cc8b70f2777f363e0e7850336523d0/imageio_ffmpeg-0.8.2-py3-none-macosx_12_0_arm64.whl",
                "113f7c0b6ea4bbc67005ddb0d8b63ed27a35b01c13c79ea9c459442f627aa4f3",
                22_625_837
            ),
        ),
        ("macos", "x86_64") => (
            "yt-dlp_macos",
            pinned!(
                "deno",
                "68/19/3975b15498bddc6ebd33a3c600cb4ffbc3a686587c651669edaaeba733e3/deno-2.9.10-py3-none-macosx_10_12_x86_64.whl",
                "8b3e3cb5d3fa7dd004b70c2762788a90f2084f8c5373b29fc076d505f8d05746",
                44_121_900
            ),
            pinned!(
                "ffmpeg",
                "9a/ba/3fec33193ac1ac28eb1a096d753955fa1db6cb09affc9eb935f3f6abbb2f/imageio_ffmpeg-0.8.2-py3-none-macosx_10_13_x86_64.whl",
                "f9cbd6416cf0238f0e94167d91b3326b22d4588eeae1fd788c2e7cac9fc0c7c5",
                26_974_745
            ),
        ),
        ("linux", "x86_64") => (
            "yt-dlp_linux",
            pinned!(
                "deno",
                "b9/60/b309b581879accc4eaabe136e21e2093d30e93b672de74be22f221a0164e/deno-2.9.10-py3-none-manylinux_2_27_x86_64.whl",
                "566703b777f84e58031c46df743d02f98d76ddd25af11081b65ee103599a8dee",
                43_008_925
            ),
            pinned!(
                "ffmpeg",
                "5d/14/3b70aad546d18016d41ab45f41046ea0ab857a9b353fdf12f3f07a7a6f15/imageio_ffmpeg-0.8.2-py3-none-manylinux_2_28_x86_64.whl",
                "4749aa8d7c46c0c194373e97d0dba0b8cee66cd1c4fcea84a91ac37d46f79dc1",
                67_998_765
            ),
        ),
        ("linux", "aarch64") => (
            "yt-dlp_linux_aarch64",
            pinned!(
                "deno",
                "c3/8f/fabfd21a58f06b6f8836d1b64e6fe6deb740b4f2064f73267ead97720248/deno-2.9.10-py3-none-manylinux_2_27_aarch64.whl",
                "6dcde5c5c489a82498b476d1ae05e2fab320f87d2f6cad87863576f9927f9007",
                40_841_065
            ),
            pinned!(
                "ffmpeg",
                "1f/bb/215ed2738b3bc7ecfd2021d6017fcecfdd596615ff2ee4316e04ddd34868/imageio_ffmpeg-0.8.2-py3-none-manylinux_2_28_aarch64.whl",
                "adc2265a001ea60b92b11898c01e47a4d1f3ff8443d7d5992c8e907dbfe8da92",
                60_956_994
            ),
        ),
        _ => return None,
    };
    Some(Programs {
        ytdlp,
        pinned: [deno, ffmpeg],
    })
}

/// yt-dlp's size, near enough for the progress of the first download.
const YTDLP_BYTES: u64 = 40_000_000;

/// What is in the programs' folder (`state.json`): name to checksum.
#[derive(Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Installed {
    programs: HashMap<String, String>,
    /// When a newer yt-dlp was last looked for, in seconds.
    checked_at: u64,
}

struct Tools {
    dir: PathBuf,
}

type Report<'a> = &'a dyn Fn(u32);

impl Tools {
    fn of(app: &AppHandle) -> Result<Self, String> {
        let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
        Ok(Self {
            dir: data.join("video-tools"),
        })
    }

    fn path(&self, name: &str) -> PathBuf {
        self.dir
            .join(format!("{name}{}", std::env::consts::EXE_SUFFIX))
    }

    fn installed(&self) -> Installed {
        fs::read(self.dir.join("state.json"))
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default()
    }

    fn remember(&self, change: impl FnOnce(&mut Installed)) -> Result<(), String> {
        let mut installed = self.installed();
        change(&mut installed);
        let bytes = serde_json::to_vec_pretty(&installed).map_err(|e| e.to_string())?;
        crate::resource_library::write_atomic(&self.dir.join("state.json"), &bytes)
    }

    fn ready(&self) -> bool {
        ["yt-dlp", "deno", "ffmpeg"]
            .iter()
            .all(|name| self.path(name).is_file())
    }

    /// Downloads what is missing or no longer the pinned version.
    fn set_up(&self, report: Report) -> Result<(), String> {
        let Programs { pinned, .. } =
            programs().ok_or("Video saving doesn't work on this kind of computer")?;
        fs::create_dir_all(&self.dir).map_err(|e| e.to_string())?;
        let installed = self.installed();
        let missing: Vec<&Pinned> = pinned
            .iter()
            .filter(|program| {
                installed.programs.get(program.name).map(String::as_str) != Some(program.sha256)
                    || !self.path(program.name).is_file()
            })
            .collect();
        let first = !self.path("yt-dlp").is_file();
        let total = missing.iter().map(|program| program.bytes).sum::<u64>()
            + if first { YTDLP_BYTES } else { 0 };
        let mut before = 0;
        if first {
            self.update_ytdlp(&|bytes| report(share(bytes.min(YTDLP_BYTES), total)))?;
            before = YTDLP_BYTES;
        }
        for program in missing {
            let zip = self.dir.join(format!("{}.zip", program.name));
            let seen = |bytes: u64| report(share(before + bytes, total));
            let taken = download(program.url, program.sha256, &zip, &seen)
                .and_then(|()| unpack(&zip, &self.path(program.name)));
            let _ = fs::remove_file(&zip);
            taken?;
            self.remember(|state| {
                state
                    .programs
                    .insert(program.name.into(), program.sha256.into());
            })?;
            before += program.bytes;
        }
        Ok(())
    }

    /// Takes the newest official yt-dlp; false when this one is it.
    fn update_ytdlp(&self, on_bytes: &dyn Fn(u64)) -> Result<bool, String> {
        let asset = programs()
            .ok_or("Video saving doesn't work on this kind of computer")?
            .ytdlp;
        let sums = agent()
            .get(&format!("{RELEASE}/SHA2-256SUMS"))
            .call()
            .map_err(|e| format!("Programs not downloaded: {e}"))?
            .into_string()
            .map_err(|e| format!("Programs not downloaded: {e}"))?;
        let newest = checksum_of(&sums, asset).ok_or("Programs not downloaded: no checksum")?;
        let path = self.path("yt-dlp");
        let current = self.installed().programs.get("yt-dlp").cloned();
        let fresh = current.as_deref() != Some(&newest) || !path.is_file();
        if fresh {
            let part = self.dir.join("yt-dlp.new");
            download(&format!("{RELEASE}/{asset}"), &newest, &part, on_bytes)?;
            make_executable(&part)?;
            fs::rename(&part, &path).map_err(|e| e.to_string())?;
        }
        self.remember(|state| {
            state.programs.insert("yt-dlp".into(), newest);
            state.checked_at = now_secs();
        })?;
        Ok(fresh)
    }

    /// Looks for a newer yt-dlp when the last look is older than `after`. An
    /// update that can't be had now is no reason not to try the video.
    fn keep_current(&self, after: u64) -> bool {
        now_secs().saturating_sub(self.installed().checked_at) > after
            && self.update_ytdlp(&|_| ()).unwrap_or(false)
    }
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn share(done: u64, total: u64) -> u32 {
    if total == 0 {
        return 0;
    }
    (done.saturating_mul(100) / total).min(99) as u32
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(20))
        .timeout_read(Duration::from_secs(60))
        .build()
}

fn checksum_of(sums: &str, asset: &str) -> Option<String> {
    sums.lines().find_map(|line| {
        let (sum, name) = line.split_once(char::is_whitespace)?;
        let hex = sum.len() == 64 && sum.bytes().all(|b| b.is_ascii_hexdigit());
        (hex && name.trim().trim_start_matches('*') == asset).then(|| sum.to_ascii_lowercase())
    })
}

/// Downloads to `target`, which exists afterwards only with the right content.
fn download(url: &str, sha256: &str, target: &Path, on_bytes: &dyn Fn(u64)) -> Result<(), String> {
    let fetch = || -> Result<(), String> {
        let response = agent().get(url).call().map_err(|e| e.to_string())?;
        let mut reader = response.into_reader();
        let mut file = fs::File::create(target).map_err(|e| e.to_string())?;
        let mut hash = Sha256::new();
        let mut buffer = vec![0u8; 256 * 1024];
        let mut done = 0u64;
        loop {
            let read = reader.read(&mut buffer).map_err(|e| e.to_string())?;
            if read == 0 {
                break;
            }
            hash.update(&buffer[..read]);
            file.write_all(&buffer[..read]).map_err(|e| e.to_string())?;
            done += read as u64;
            on_bytes(done);
        }
        let got: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
        if got != sha256 {
            return Err("the checksum is wrong".into());
        }
        file.sync_all().map_err(|e| e.to_string())
    };
    fetch().map_err(|e| {
        let _ = fs::remove_file(target);
        format!("Programs not downloaded: {e}")
    })
}

/// The program in one of the pinned packages: by far its largest file.
fn unpack(zip: &Path, target: &Path) -> Result<(), String> {
    let file = fs::File::open(zip).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;
    let mut largest = (0, 0);
    for index in 0..archive.len() {
        let size = archive.by_index(index).map_err(|e| e.to_string())?.size();
        if size > largest.1 {
            largest = (index, size);
        }
    }
    let part = target.with_extension("new");
    let mut out = fs::File::create(&part).map_err(|e| e.to_string())?;
    let mut entry = archive.by_index(largest.0).map_err(|e| e.to_string())?;
    std::io::copy(&mut entry, &mut out).map_err(|e| e.to_string())?;
    drop(out);
    make_executable(&part)?;
    fs::rename(&part, target).map_err(|e| e.to_string())
}

fn make_executable(path: &Path) -> Result<(), String> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?;
    }
    let _ = path;
    Ok(())
}

// ---------------------------------------------------------------- jobs

#[derive(Default)]
struct Job {
    pid: Option<u32>,
    stopped: bool,
}

/// Videos being saved or waiting their turn, by item id.
static JOBS: LazyLock<Mutex<HashMap<String, Job>>> = LazyLock::new(Mutex::default);
/// One video at a time, and never while the programs change.
static WORK: Mutex<()> = Mutex::new(());

fn jobs() -> MutexGuard<'static, HashMap<String, Job>> {
    JOBS.lock().unwrap_or_else(PoisonError::into_inner)
}

fn work() -> MutexGuard<'static, ()> {
    WORK.lock().unwrap_or_else(PoisonError::into_inner)
}

/// An entry in `JOBS` that goes when the save ends, however it ends.
struct JobGuard(String);

impl JobGuard {
    fn start(id: &str) -> Result<Self, String> {
        let mut jobs = jobs();
        if jobs.contains_key(id) {
            return Err("This video is already being saved".into());
        }
        jobs.insert(id.to_string(), Job::default());
        Ok(Self(id.to_string()))
    }

    fn stopped(&self) -> bool {
        jobs().get(&self.0).is_none_or(|job| job.stopped)
    }

    fn set_pid(&self, pid: Option<u32>) {
        if let Some(job) = jobs().get_mut(&self.0) {
            job.pid = pid;
        }
    }
}

impl Drop for JobGuard {
    fn drop(&mut self) {
        jobs().remove(&self.0);
    }
}

fn ask_stop(id: &str) -> bool {
    let pid = {
        let mut jobs = jobs();
        let Some(job) = jobs.get_mut(id) else {
            return false;
        };
        job.stopped = true;
        job.pid
    };
    if let Some(pid) = pid {
        crate::harness::kill_tree(pid);
    }
    true
}

/// Stops saving the item's video and waits until its files are closed, so its
/// folder can be moved (Windows doesn't move a folder with open files).
pub fn stop(id: &str) {
    if !ask_stop(id) {
        return;
    }
    let until = Instant::now() + Duration::from_secs(3);
    while Instant::now() < until && jobs().contains_key(id) {
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// The app is closing.
pub fn stop_all() {
    let ids: Vec<String> = jobs().keys().cloned().collect();
    for id in ids {
        ask_stop(&id);
    }
}

// ---------------------------------------------------------------- yt-dlp

/// One run of yt-dlp: what it printed, or its own error line.
fn run(
    tools: &Tools,
    folder: &Path,
    args: &[String],
    job: &JobGuard,
    timeout: Duration,
    on_line: &mut dyn FnMut(&str) -> Result<(), String>,
) -> Result<(), String> {
    if job.stopped() {
        return Err(STOPPED.into());
    }
    let mut command = Command::new(tools.path("yt-dlp"));
    crate::harness::isolate_child(&mut command);
    let mut child = command
        .current_dir(folder)
        .env("PYTHONIOENCODING", "utf-8")
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start yt-dlp: {e}"))?;
    let pid = child.id();
    // Its helpers go with it, also when Hari is ended from outside.
    #[cfg(windows)]
    let _tree = crate::harness::WindowsJob::attach(pid);
    job.set_pid(Some(pid));

    enum Line {
        Out(String),
        Err(String),
    }
    let (send, lines) = mpsc::channel();
    fn listen(
        stream: impl Read + Send + 'static,
        wrap: fn(String) -> Line,
        send: mpsc::Sender<Line>,
    ) {
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stream);
            let mut line = Vec::new();
            while matches!(reader.read_until(b'\n', &mut line), Ok(read) if read > 0) {
                let text = String::from_utf8_lossy(&line).trim().to_string();
                line.clear();
                if send.send(wrap(text)).is_err() {
                    break;
                }
            }
        });
    }
    if let Some(out) = child.stdout.take() {
        listen(out, Line::Out, send.clone());
    }
    if let Some(err) = child.stderr.take() {
        listen(err, Line::Err, send.clone());
    }
    drop(send);

    let mut error = None;
    let mut heard = Instant::now();
    let mut failed = None;
    loop {
        match lines.recv_timeout(Duration::from_millis(250)) {
            Ok(Line::Out(line)) => {
                heard = Instant::now();
                if let Err(reason) = on_line(&line) {
                    failed = Some(reason);
                    break;
                }
            }
            Ok(Line::Err(line)) => {
                heard = Instant::now();
                if let Some(said) = line.strip_prefix("ERROR:") {
                    error = Some(said.trim().chars().take(600).collect::<String>());
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
        if job.stopped() {
            failed = Some(STOPPED.into());
            break;
        }
        if heard.elapsed() > timeout {
            failed = Some("The download timed out".into());
            break;
        }
    }
    if failed.is_some() {
        crate::harness::kill_tree(pid);
    }
    let status = child.wait().map_err(|e| e.to_string());
    job.set_pid(None);
    if job.stopped() {
        return Err(STOPPED.into());
    }
    if let Some(reason) = failed {
        return Err(reason);
    }
    if status?.success() {
        return Ok(());
    }
    Err(error.unwrap_or_else(|| "yt-dlp could not save this video".into()))
}

fn arguments(tools: &Tools, height: u32) -> Vec<String> {
    let runtime = format!("deno:{}", tools.path("deno").display());
    let ffmpeg = tools.path("ffmpeg").display().to_string();
    // H.264 and AAC play in every window of Hari and on the phone.
    let order = format!("res:{height},fps:30,vcodec:h264,acodec:aac");
    [
        // The owner's own yt-dlp settings and plugins stay out of it.
        "--ignore-config",
        "--no-plugin-dirs",
        "--no-playlist",
        "--playlist-items",
        "1",
        "--color",
        "never",
        "--no-mtime",
        "--socket-timeout",
        "20",
        "--js-runtimes",
        &runtime,
        "--ffmpeg-location",
        &ffmpeg,
        "-o",
        "video.%(ext)s",
        "-f",
        "bv*+ba/b",
        "-S",
        &order,
        "--merge-output-format",
        "mp4",
    ]
    .map(String::from)
    .to_vec()
}

fn with(mut args: Vec<String>, more: &[&str]) -> Vec<String> {
    args.extend(more.iter().map(|arg| arg.to_string()));
    args
}

const INFO: &str = "video.info.json";
const SIZE: &str = "%(filesize,filesize_approx)s";

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoDetails {
    title: Option<String>,
    author: Option<String>,
    /// `2026-12-27`.
    published: Option<String>,
    seconds: Option<u64>,
    description: Option<String>,
    thumbnail: Option<String>,
}

fn text(info: &Value, name: &str, max: usize) -> Option<String> {
    let value = info.get(name)?.as_str()?.trim();
    (!value.is_empty()).then(|| value.chars().take(max).collect())
}

fn details_of(info: &Value) -> VideoDetails {
    let published = text(info, "upload_date", 8)
        .filter(|date| date.len() == 8 && date.bytes().all(|b| b.is_ascii_digit()))
        .map(|date| format!("{}-{}-{}", &date[..4], &date[4..6], &date[6..]));
    VideoDetails {
        title: text(info, "title", 300),
        author: text(info, "channel", 200).or_else(|| text(info, "uploader", 200)),
        published,
        seconds: info
            .get("duration")
            .and_then(Value::as_f64)
            .map(|seconds| seconds.round() as u64)
            .filter(|seconds| *seconds > 0),
        description: text(info, "description", 6000),
        thumbnail: text(info, "thumbnail", 2000).filter(|url| url.starts_with("http")),
    }
}

/// The subtitles worth keeping: written ones first, in the video's language,
/// else the ones the site made from the sound. Never a machine translation.
fn subtitles_of(info: &Value) -> Option<(String, bool)> {
    let languages = |name: &str| -> Vec<String> {
        info.get(name)
            .and_then(Value::as_object)
            .map(|map| {
                map.keys()
                    .filter(|key| *key != "live_chat")
                    .cloned()
                    .collect()
            })
            .unwrap_or_default()
    };
    let spoken = text(info, "language", 20);
    let short = |language: &str| language.split('-').next().unwrap_or("").to_lowercase();
    let find = |list: &[String], wanted: &str| -> Option<String> {
        list.iter()
            .find(|key| key.as_str() == wanted)
            .or_else(|| list.iter().find(|key| short(key) == short(wanted)))
            .cloned()
    };
    let written = languages("subtitles");
    if let Some(found) = spoken
        .as_deref()
        .and_then(|language| find(&written, language))
        .or_else(|| spoken.is_none().then(|| find(&written, "en")).flatten())
    {
        return Some((found, false));
    }
    let heard = languages("automatic_captions");
    heard
        .iter()
        .find(|key| key.ends_with("-orig"))
        .cloned()
        .or_else(|| {
            spoken
                .as_deref()
                .and_then(|language| find(&heard, language))
        })
        .map(|found| (found, true))
        .or_else(|| {
            find(&written, "en")
                .or_else(|| written.first().cloned())
                .map(|found| (found, false))
        })
}

/// Letters that mean something in yt-dlp's language patterns, made plain.
fn escaped(language: &str) -> String {
    language
        .chars()
        .flat_map(|c| {
            let plain = c.is_alphanumeric() || c == '-' || c == '_';
            (!plain).then_some('\\').into_iter().chain(Some(c))
        })
        .collect()
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Subtitles {
    language: String,
    /// Made by the site from the sound.
    automatic: bool,
    /// WebVTT.
    data: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedVideo {
    details: VideoDetails,
    subtitles: Option<Subtitles>,
    video: Option<MediaEntry>,
    /// Why there is no video, when the rest could be had.
    error: Option<String>,
}

/// Counts a video's parts (picture, then sound), which yt-dlp reports one by one.
#[derive(Default)]
struct Counter {
    before: u64,
    current: u64,
    total: u64,
}

impl Counter {
    /// `HARI <bytes> <total of this part>`: percent, or that it is too large.
    fn take(&mut self, line: &str, whole: Option<u64>) -> Result<Option<u32>, String> {
        let Some(numbers) = line.strip_prefix(PROGRESS_MARK) else {
            return Ok(None);
        };
        let mut numbers = numbers
            .split_whitespace()
            .map(|n| n.parse::<f64>().ok().map(|n| n as u64));
        let Some(done) = numbers.next().flatten() else {
            return Ok(None);
        };
        if done < self.current {
            self.before += self.current;
        }
        self.current = done;
        self.total = numbers.next().flatten().unwrap_or(self.total);
        let all = self.before + done;
        if all.max(self.before + self.total) > MAX_VIDEO {
            return Err(TOO_LARGE.into());
        }
        let total = whole.unwrap_or(0).max(self.before + self.total);
        Ok(Some(share(all, total)))
    }
}

/// A folder of its own for one download, inside the item's `local/` (which
/// stays out of git), gone when the download ends.
struct WorkFolder(PathBuf);

const WORK_PREFIX: &str = ".video-";

impl WorkFolder {
    fn new(item: &Path) -> Result<Self, String> {
        let local = item.join("local");
        fs::create_dir_all(&local).map_err(|e| e.to_string())?;
        // Left by a download that Hari was closed during.
        for entry in fs::read_dir(&local).into_iter().flatten().flatten() {
            if entry.file_name().to_string_lossy().starts_with(WORK_PREFIX) {
                let _ = fs::remove_dir_all(entry.path());
            }
        }
        let folder = local.join(format!("{WORK_PREFIX}{}", uuid::Uuid::new_v4().simple()));
        fs::create_dir(&folder).map_err(|e| e.to_string())?;
        Ok(Self(folder))
    }
}

impl Drop for WorkFolder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
        // Only when it is empty.
        if let Some(local) = self.0.parent() {
            let _ = fs::remove_dir(local);
        }
    }
}

/// The finished file, once every part of the download is joined.
fn finished(folder: &Path) -> Option<PathBuf> {
    fs::read_dir(folder)
        .ok()?
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.file_stem().is_some_and(|stem| stem == "video"))
        .find(|path| {
            path.extension().is_some_and(|ext| {
                ["mp4", "webm", "mov", "mkv", "m4v"].contains(&ext.to_string_lossy().as_ref())
            })
        })
}

fn file_name(title: Option<&str>, path: &Path) -> String {
    let extension = path.extension().unwrap_or_default().to_string_lossy();
    let title: String = title
        .unwrap_or("video")
        .chars()
        .map(|c| {
            if "#%/\\".contains(c) || c.is_control() {
                ' '
            } else {
                c
            }
        })
        .take(60)
        .collect();
    let title = title.trim().trim_end_matches('.');
    format!(
        "{}.{extension}",
        if title.is_empty() { "video" } else { title }
    )
}

fn read_info(
    tools: &Tools,
    folder: &Path,
    url: &str,
    height: u32,
    job: &JobGuard,
) -> Result<(Value, Option<u64>), String> {
    let mut size = None;
    run(
        tools,
        folder,
        &with(
            arguments(tools, height),
            &[
                "--no-simulate",
                "--skip-download",
                "--write-info-json",
                "--no-write-playlist-metafiles",
                "-O",
                SIZE,
                "--",
                url,
            ],
        ),
        job,
        DETAILS_TIMEOUT,
        &mut |line| {
            size = size.or_else(|| line.parse::<f64>().ok().map(|n| n as u64));
            Ok(())
        },
    )?;
    let info = fs::read(folder.join(INFO)).map_err(|_| "No video could be found".to_string())?;
    let info = serde_json::from_slice(&info).map_err(|e| e.to_string())?;
    Ok((info, size))
}

fn read_subtitles(tools: &Tools, folder: &Path, info: &Value, job: &JobGuard) -> Option<Subtitles> {
    let (language, automatic) = subtitles_of(info)?;
    let which = if automatic {
        "--write-auto-subs"
    } else {
        "--write-subs"
    };
    // Some sites give a form that can't be turned into text; the video is
    // still worth saving.
    run(
        tools,
        folder,
        &with(
            arguments(tools, HEIGHTS[0]),
            &[
                "--load-info-json",
                INFO,
                "--skip-download",
                which,
                "--sub-langs",
                &escaped(&language),
                "--sub-format",
                "vtt/srt/best",
                "--convert-subs",
                "vtt",
            ],
        ),
        job,
        DETAILS_TIMEOUT,
        &mut |_| Ok(()),
    )
    .ok()?;
    let path = fs::read_dir(folder)
        .ok()?
        .flatten()
        .map(|entry| entry.path())
        .find(|path| path.extension().is_some_and(|ext| ext == "vtt"))?;
    let bytes = fs::read(path).ok().filter(|b| b.len() <= 8 * 1024 * 1024)?;
    Some(Subtitles {
        language: language.trim_end_matches("-orig").to_string(),
        automatic,
        data: String::from_utf8_lossy(&bytes).into_owned(),
    })
}

/// The best height, from the wanted one down, whose video isn't too large.
fn fitting(
    tools: &Tools,
    folder: &Path,
    height: u32,
    size: Option<u64>,
    job: &JobGuard,
) -> Result<(u32, Option<u64>), String> {
    let mut size = size;
    if size.is_none_or(|size| size <= MAX_VIDEO) {
        return Ok((height, size));
    }
    for lower in HEIGHTS.into_iter().filter(|lower| *lower < height) {
        size = None;
        run(
            tools,
            folder,
            &with(
                arguments(tools, lower),
                &["--load-info-json", INFO, "--simulate", "-O", SIZE],
            ),
            job,
            DETAILS_TIMEOUT,
            &mut |line| {
                size = size.or_else(|| line.parse::<f64>().ok().map(|n| n as u64));
                Ok(())
            },
        )?;
        if size.is_some_and(|size| size <= MAX_VIDEO) {
            return Ok((lower, size));
        }
    }
    Err(TOO_LARGE.into())
}

fn take_video(
    tools: &Tools,
    item: &Path,
    folder: &Path,
    title: Option<&str>,
    (height, size): (u32, Option<u64>),
    job: &JobGuard,
    report: Report,
) -> Result<MediaEntry, String> {
    let (height, size) = fitting(tools, folder, height, size, job)?;
    let template = format!(
        "download:{PROGRESS_MARK}%(progress.downloaded_bytes)s %(progress.total_bytes,progress.total_bytes_estimate)s"
    );
    let mut counter = Counter::default();
    run(
        tools,
        folder,
        &with(
            arguments(tools, height),
            &[
                "--load-info-json",
                INFO,
                "--quiet",
                "--progress",
                "--newline",
                "--progress-template",
                &template,
            ],
        ),
        job,
        SILENCE,
        &mut |line| {
            if let Some(percent) = counter.take(line, size)? {
                report(percent);
            }
            Ok(())
        },
    )?;
    let path = finished(folder).ok_or("yt-dlp could not save this video")?;
    let bytes = fs::metadata(&path).map_err(|e| e.to_string())?.len();
    if bytes > MAX_VIDEO {
        return Err(TOO_LARGE.into());
    }
    let (target, file, local_only) = media_target(item, &file_name(title, &path), bytes);
    fs::rename(&path, &target).map_err(|e| e.to_string())?;
    Ok(MediaEntry {
        file,
        bytes,
        local_only,
    })
}

/// Everything about one video. An error means not even its details were had.
fn save(
    tools: &Tools,
    item: &Path,
    url: &str,
    height: u32,
    job: &JobGuard,
    report: Report,
) -> Result<SavedVideo, String> {
    tools.set_up(&|_| ())?;
    tools.keep_current(UPDATE_AFTER);
    let folder = WorkFolder::new(item)?;
    let first = read_info(tools, &folder.0, url, height, job);
    let (info, size) = match first {
        // The site may have changed since this yt-dlp was made.
        Err(reason) if reason != STOPPED && tools.keep_current(RECHECK_AFTER) => {
            read_info(tools, &folder.0, url, height, job)?
        }
        other => other?,
    };
    let details = details_of(&info);
    if matches!(
        info.get("live_status").and_then(Value::as_str),
        Some("is_live" | "is_upcoming")
    ) || info.get("is_live").and_then(Value::as_bool) == Some(true)
    {
        return Ok(SavedVideo {
            details,
            subtitles: None,
            video: None,
            error: Some("Video is live".into()),
        });
    }
    let subtitles = read_subtitles(tools, &folder.0, &info, job);
    let taken = take_video(
        tools,
        item,
        &folder.0,
        details.title.as_deref(),
        (height, size),
        job,
        report,
    );
    if job.stopped() {
        if let Ok(media) = &taken {
            let _ = fs::remove_file(item.join(&media.file));
        }
        return Err(STOPPED.into());
    }
    let (video, error) = match taken {
        Ok(video) => (Some(video), None),
        Err(reason) => (None, Some(reason)),
    };
    Ok(SavedVideo {
        details,
        subtitles,
        video,
        error,
    })
}

// ---------------------------------------------------------------- commands

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoTools {
    /// Whether this kind of computer can save videos at all.
    supported: bool,
    ready: bool,
    /// On disk.
    bytes: u64,
    /// To download when it isn't set up.
    download_bytes: u64,
}

fn status(tools: &Tools) -> VideoTools {
    let programs = programs();
    VideoTools {
        supported: programs.is_some(),
        ready: tools.ready(),
        bytes: fs::read_dir(&tools.dir)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|entry| entry.metadata().ok())
            .map(|meta| meta.len())
            .sum(),
        download_bytes: programs.map_or(0, |programs| {
            YTDLP_BYTES + programs.pinned.iter().map(|p| p.bytes).sum::<u64>()
        }),
    }
}

/// Sends whole percents of `id` (null: the programs) to every window.
fn reporter<'a>(app: &'a AppHandle, id: Option<&'a str>) -> impl Fn(u32) + 'a {
    let last = std::cell::Cell::new(u32::MAX);
    move |percent| {
        if last.replace(percent) != percent {
            let _ = app.emit(PROGRESS_EVENT, json!({ "id": id, "percent": percent }));
        }
    }
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn resources_video_tools(app: AppHandle) -> Result<VideoTools, String> {
    blocking(move || Ok(status(&Tools::of(&app)?))).await
}

/// Downloads the programs, when the owner turns video saving on.
#[tauri::command]
pub async fn resources_video_set_up(app: AppHandle) -> Result<VideoTools, String> {
    blocking(move || {
        let _work = work();
        let tools = Tools::of(&app)?;
        tools.set_up(&reporter(&app, None))?;
        Ok(status(&tools))
    })
    .await
}

#[tauri::command]
pub async fn resources_video_remove_tools(app: AppHandle) -> Result<VideoTools, String> {
    blocking(move || {
        let _work = work();
        let tools = Tools::of(&app)?;
        match fs::remove_dir_all(&tools.dir) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => {}
        }
        Ok(status(&tools))
    })
    .await
}

/// Saves a link's video into the item, at most `height` lines high.
#[tauri::command]
pub async fn resources_video_save(
    app: AppHandle,
    root: String,
    id: String,
    url: String,
    height: u32,
) -> Result<SavedVideo, String> {
    let item = item_dir(&root, &id)?;
    blocking(move || {
        crate::link_preview::check_public_url(&url)?;
        let height = HEIGHTS
            .into_iter()
            .find(|known| *known <= height)
            .unwrap_or(720);
        let job = JobGuard::start(&id)?;
        let _work = work();
        save(
            &Tools::of(&app)?,
            &item,
            &url,
            height,
            &job,
            &reporter(&app, Some(&id)),
        )
    })
    .await
}

#[tauri::command]
pub async fn resources_video_stop(id: String) -> Result<(), String> {
    blocking(move || {
        stop(&id);
        Ok(())
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_checksum_of_exactly_one_file() {
        let sum = "4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6";
        let sums = format!(
            "{}  yt-dlp\n{sum}  yt-dlp.exe\nbad  yt-dlp_macos\n",
            "0".repeat(64)
        );
        assert_eq!(checksum_of(&sums, "yt-dlp.exe").as_deref(), Some(sum));
        assert_eq!(checksum_of(&sums, "yt-dlp_macos"), None);
        assert_eq!(checksum_of(&sums, "yt-dlp_x86.exe"), None);
    }

    #[test]
    fn picks_subtitles_in_the_spoken_language_and_no_translation() {
        let pick = |info: Value| subtitles_of(&info);
        let vtt = json!([{ "ext": "vtt" }]);
        assert_eq!(
            pick(
                json!({ "language": "en-US", "subtitles": { "de": vtt, "en": vtt, "live_chat": vtt } })
            ),
            Some(("en".into(), false))
        );
        assert_eq!(
            pick(
                json!({ "language": "hi", "subtitles": { "en": vtt }, "automatic_captions": { "en": vtt, "hi": vtt, "hi-orig": vtt } })
            ),
            Some(("hi-orig".into(), true))
        );
        assert_eq!(
            pick(json!({ "language": "hi", "subtitles": { "en": vtt } })),
            Some(("en".into(), false))
        );
        assert_eq!(pick(json!({ "subtitles": { "live_chat": vtt } })), None);
        assert_eq!(escaped("zh-Hans.x"), "zh-Hans\\.x");
    }

    #[test]
    fn reads_the_details_a_site_gives() {
        let details = details_of(&json!({
            "title": " Springs ", "uploader": "Asha", "upload_date": "20261203",
            "duration": 61.6, "description": "", "thumbnail": "data:x"
        }));
        assert_eq!(details.title.as_deref(), Some("Springs"));
        assert_eq!(details.author.as_deref(), Some("Asha"));
        assert_eq!(details.published.as_deref(), Some("2026-12-03"));
        assert_eq!(details.seconds, Some(62));
        assert!(details.description.is_none() && details.thumbnail.is_none());
    }

    #[test]
    fn counts_picture_and_sound_as_one_download() {
        let mut counter = Counter::default();
        assert_eq!(counter.take("[info] x", Some(200)), Ok(None));
        assert_eq!(counter.take("HARI 80 160", Some(200)), Ok(Some(40)));
        assert_eq!(counter.take("HARI 160 160", Some(200)), Ok(Some(80)));
        assert_eq!(counter.take("HARI 20 40", Some(200)), Ok(Some(90)));
        assert_eq!(counter.take("HARI 40 40", Some(200)), Ok(Some(99)));
        let mut unknown = Counter::default();
        // A size nobody knows is no progress to show.
        assert_eq!(unknown.take("HARI 50 NA", None), Ok(Some(0)));
        assert_eq!(unknown.take("HARI 60 120.5", None), Ok(Some(50)));
        let large = format!("HARI 1 {}", MAX_VIDEO + 1);
        assert_eq!(unknown.take(&large, None), Err(TOO_LARGE.into()));
    }

    #[test]
    fn names_the_file_after_the_video() {
        let path = Path::new("video.mp4");
        assert_eq!(file_name(Some("Part #2: 100%"), path), "Part  2: 100.mp4");
        assert_eq!(file_name(Some(" # "), path), "video.mp4");
        assert_eq!(file_name(Some("AC/DC"), path), "AC DC.mp4");
        assert!(file_name(Some(&"é".repeat(200)), path).chars().count() <= 64);
    }

    #[test]
    fn a_stopped_save_ends_and_can_start_again() {
        let id = "stop-test-1";
        let job = JobGuard::start(id).unwrap();
        assert!(JobGuard::start(id).is_err());
        assert!(!job.stopped());
        assert!(ask_stop(id));
        assert!(job.stopped());
        drop(job);
        assert!(!ask_stop(id));
        assert!(!JobGuard::start(id).unwrap().stopped());
    }

    #[test]
    fn clears_what_a_closed_download_left() {
        let item = std::env::temp_dir().join(format!("hari-video-{}", uuid::Uuid::new_v4()));
        let old = item.join("local").join(".video-old");
        fs::create_dir_all(&old).unwrap();
        fs::write(item.join("local").join("mine.mp4"), b"x").unwrap();
        let folder = WorkFolder::new(&item).unwrap();
        assert!(!old.exists());
        let path = folder.0.clone();
        drop(folder);
        assert!(!path.exists());
        assert!(item.join("local").join("mine.mp4").exists());
        fs::remove_dir_all(&item).unwrap();
    }

    /// Serves `body` once per request on this computer.
    fn serve(body: Vec<u8>) -> String {
        let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
        let address = format!("http://{}", server.server_addr());
        std::thread::spawn(move || {
            for request in server.incoming_requests() {
                let _ = request.respond(tiny_http::Response::from_data(body.clone()));
            }
        });
        address
    }

    #[test]
    fn a_program_is_kept_only_with_the_right_checksum() {
        let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
        let options = zip::write::SimpleFileOptions::default();
        for (name, content) in [
            ("a/readme", "small"),
            ("a/scripts/deno", "the program itself"),
        ] {
            zip.start_file(name, options).unwrap();
            zip.write_all(content.as_bytes()).unwrap();
        }
        let body = zip.finish().unwrap().into_inner();
        let sum: String = Sha256::digest(&body)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        let size = body.len() as u64;
        let url = serve(body);
        let dir = std::env::temp_dir().join(format!("hari-tools-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let (zip, program) = (dir.join("deno.zip"), dir.join("deno"));

        let wrong = download(&url, &"0".repeat(64), &zip, &|_| ());
        assert!(wrong.unwrap_err().contains("checksum"));
        assert!(!zip.exists());

        let seen = std::cell::Cell::new(0);
        download(&url, &sum, &zip, &|bytes| seen.set(bytes)).unwrap();
        assert_eq!(seen.get(), size);
        unpack(&zip, &program).unwrap();
        assert_eq!(fs::read_to_string(&program).unwrap(), "the program itself");
        fs::remove_dir_all(&dir).unwrap();
    }

    /// The whole way, over the network: `HARI_VIDEO_TEST=<folder to keep the
    /// programs in> cargo test keeps_a_real_video -- --ignored`.
    #[test]
    #[ignore = "downloads about 150 MB"]
    fn keeps_a_real_video() {
        let base = PathBuf::from(std::env::var("HARI_VIDEO_TEST").unwrap());
        let tools = Tools {
            dir: base.join("tools"),
        };
        let seen = Mutex::new(Vec::new());
        let report = |percent| seen.lock().unwrap().push(percent);
        tools.set_up(&report).unwrap();
        assert!(tools.ready());
        let item = base.join("item");
        fs::create_dir_all(&item).unwrap();
        let url = "https://storage.googleapis.com/shaka-demo-assets/angel-one/dash.mpd";

        let job = JobGuard::start("live-test-1").unwrap();
        let saved = save(&tools, &item, url, 720, &job, &report).unwrap();
        println!("{saved:?} {:?}", seen.lock().unwrap());
        let video = saved.video.unwrap();
        assert!(video.bytes > 5_000_000 && item.join(&video.file).is_file());
        assert_eq!(fs::read_dir(&item).unwrap().count(), 1);

        let missing = save(
            &tools,
            &item,
            "https://storage.googleapis.com/shaka-demo-assets/none.mp4",
            720,
            &job,
            &report,
        );
        println!("{missing:?}");
        assert!(missing.is_err());
        drop(job);

        // Stop ends a running download at once and leaves nothing behind.
        let started = Instant::now();
        let running = std::thread::spawn({
            let (dir, item) = (tools.dir.clone(), item.clone());
            move || {
                let job = JobGuard::start("live-test-2").unwrap();
                save(&Tools { dir }, &item, url, 720, &job, &|_| ()).map(|_| ())
            }
        });
        std::thread::sleep(Duration::from_millis(1500));
        stop("live-test-2");
        assert_eq!(running.join().unwrap(), Err(STOPPED.into()));
        println!("stopped after {:?}", started.elapsed());
        assert_eq!(fs::read_dir(&item).unwrap().count(), 1);
        fs::remove_dir_all(&item).unwrap();
    }
}
