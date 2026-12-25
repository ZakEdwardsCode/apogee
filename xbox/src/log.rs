//! Notes how far the app gets, and sends it home. If it dies, the notes are still on the console and go with the next start. Nothing about the player.
use std::{fs, io::Write, path::PathBuf, sync::{mpsc, Mutex, OnceLock}, time::Duration};
use windows::{core::HSTRING, Foundation::Uri, Storage::{ApplicationData, Streams::UnicodeEncoding}, Web::Http::{HttpClient, HttpStringContent}};

static FILE: OnceLock<Option<PathBuf>> = OnceLock::new();
static OUT: OnceLock<Mutex<mpsc::Sender<(String, Option<mpsc::Sender<()>>)>>> = OnceLock::new();
extern "system" {
    fn SetUnhandledExceptionFilter(f: Option<unsafe extern "system" fn(*const *const Fault) -> i32>) -> *const u8;
    fn GetModuleHandleW(name: *const u16) -> usize;
}
#[repr(C)]
struct Fault { code: u32, flags: u32, next: *const Fault, at: usize }

fn file() -> Option<&'static PathBuf> {
    FILE.get_or_init(|| Some(PathBuf::from(ApplicationData::Current().ok()?.LocalFolder().ok()?.Path().ok()?.to_string()).join("steps.txt"))).as_ref()
}
fn keep(s: &str) { if let Some(p) = file() { if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(p) { let _ = writeln!(f, "{s}"); } } }
unsafe extern "system" fn fault(p: *const *const Fault) -> i32 {
    let f = &**p; keep(&format!("fault {:#x} at {:#x}, app at {:#x}", f.code, f.at, GetModuleHandleW(std::ptr::null()))); 0
}
fn post(kind: &str, text: &str) -> windows::core::Result<()> {
    let mut t = String::new();
    for c in text.chars().rev().take(1500).collect::<Vec<_>>().into_iter().rev() { match c { '"' | '\\' => { t.push('\\'); t.push(c) } '\n' => t.push_str("\\n"), c if c < ' ' => {} c => t.push(c) } }
    let body = HSTRING::from(format!("{{\"app\":\"apogee\",\"kind\":\"{kind}\",\"v\":\"{}\",\"text\":\"{t}\"}}", env!("CARGO_PKG_VERSION")));
    let c = HttpStringContent::CreateFromStringWithEncodingAndMediaType(&body, UnicodeEncoding::Utf8, &HSTRING::from("application/json"))?;
    HttpClient::new()?.PostAsync(&Uri::CreateUri(&HSTRING::from("https://apogee-rocket.vercel.app/api/report"))?, &c)?.join().map(|_| ())
}
/// Starts the notes, and sends the ones from last time.
pub fn start() {
    unsafe { SetUnhandledExceptionFilter(Some(fault)); }
    std::panic::set_hook(Box::new(|i| keep(&format!("panic {i}"))));
    let last = file().and_then(|p| { let t = fs::read_to_string(p).ok(); let _ = fs::remove_file(p); t }).unwrap_or_default();
    let (tx, rx) = mpsc::channel::<(String, Option<mpsc::Sender<()>>)>(); let _ = OUT.set(Mutex::new(tx));
    std::thread::spawn(move || {
        let _ = post("last", &last);
        while let Ok((s, done)) = rx.recv() { if !s.is_empty() { let _ = post("step", &s); } if let Some(d) = done { let _ = d.send(()); } }
    });
}
pub fn note(s: impl AsRef<str>) { keep(s.as_ref()); if let Some(o) = OUT.get() { if let Ok(o) = o.lock() { let _ = o.send((s.as_ref().into(), None)); } } }
/// Gives the notes up to this long to get out.
pub fn flush(most: Duration) { let (t, r) = mpsc::channel(); if let Some(o) = OUT.get() { if let Ok(o) = o.lock() { let _ = o.send((String::new(), Some(t))); } } let _ = r.recv_timeout(most); }
