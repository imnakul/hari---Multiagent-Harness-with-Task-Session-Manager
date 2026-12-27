//! Resources on a paired phone over the phone link (fork, L-579), for a phone
//! without the online copy, or while it is away from the internet.
//!
//! `resources.sync` trades records as Learn does. `resources.file` gives one
//! piece of a file, or the small copy of a picture that lists show.
use std::path::PathBuf;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde_json::{json, Value};
use tauri::AppHandle;

use crate::cloud_sync::records::from_phone;
use crate::resource_cloud::{
    changed, collect, media_of, read_part, root_of, stored, Media, KIND, TABLE,
};
use crate::session_store::validate_id;

/// As one piece of a shared file.
const PIECE_BYTES: u64 = 1024 * 1024;

pub(crate) fn handles(method: &str) -> bool {
    ["resources.sync", "resources.file"].contains(&method)
}

pub(crate) async fn handle(app: &AppHandle, method: &str, params: Value) -> Result<Value, String> {
    let sync = method == "resources.sync";
    crate::background_work::store(app.clone(), move |app| {
        if sync {
            trade(app, &params)
        } else {
            send_piece(app, &params)
        }
    })
    .await
}

/// `{ since, records }` in; the changes the phone lacks and how far it has read
/// out. The folder is read first and written last, as it is the main copy.
fn trade(app: &AppHandle, params: &Value) -> Result<Value, String> {
    let (since, incoming) = from_phone(params)?;
    collect(app)?;
    let merged = stored(app, |conn| Ok(TABLE.merge(conn, &incoming)))??;
    if !merged.taken.is_empty() {
        collect(app)?;
        changed(app);
    }
    stored(app, |conn| Ok(TABLE.reply(conn, since, merged)))?
}

/// `{ id, file, offset }` in, one piece and the file's size out. With
/// `preview`, the small copy, whole; an empty one means it has none.
fn send_piece(app: &AppHandle, params: &Value) -> Result<Value, String> {
    let (media, path) = find(app, params)?;
    if params["preview"].as_bool() == Some(true) {
        let small = crate::resource_preview::draw(&path).unwrap_or_default();
        return Ok(json!({ "data": STANDARD.encode(&small), "size": small.len() }));
    }
    let size = std::fs::metadata(&path)
        .map_err(|_| "This file isn’t on the computer yet".to_string())?
        .len();
    if size != media.bytes {
        return Err("This file changed on the computer".into());
    }
    let offset = params["offset"].as_u64().ok_or("Missing offset")?;
    if offset > size {
        return Err("Past the end of the file".into());
    }
    let piece = read_part(&path, offset, PIECE_BYTES).map_err(|e| e.to_string())?;
    Ok(json!({ "data": STANDARD.encode(&piece), "size": size }))
}

/// Only a file its item names, so a phone can't ask for anything else.
fn find(app: &AppHandle, params: &Value) -> Result<(Media, PathBuf), String> {
    let id = params["id"].as_str().ok_or("Missing resource")?.to_owned();
    let file = params["file"].as_str().ok_or("Missing file")?;
    validate_id(&id, "Resource")?;
    let row = stored(app, |conn| TABLE.held(conn, KIND, &id))?
        .map(|(row, _)| row)
        .filter(|row| !row.deleted)
        .ok_or("This item is no longer on the computer")?;
    let media = media_of(&row)
        .into_iter()
        .find(|media| media.file == file)
        .ok_or("This file is no longer on the computer")?;
    let path = media.path(&root_of(app)?);
    Ok((media, path))
}
