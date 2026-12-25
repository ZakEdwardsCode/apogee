//! A small Xbox app that opens the game full screen. The game itself lives on the website, so it updates without a new app.
#![windows_subsystem = "windows"]
#![allow(non_snake_case)]
#[allow(warnings)]
mod wv2;
mod log;

use std::{cell::RefCell, time::{Duration, Instant}};
use windows::{
    core::{implement, Interface, Ref, Result, HSTRING},
    ApplicationModel::{Package, Activation::IActivatedEventArgs, Core::{CoreApplication, CoreApplicationView, IFrameworkView, IFrameworkViewSource, IFrameworkViewSource_Impl, IFrameworkView_Impl}},
    Foundation::{Rect, TypedEventHandler},
    System::MemoryManager,
    UI::{Color, Composition::{CompositionTarget, Compositor, ContainerVisual}, Core::{BackRequestedEventArgs, CoreProcessEventsOption, CoreWindow, SystemNavigationManager, WindowSizeChangedEventArgs}, Popups::MessageDialog, ViewManagement::{ApplicationView, ApplicationViewBoundsMode, ApplicationViewScaling}},
};
use windows_future::{AsyncStatus, IAsyncOperation};
use wv2::Microsoft::Web::WebView2::Core::*;

const HOME: &str = "https://apogee-rocket.vercel.app/?app=xbox";
/// The chip here is ours alone, so let the picture use it and do not take a long load for a hang.
const FLAGS: &str = "--disable-domain-blocking-for-3d-apis --disable-gpu-watchdog --disable-gpu-process-crash-limit --ignore-gpu-blocklist --force-gpu-mem-available-mb=3072 --force_high_performance_gpu --autoplay-policy=no-user-gesture-required";
const OFFLINE: &str = "<body style='margin:0;height:100vh;display:grid;place-content:center;text-align:center;font:32px Segoe UI,sans-serif;background:#8ec5ff;color:#14213d'><h1>APOGEE could not reach the internet</h1><p>Check the Xbox is online. Trying again in ten seconds.</p><script>setTimeout(()=>location.href='https://apogee-rocket.vercel.app/?app=xbox',10000)</script>";

/// How much memory the console gives us, and how much is used, in MB. An App gets 1000 and a Game 5000.
fn memory() -> (u64, u64) { (MemoryManager::AppMemoryUsageLimit().unwrap_or(0) >> 20, MemoryManager::AppMemoryUsage().unwrap_or(0) >> 20) }
/// Tells the page how much room there is, so it can choose its picture.
fn home() -> String { format!("{HOME}&room={}", memory().0) }
/// Waits on this thread while still answering the window.
fn wait<T: windows::core::RuntimeType + 'static>(w: &CoreWindow, op: &IAsyncOperation<T>, what: &str) -> std::result::Result<T, String> {
    let (d, t) = (w.Dispatcher().map_err(|e| e.to_string())?, Instant::now());
    loop {
        let _ = d.ProcessEvents(CoreProcessEventsOption::ProcessAllIfPresent);
        match op.Status() { Ok(AsyncStatus::Started) => {} Ok(_) => return op.GetResults().map_err(|e| format!("{what}: {e}")), Err(e) => return Err(format!("{what}: {e}")) }
        if t.elapsed() > Duration::from_secs(60) { return Err(format!("{what}: no answer after a minute")); }
        std::thread::sleep(Duration::from_millis(4));
    }
}
fn bounds(w: &CoreWindow) -> Rect { let b = w.Bounds().unwrap_or(Rect { X: 0., Y: 0., Width: 1920., Height: 1080. }); Rect { X: 0., Y: 0., ..b } }

/// Everything on screen. An Xbox has no desktop windows, so the page is drawn into a layer of our own.
struct Screen { page: CoreWebView2Controller, layer: ContainerVisual, _root: ContainerVisual, _target: CompositionTarget, _host: CoreWebView2CompositionController }
fn fit(w: &CoreWindow, page: &CoreWebView2Controller, layer: &ContainerVisual) -> Result<()> { let b = bounds(w); layer.SetSize(windows_numerics::Vector2 { X: b.Width, Y: b.Height })?; page.SetBounds(b) }

fn open(w: &CoreWindow) -> std::result::Result<Screen, String> {
    let s = |what: &'static str| move |e: windows::core::Error| format!("{what}: {e}");
    let art = Compositor::new().map_err(s("compositor"))?; let target = art.CreateTargetForCurrentView().map_err(s("target"))?;
    let (root, layer) = (art.CreateContainerVisual().map_err(s("root"))?, art.CreateContainerVisual().map_err(s("layer"))?);
    root.Children().and_then(|k| k.InsertAtTop(&layer)).map_err(s("layers"))?; target.SetRoot(&root).map_err(s("set root"))?;
    log::note("layers ready"); log::flush(Duration::from_secs(2));
    match CoreWebView2Environment::GetAvailableBrowserVersionString() { Ok(v) => log::note(format!("web view {v}")), Err(e) => log::note(format!("web view missing: {e}")) }
    let o = CoreWebView2EnvironmentOptions::new().map_err(s("options"))?;
    o.SetAdditionalBrowserArguments(&HSTRING::from(FLAGS)).map_err(s("flags"))?;
    let env = wait(w, &CoreWebView2Environment::CreateWithOptionsAsync(&HSTRING::new(), &HSTRING::new(), &o).map_err(s("start"))?, "start")?;
    log::note("web view started");
    let parent = CoreWebView2ControllerWindowReference::CreateFromCoreWindow(w).map_err(s("window"))?;
    let host = wait(w, &env.CreateCoreWebView2CompositionControllerAsync(&parent).map_err(s("view"))?, "view")?;
    log::note("view made"); host.SetRootVisualTarget(&layer).map_err(s("join"))?;
    let c: CoreWebView2Controller = host.cast().map_err(s("controller"))?;
    let _ = c.SetDefaultBackgroundColor(Color { A: 255, R: 142, G: 197, B: 255 });
    fit(w, &c, &layer).map_err(s("size"))?; c.SetIsVisible(true).map_err(s("show"))?;
    let v = c.CoreWebView2().map_err(s("page"))?;
    if let Ok(q) = v.Settings() {
        let _ = q.SetAreDefaultContextMenusEnabled(false); let _ = q.SetIsStatusBarEnabled(false); let _ = q.SetIsZoomControlEnabled(false); let _ = q.SetAreBrowserAcceleratorKeysEnabled(false);
        if let Ok(ua) = q.UserAgent() { let _ = q.SetUserAgent(&HSTRING::from(format!("{ua} ApogeeXbox/2"))); }
    }
    let _ = v.NavigationCompleted(&TypedEventHandler::new(|v: Ref<CoreWebView2>, e: Ref<CoreWebView2NavigationCompletedEventArgs>| -> Result<()> {
        if let Some(e) = e.as_ref() { log::note(format!("page loaded {:?} {:?}", e.IsSuccess(), e.WebErrorStatus().map(|x| x.0))); }
        if let (Some(v), Some(e)) = (v.as_ref(), e.as_ref()) { if !e.IsSuccess()? && e.WebErrorStatus()? != CoreWebView2WebErrorStatus::OperationCanceled { v.NavigateToString(&HSTRING::from(OFFLINE))?; } }
        Ok(())
    }));
    let _ = v.ProcessFailed(&TypedEventHandler::new(|v: Ref<CoreWebView2>, e: Ref<CoreWebView2ProcessFailedEventArgs>| -> Result<()> {
        if let (Some(v), Some(e)) = (v.as_ref(), e.as_ref()) { let k = e.ProcessFailedKind()?; log::note(format!("memory {:?}, process failed {} {:?} {:?}", memory(), k.0, e.Reason().map(|x| x.0), e.ExitCode())); if k == CoreWebView2ProcessFailedKind::RenderProcessExited { v.Navigate(&HSTRING::from(format!("{}&failed={}", home(), k.0)))?; } }
        Ok(())
    }));
    // the pictures, models and land are in the app; the page asks for them under this name
    let files = Package::Current().and_then(|p| p.InstalledLocation()).and_then(|f| f.Path()).and_then(|p| v.SetVirtualHostNameToFolderMapping(&HSTRING::from("apogee.example"), &HSTRING::from(format!("{p}\\game")), CoreWebView2HostResourceAccessKind::Allow));
    log::note(format!("files {files:?}, memory {:?}", memory()));
    std::thread::spawn(|| for s in [10, 10, 20, 40, 120] { std::thread::sleep(Duration::from_secs(s)); log::note(format!("memory {:?}", memory())); });
    v.Navigate(&HSTRING::from(home())).map_err(s("open"))?;
    let _ = c.MoveFocus(CoreWebView2MoveFocusReason::Programmatic);
    log::note("page asked for");
    Ok(Screen { page: c, layer, _root: root, _target: target, _host: host })
}

#[implement(IFrameworkViewSource)]
struct Source;
impl IFrameworkViewSource_Impl for Source_Impl { fn CreateView(&self) -> Result<IFrameworkView> { Ok(App::default().into()) } }

#[implement(IFrameworkView)]
#[derive(Default)]
struct App { window: RefCell<Option<CoreWindow>> }
impl IFrameworkView_Impl for App_Impl {
    fn Initialize(&self, view: Ref<CoreApplicationView>) -> Result<()> {
        view.ok()?.Activated(&TypedEventHandler::new(|_: Ref<CoreApplicationView>, _: Ref<IActivatedEventArgs>| -> Result<()> { CoreWindow::GetForCurrentThread()?.Activate() }))?;
        log::note("initialise"); let _ = ApplicationViewScaling::TrySetDisableLayoutScaling(true);
        Ok(())
    }
    fn SetWindow(&self, w: Ref<CoreWindow>) -> Result<()> { *self.window.borrow_mut() = Some(w.ok()?.clone()); Ok(()) }
    fn Load(&self, _: &HSTRING) -> Result<()> { Ok(()) }
    fn Run(&self) -> Result<()> {
        log::note("run"); let w = CoreWindow::GetForCurrentThread().or_else(|e| self.window.borrow().clone().ok_or(e))?;
        if let Err(e) = w.Activate() { log::note(format!("activate: {e}")); }
        if let Ok(v) = ApplicationView::GetForCurrentView() { let _ = v.SetDesiredBoundsMode(ApplicationViewBoundsMode::UseCoreWindow); }
        // the B button is the game's, not a way out
        if let Ok(n) = SystemNavigationManager::GetForCurrentView() { let _ = n.BackRequested(&windows::Foundation::EventHandler::new(|_: Ref<windows::core::IInspectable>, e: Ref<BackRequestedEventArgs>| -> Result<()> { e.ok()?.SetHandled(true) })); }
        let b = bounds(&w); log::note(format!("window {}x{}", b.Width, b.Height));
        let _keep = loop {
            match open(&w) {
                Ok(c) => { let (k, l) = (c.page.clone(), c.layer.clone()); let _ = w.SizeChanged(&TypedEventHandler::new(move |_: Ref<CoreWindow>, _: Ref<WindowSizeChangedEventArgs>| -> Result<()> { fit(&CoreWindow::GetForCurrentThread()?, &k, &l) })); break c; }
                Err(e) => {
                    log::note(format!("failed {e}")); log::flush(Duration::from_secs(3));
                    // say so on screen, and stay open whatever happens: never drop back to the menu without a word
                    let told = MessageDialog::CreateWithTitle(&HSTRING::from(format!("Send a photo of this. {e}")), &HSTRING::from("APOGEE did not open")).and_then(|m| m.ShowAsync()).map_err(|e| e.to_string()).and_then(|m| wait(&w, &m, "message"));
                    if let Err(e) = told { log::note(format!("message {e}")); let t = Instant::now(); while t.elapsed() < Duration::from_secs(10) { let _ = w.Dispatcher()?.ProcessEvents(CoreProcessEventsOption::ProcessAllIfPresent); std::thread::sleep(Duration::from_millis(16)); } }
                }
            }
        };
        w.Dispatcher()?.ProcessEvents(CoreProcessEventsOption::ProcessUntilQuit)
    }
    fn Uninitialize(&self) -> Result<()> { Ok(()) }
}

extern "system" { fn RoInitialize(kind: i32) -> windows::core::HRESULT; }
/// Hands over to the console. It insists the thread asking is marked multi-threaded first (a console said so: 0x8001010E).
fn run() -> Result<()> { let h = unsafe { RoInitialize(1) }; log::note(format!("threads {:#x}", h.0)); let s: IFrameworkViewSource = Source.into(); CoreApplication::Run(&s) }

fn main() -> Result<()> {
    let h = unsafe { RoInitialize(1) }; // before anything else touches the system
    log::start(); log::note(format!("start {:#x}", h.0)); log::flush(Duration::from_secs(3));
    let mut r = run();
    // if this thread was already marked the other way it cannot be changed, so ask from a fresh one
    if let Err(e) = &r { log::note(format!("first try {e}")); r = std::thread::spawn(run).join().unwrap_or_else(|_| Err(windows::core::Error::from_hresult(windows::core::HRESULT(0x8000FFFFu32 as i32)))); }
    log::note(format!("ended {r:?}")); log::flush(Duration::from_secs(3)); r
}
