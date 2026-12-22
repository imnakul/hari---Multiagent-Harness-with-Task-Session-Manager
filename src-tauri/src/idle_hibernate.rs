//! Fork (Hari, L-292, L-468): Auto-hibernate.
//!
//! When it is on, the computer counts as idle once no chat is working (every
//! workspace window reports its own) and nobody has touched the keyboard or
//! mouse for the chosen idle time. Then a countdown runs in a small window on
//! top of every app (hidden from screen sharing) and on the phone; when it
//! ends, the computer hibernates. Any key, mouse move, working chat or Stop
//! (on the desktop or the phone) starts the wait over. The switch and both
//! times are saved, so it stays on after hibernating and after a restart.
//!
//! Rust owns the clock, so every window and the phone show the same countdown:
//! changes go out as the `monocode-idle-hibernate` event and the phone's
//! `idle.hibernate` signal, each with the time the countdown ends.

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::window::{Effect, EffectsBuilder};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder, Window,
};

pub const EVENT: &str = "monocode-idle-hibernate";
/// The phone's signal (see `mobile_events::signal`).
const SIGNAL: &str = "idle.hibernate";
const FILE: &str = "idle-hibernate.json";
use crate::window::HIBERNATE_COUNTDOWN_LABEL as COUNTDOWN_LABEL;
const TICK: Duration = Duration::from_secs(1);
/// A gap this long between ticks means the computer slept: start over.
const SLEPT_GAP_MS: u64 = 10_000;

pub const IDLE_MINUTES_MIN: u32 = 1;
pub const IDLE_MINUTES_MAX: u32 = 240;
pub const IDLE_MINUTES_DEFAULT: u32 = 10;
pub const COUNTDOWN_SECONDS_MIN: u32 = 10;
pub const COUNTDOWN_SECONDS_MAX: u32 = 600;
pub const COUNTDOWN_SECONDS_DEFAULT: u32 = 60;

/// Logical size of the countdown window.
const PILL_WIDTH: f64 = 340.0;
const PILL_HEIGHT: f64 = 52.0;
/// Gap from the right edge of the screen (L-553).
const PILL_RIGHT: f64 = 14.0;

fn default_idle() -> u32 {
    IDLE_MINUTES_DEFAULT
}
fn default_countdown() -> u32 {
    COUNTDOWN_SECONDS_DEFAULT
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    #[serde(default)]
    pub on: bool,
    #[serde(default = "default_idle")]
    pub idle_minutes: u32,
    #[serde(default = "default_countdown")]
    pub countdown_seconds: u32,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            on: false,
            idle_minutes: IDLE_MINUTES_DEFAULT,
            countdown_seconds: COUNTDOWN_SECONDS_DEFAULT,
        }
    }
}

impl Settings {
    fn clamped(self) -> Self {
        Self {
            on: self.on,
            idle_minutes: self.idle_minutes.clamp(IDLE_MINUTES_MIN, IDLE_MINUTES_MAX),
            countdown_seconds: self
                .countdown_seconds
                .clamp(COUNTDOWN_SECONDS_MIN, COUNTDOWN_SECONDS_MAX),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Phase {
    Off,
    Waiting,
    /// Epoch ms when the computer hibernates.
    Countdown {
        ends_at: u64,
    },
}

struct State {
    settings: Settings,
    /// Workspace windows with a chat working.
    busy: HashSet<String>,
    /// Epoch ms of the last chat work, Stop, switch-on or wake.
    quiet_since: u64,
    phase: Phase,
    last_tick: u64,
}

static STATE: Mutex<Option<State>> = Mutex::new(None);

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn with<T>(f: impl FnOnce(&mut State) -> T) -> Option<T> {
    let mut guard = STATE.lock().ok()?;
    guard.as_mut().map(f)
}

/// What comes next. `quiet_ms` is how long nothing happened: the shorter of
/// the keyboard/mouse idle time and the time since the last chat work or Stop.
/// The second value is true when the countdown just ran out.
fn next_phase(
    settings: &Settings,
    busy: bool,
    quiet_ms: u64,
    current: Phase,
    now: u64,
) -> (Phase, bool) {
    if !settings.on {
        return (Phase::Off, false);
    }
    let idle_ms = u64::from(settings.idle_minutes) * 60_000;
    if busy || quiet_ms < idle_ms {
        return (Phase::Waiting, false);
    }
    match current {
        Phase::Countdown { ends_at } if now >= ends_at => (Phase::Waiting, true),
        Phase::Countdown { .. } => (current, false),
        _ => (
            Phase::Countdown {
                ends_at: now + u64::from(settings.countdown_seconds) * 1000,
            },
            false,
        ),
    }
}

fn snapshot(state: &State) -> Value {
    let (phase, ends_at) = match state.phase {
        Phase::Off => ("off", None),
        Phase::Waiting => ("waiting", None),
        Phase::Countdown { ends_at } => ("countdown", Some(ends_at)),
    };
    json!({
        "on": state.settings.on,
        // Hari before L-468 reads `armed`.
        "armed": state.settings.on,
        "idleMinutes": state.settings.idle_minutes,
        "countdownSeconds": state.settings.countdown_seconds,
        "phase": phase,
        "endsAt": ends_at,
    })
}

fn path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|dir| dir.join(FILE))
}

fn load(app: &AppHandle) -> Settings {
    path(app)
        .and_then(|path| std::fs::read(path).ok())
        .and_then(|bytes| serde_json::from_slice::<Settings>(&bytes).ok())
        .unwrap_or_default()
        .clamped()
}

fn save(app: &AppHandle, settings: &Settings) {
    let Some(path) = path(app) else { return };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    match serde_json::to_vec_pretty(settings) {
        Ok(bytes) => {
            if let Err(error) = std::fs::write(&path, bytes) {
                eprintln!("monocode: auto-hibernate settings: {error}");
            }
        }
        Err(error) => eprintln!("monocode: auto-hibernate settings: {error}"),
    }
}

/// Sends a snapshot to every window and the phone, and shows or hides the
/// countdown window. Called without the state lock held.
fn publish(app: &AppHandle, value: Value) {
    let counting = value["phase"] == "countdown";
    let _ = app.emit(EVENT, value.clone());
    crate::mobile_events::signal(SIGNAL, value);
    show_countdown(app, counting);
}

pub fn init(app: &AppHandle) {
    let settings = load(app);
    let now = now_ms();
    if let Ok(mut guard) = STATE.lock() {
        *guard = Some(State {
            settings,
            busy: HashSet::new(),
            quiet_since: now,
            phase: if settings.on {
                Phase::Waiting
            } else {
                Phase::Off
            },
            last_tick: now,
        });
    }
    let handle = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(TICK);
        tick(&handle);
    });
}

fn tick(app: &AppHandle) {
    let now = now_ms();
    let input_idle = native::input_idle_ms();
    // Windows closed while a chat worked would keep it busy forever.
    let open: Vec<String> = with(|state| state.busy.iter().cloned().collect()).unwrap_or_default();
    let gone: Vec<String> = open
        .into_iter()
        .filter(|label| app.get_window(label).is_none())
        .collect();
    let mut hibernate = false;
    let changed = with(|state| {
        for label in &gone {
            state.busy.remove(label);
        }
        if now.saturating_sub(state.last_tick) > SLEPT_GAP_MS {
            state.quiet_since = now;
        }
        state.last_tick = now;
        let busy = !state.busy.is_empty();
        if busy {
            state.quiet_since = now;
        }
        let since = now.saturating_sub(state.quiet_since);
        let quiet = input_idle.map_or(since, |input| input.min(since));
        let (phase, ends) = next_phase(&state.settings, busy, quiet, state.phase, now);
        if ends {
            // Counts from scratch after waking.
            state.quiet_since = now;
            hibernate = true;
        }
        let changed = phase != state.phase;
        state.phase = phase;
        changed.then(|| snapshot(state))
    })
    .flatten();
    if let Some(value) = changed {
        publish(app, value);
    }
    if hibernate {
        if let Err(error) = crate::mobile_pc_extra::hibernate() {
            eprintln!("monocode: auto-hibernate: {error}");
        }
    }
}

fn update(app: &AppHandle, change: impl FnOnce(&mut State)) -> Value {
    let now = now_ms();
    let saved = with(|state| {
        let before = state.settings;
        let snoozed_at = state.quiet_since;
        change(state);
        state.settings = state.settings.clamped();
        if state.settings != before || state.quiet_since != snoozed_at {
            // A new switch or time, or Stop, starts the wait over; the same
            // values sent again leave a running countdown alone.
            state.quiet_since = now;
            state.phase = if state.settings.on {
                Phase::Waiting
            } else {
                Phase::Off
            };
        }
        (before != state.settings).then_some(state.settings)
    })
    .flatten();
    if let Some(settings) = saved {
        save(app, &settings);
    }
    let value = with(|state| snapshot(state)).unwrap_or(Value::Null);
    publish(app, value.clone());
    value
}

/// Changes from the desktop or the phone. Missing fields stay as they are.
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Patch {
    pub on: Option<bool>,
    pub idle_minutes: Option<u32>,
    pub countdown_seconds: Option<u32>,
}

fn apply(app: &AppHandle, patch: Patch) -> Value {
    update(app, |state| {
        if let Some(on) = patch.on {
            state.settings.on = on;
        }
        if let Some(minutes) = patch.idle_minutes {
            state.settings.idle_minutes = minutes;
        }
        if let Some(seconds) = patch.countdown_seconds {
            state.settings.countdown_seconds = seconds;
        }
    })
}

/// Stop: the countdown ends and the wait starts over; it stays on.
fn snooze(app: &AppHandle) -> Value {
    let now = now_ms();
    update(app, |state| state.quiet_since = now)
}

#[tauri::command]
pub fn idle_hibernate_get() -> Value {
    with(|state| snapshot(state)).unwrap_or(Value::Null)
}

#[tauri::command]
pub fn idle_hibernate_set(app: AppHandle, patch: Patch) -> Value {
    apply(&app, patch)
}

#[tauri::command]
pub fn idle_hibernate_snooze(app: AppHandle) -> Value {
    snooze(&app)
}

/// A workspace window says whether one of its chats is working.
#[tauri::command]
pub fn idle_hibernate_busy(window: Window, busy: bool) {
    if !crate::window::is_workspace_window(window.label()) {
        return;
    }
    let label = window.label().to_string();
    with(|state| {
        if busy {
            state.busy.insert(label);
        } else {
            state.busy.remove(&label);
        }
    });
}

/// The phone's `pc.idleHibernate`: `on` (or `armed`, before L-468),
/// `idleMinutes`, `countdownSeconds`, `snooze`. Answers the state.
pub(crate) fn phone(app: &AppHandle, params: &Value) -> Result<Value, String> {
    if params["snooze"].as_bool() == Some(true) {
        return Ok(snooze(app));
    }
    let number = |key: &str| {
        params[key]
            .as_u64()
            .map(|n| n.min(u64::from(u32::MAX)) as u32)
    };
    let patch = Patch {
        on: params["on"].as_bool().or_else(|| params["armed"].as_bool()),
        idle_minutes: number("idleMinutes"),
        countdown_seconds: number("countdownSeconds"),
    };
    if patch.on.is_none() && patch.idle_minutes.is_none() && patch.countdown_seconds.is_none() {
        return Ok(idle_hibernate_get());
    }
    Ok(apply(app, patch))
}

/// The keys of `pc.idleHibernate` that change something.
pub(crate) const PHONE_CHANGES: &[&str] =
    &["on", "armed", "idleMinutes", "countdownSeconds", "snooze"];

// ── The countdown window ─────────────────────────────────────────────────

fn show_countdown(app: &AppHandle, visible: bool) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        // `get_window`, as for workspace windows (L-218), though this one
        // never holds a Browser page.
        let window = match handle.get_window(COUNTDOWN_LABEL) {
            Some(window) => window,
            None if visible => match build(&handle) {
                Ok(window) => window,
                Err(error) => {
                    eprintln!("monocode: auto-hibernate countdown: {error}");
                    return;
                }
            },
            None => return,
        };
        if visible {
            place(&handle, &window);
            let _ = window.show();
            let _ = window.set_always_on_top(true);
        } else {
            let _ = window.hide();
        }
    });
}

fn build(app: &AppHandle) -> tauri::Result<Window> {
    // The share bar's recipe (transparent, Acrylic, no frame), but it never
    // takes focus and it stays out of screen sharing and recordings.
    let window = WebviewWindowBuilder::new(
        app,
        COUNTDOWN_LABEL,
        WebviewUrl::App("hibernate-countdown.html".into()),
    )
    .title("Auto-hibernate")
    .inner_size(PILL_WIDTH, PILL_HEIGHT)
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .decorations(false)
    .transparent(true)
    .shadow(true)
    .effects(EffectsBuilder::new().effect(Effect::Acrylic).build())
    .always_on_top(true)
    .skip_taskbar(true)
    .content_protected(true)
    .focusable(false)
    .focused(false)
    .visible(false)
    .build()?;
    let _ = window.set_background_color(Some(tauri::window::Color(0, 0, 0, 0)));
    Ok(window.as_ref().window())
}

/// Right edge, vertically centred, of the screen under the pointer (L-553;
/// it was top centre, over app title bars and tabs).
fn place(app: &AppHandle, window: &Window) {
    let monitor = app
        .cursor_position()
        .ok()
        .and_then(|point| app.monitor_from_point(point.x, point.y).ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten());
    let Some(monitor) = monitor else {
        let _ = window.center();
        return;
    };
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let width = (PILL_WIDTH * scale).round() as i32;
    let height = (PILL_HEIGHT * scale).round() as i32;
    let x = area.position.x + area.size.width as i32 - width - (PILL_RIGHT * scale).round() as i32;
    let y = area.position.y + (area.size.height as i32 - height) / 2;
    let _ = window.set_size(tauri::PhysicalSize::new(width as u32, height as u32));
    let _ = window.set_position(PhysicalPosition::new(x, y));
}

#[cfg(windows)]
mod native {
    use windows_sys::Win32::System::SystemInformation::GetTickCount;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};

    /// Milliseconds since the last key press or mouse move, in any app.
    pub fn input_idle_ms() -> Option<u64> {
        let mut info = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        // SAFETY: `info` is a valid, sized LASTINPUTINFO that lives for the call.
        if unsafe { GetLastInputInfo(&mut info) } == 0 {
            return None;
        }
        // SAFETY: no arguments; reads the system tick count.
        let now = unsafe { GetTickCount() };
        Some(u64::from(now.wrapping_sub(info.dwTime)))
    }
}

#[cfg(not(windows))]
mod native {
    pub fn input_idle_ms() -> Option<u64> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ON: Settings = Settings {
        on: true,
        idle_minutes: 10,
        countdown_seconds: 60,
    };

    #[test]
    fn off_stays_off() {
        let off = Settings { on: false, ..ON };
        assert_eq!(
            next_phase(&off, false, u64::MAX, Phase::Waiting, 0),
            (Phase::Off, false)
        );
    }

    #[test]
    fn counts_down_only_after_the_idle_time_with_no_chat_working() {
        let idle = 10 * 60_000;
        assert_eq!(
            next_phase(&ON, false, idle - 1, Phase::Waiting, 0).0,
            Phase::Waiting
        );
        assert_eq!(
            next_phase(&ON, true, idle * 2, Phase::Waiting, 0).0,
            Phase::Waiting
        );
        assert_eq!(
            next_phase(&ON, false, idle, Phase::Waiting, 5_000),
            (Phase::Countdown { ends_at: 65_000 }, false),
        );
    }

    #[test]
    fn the_countdown_keeps_its_end_then_hibernates_once() {
        let idle = 10 * 60_000;
        let counting = Phase::Countdown { ends_at: 65_000 };
        assert_eq!(
            next_phase(&ON, false, idle + 30_000, counting, 30_000),
            (counting, false)
        );
        assert_eq!(
            next_phase(&ON, false, idle + 60_000, counting, 65_000),
            (Phase::Waiting, true)
        );
    }

    #[test]
    fn input_or_a_working_chat_cancels_the_countdown() {
        let counting = Phase::Countdown { ends_at: 65_000 };
        assert_eq!(
            next_phase(&ON, false, 200, counting, 30_000),
            (Phase::Waiting, false)
        );
        assert_eq!(
            next_phase(&ON, true, u64::MAX, counting, 30_000),
            (Phase::Waiting, false)
        );
    }

    #[test]
    fn saved_times_are_kept_in_range() {
        let wild = Settings {
            on: true,
            idle_minutes: 0,
            countdown_seconds: 100_000,
        };
        assert_eq!(
            wild.clamped(),
            Settings {
                on: true,
                idle_minutes: IDLE_MINUTES_MIN,
                countdown_seconds: COUNTDOWN_SECONDS_MAX,
            },
        );
        let partial: Settings = serde_json::from_str(r#"{"on":true}"#).unwrap();
        assert_eq!(partial.idle_minutes, IDLE_MINUTES_DEFAULT);
        assert_eq!(partial.countdown_seconds, COUNTDOWN_SECONDS_DEFAULT);
    }
}
