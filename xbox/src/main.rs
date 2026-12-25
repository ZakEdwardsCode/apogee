//! A small Xbox app that opens the game full screen. The game itself lives on the website, so it updates without a new app.
#![windows_subsystem = "windows"]
#![allow(non_snake_case)]
#[allow(warnings)]
mod wv2;

use std::{cell::RefCell, time::{Duration, Instant}};
use windows::{
    core::{implement, Interface, Ref, Result, HSTRING},
    ApplicationModel::{Activation::IActivatedEventArgs, Core::{CoreApplication, CoreApplicationView, IFrameworkView, IFrameworkViewSource, IFrameworkViewSource_Impl, IFrameworkView_Impl}},
    Foundation::{Rect, TypedEventHandler},
    UI::{Color, Core::{BackRequestedEventArgs, CoreProcessEventsOption, CoreWindow, SystemNavigationManager, WindowSizeChangedEventArgs}, Popups::MessageDialog, ViewManagement::{ApplicationView, ApplicationViewBoundsMode, ApplicationViewScaling}},
};
use windows_future::{AsyncStatus, IAsyncOperation};
use wv2::Microsoft::Web::WebView2::Core::*;

const HOME: &str = "https://apogee-rocket.vercel.app/?app=xbox";
/// The chip here is ours alone, so let the picture use it and do not take a long load for a hang.
const FLAGS: &str = "--disable-gpu-watchdog --disable-gpu-process-crash-limit --ignore-gpu-blocklist --force-gpu-mem-available-mb=3072 --force_high_performance_gpu --autoplay-policy=no-user-gesture-required";
const OFFLINE: &str = "<body style='margin:0;height:100vh;display:grid;place-content:center;text-align:center;font:32px Segoe UI,sans-serif;background:#8ec5ff;color:#14213d'><h1>APOGEE could not reach the internet</h1><p>Check the Xbox is online. Trying again in ten seconds.</p><script>setTimeout(()=>location.href='https://apogee-rocket.vercel.app/?app=xbox',10000)</script>";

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

fn open(w: &CoreWindow) -> std::result::Result<CoreWebView2Controller, String> {
    let s = |what: &'static str| move |e: windows::core::Error| format!("{what}: {e}");
    let o = CoreWebView2EnvironmentOptions::new().map_err(s("options"))?;
    o.SetAdditionalBrowserArguments(&HSTRING::from(FLAGS)).map_err(s("flags"))?;
    let env = wait(w, &CoreWebView2Environment::CreateWithOptionsAsync(&HSTRING::new(), &HSTRING::new(), &o).map_err(s("start"))?, "start")?;
    let parent = CoreWebView2ControllerWindowReference::CreateFromCoreWindow(w).map_err(s("window"))?;
    let c = wait(w, &env.CreateCoreWebView2ControllerAsync(&parent).map_err(s("view"))?, "view")?;
    let _ = c.SetDefaultBackgroundColor(Color { A: 255, R: 142, G: 197, B: 255 });
    c.SetBounds(bounds(w)).map_err(s("size"))?; c.SetIsVisible(true).map_err(s("show"))?;
    let v = c.CoreWebView2().map_err(s("page"))?;
    if let Ok(q) = v.Settings() {
        let _ = q.SetAreDefaultContextMenusEnabled(false); let _ = q.SetIsStatusBarEnabled(false); let _ = q.SetIsZoomControlEnabled(false); let _ = q.SetAreBrowserAcceleratorKeysEnabled(false);
        if let Ok(ua) = q.UserAgent() { let _ = q.SetUserAgent(&HSTRING::from(format!("{ua} ApogeeXbox/1"))); }
    }
    let _ = v.NavigationCompleted(&TypedEventHandler::new(|v: Ref<CoreWebView2>, e: Ref<CoreWebView2NavigationCompletedEventArgs>| -> Result<()> {
        if let (Some(v), Some(e)) = (v.as_ref(), e.as_ref()) { if !e.IsSuccess()? && e.WebErrorStatus()? != CoreWebView2WebErrorStatus::OperationCanceled { v.NavigateToString(&HSTRING::from(OFFLINE))?; } }
        Ok(())
    }));
    let _ = v.ProcessFailed(&TypedEventHandler::new(|v: Ref<CoreWebView2>, e: Ref<CoreWebView2ProcessFailedEventArgs>| -> Result<()> {
        if let (Some(v), Some(e)) = (v.as_ref(), e.as_ref()) { let k = e.ProcessFailedKind()?; if k == CoreWebView2ProcessFailedKind::RenderProcessExited { v.Navigate(&HSTRING::from(format!("{HOME}&failed={}", k.0)))?; } }
        Ok(())
    }));
    v.Navigate(&HSTRING::from(HOME)).map_err(s("open"))?;
    let _ = c.MoveFocus(CoreWebView2MoveFocusReason::Programmatic);
    Ok(c)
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
        let _ = ApplicationViewScaling::TrySetDisableLayoutScaling(true);
        Ok(())
    }
    fn SetWindow(&self, w: Ref<CoreWindow>) -> Result<()> { *self.window.borrow_mut() = Some(w.ok()?.clone()); Ok(()) }
    fn Load(&self, _: &HSTRING) -> Result<()> { Ok(()) }
    fn Run(&self) -> Result<()> {
        let w = self.window.borrow().clone().expect("the window comes first"); w.Activate()?;
        if let Ok(v) = ApplicationView::GetForCurrentView() { let _ = v.SetDesiredBoundsMode(ApplicationViewBoundsMode::UseCoreWindow); }
        // the B button is the game's, not a way out
        if let Ok(n) = SystemNavigationManager::GetForCurrentView() { let _ = n.BackRequested(&windows::Foundation::EventHandler::new(|_: Ref<windows::core::IInspectable>, e: Ref<BackRequestedEventArgs>| -> Result<()> { e.ok()?.SetHandled(true) })); }
        let _keep = loop {
            match open(&w) {
                Ok(c) => { let k = c.clone(); let _ = w.SizeChanged(&TypedEventHandler::new(move |_: Ref<CoreWindow>, _: Ref<WindowSizeChangedEventArgs>| -> Result<()> { k.SetBounds(bounds(&CoreWindow::GetForCurrentThread()?)) })); break c; }
                Err(e) => { let m = MessageDialog::CreateWithTitle(&HSTRING::from(format!("Send a photo of this. {e}")), &HSTRING::from("APOGEE did not open"))?; let _ = wait(&w, &m.ShowAsync()?, "message"); }
            }
        };
        w.Dispatcher()?.ProcessEvents(CoreProcessEventsOption::ProcessUntilQuit)
    }
    fn Uninitialize(&self) -> Result<()> { Ok(()) }
}

fn main() -> Result<()> { let s: IFrameworkViewSource = Source.into(); let _ = s.cast::<windows::core::IInspectable>()?; CoreApplication::Run(&s) }
