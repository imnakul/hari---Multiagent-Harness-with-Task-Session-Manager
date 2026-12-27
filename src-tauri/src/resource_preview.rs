//! Small copies of an item's picture (fork, L-579), so the phone's list shows
//! it without downloading the whole file.
use std::io::Cursor;
use std::path::Path;

use image::{codecs::jpeg::JpegEncoder, ImageDecoder, ImageReader, Limits};

/// Sharp in a list row and good enough while the whole picture loads.
const SIDE: u32 = 480;
const QUALITY: u8 = 76;
/// A picture that needs more than this to open has no small copy.
const MEMORY: u64 = 256 * 1024 * 1024;

pub(crate) fn can_draw(file: &str) -> bool {
    file.rsplit_once('.').is_some_and(|(_, end)| {
        ["png", "jpg", "jpeg", "gif", "webp"]
            .iter()
            .any(|known| end.eq_ignore_ascii_case(known))
    })
}

/// The picture as a small JPEG, turned the way it was taken. None when it can't be read.
pub(crate) fn draw(path: &Path) -> Option<Vec<u8>> {
    let mut reader = ImageReader::open(path).ok()?.with_guessed_format().ok()?;
    let mut limits = Limits::default();
    limits.max_alloc = Some(MEMORY);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().ok()?;
    let turn = decoder.orientation().ok()?;
    let mut picture = image::DynamicImage::from_decoder(decoder).ok()?;
    if picture.width().max(picture.height()) > SIDE {
        picture = picture.thumbnail(SIDE, SIDE);
    }
    picture.apply_orientation(turn);
    // JPEG has no transparency; without this a clear background turns black.
    let mut flat = picture.to_rgba8();
    for pixel in flat.pixels_mut() {
        let [r, g, b, a] = pixel.0;
        let over = |c: u8| ((u32::from(c) * u32::from(a) + 255 * (255 - u32::from(a))) / 255) as u8;
        pixel.0 = [over(r), over(g), over(b), 255];
    }
    let mut out = Cursor::new(Vec::new());
    image::DynamicImage::ImageRgba8(flat)
        .to_rgb8()
        .write_with_encoder(JpegEncoder::new_with_quality(&mut out, QUALITY))
        .ok()?;
    Some(out.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};

    #[test]
    fn draws_a_small_copy_on_white() {
        let path = std::env::temp_dir().join(format!("hari-{}.png", uuid::Uuid::new_v4()));
        RgbaImage::from_pixel(1200, 600, Rgba([10, 20, 30, 0]))
            .save(&path)
            .unwrap();
        let small = image::load_from_memory(&draw(&path).unwrap())
            .unwrap()
            .to_rgb8();
        assert_eq!(small.dimensions(), (480, 240));
        assert!(small.get_pixel(5, 5).0.iter().all(|c| *c > 250));
        std::fs::write(&path, b"not a picture").unwrap();
        assert_eq!(draw(&path), None);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn knows_which_files_it_can_draw() {
        assert!(can_draw("local/Shot.PNG") && can_draw("a.webp"));
        assert!(!can_draw("clip.mp4") && !can_draw("icon.svg") && !can_draw("png"));
    }
}
