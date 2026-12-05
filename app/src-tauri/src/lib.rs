//! App de escritorio de AOETRAINER.
//!
//! - Al iniciar, elige un puerto local libre y lanza el núcleo de análisis (sidecar
//!   empaquetado con PyInstaller). La interfaz pide la URL del núcleo con `core_url`.
//!   Al salir, la app termina el núcleo; además, el núcleo se cierra solo si este
//!   proceso desaparece (recibe `--parent-pid`).
//! - Al abrir, la interfaz consulta si hay una versión nueva (ver `updater`).
//! - El overlay es una segunda ventana transparente, sin bordes y siempre encima.
//!   Los atajos globales (Ctrl+Alt+...) funcionan con el juego en primer plano.

use std::net::TcpListener;
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, RunEvent, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_shell::ShellExt;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};

mod updater;

const SIDECAR: &str = "aoetrainer-core";
const OVERLAY: &str = "overlay";
const OVERLAY_WIDTH: f64 = 352.0;
// Las dos ventanas comparten el entorno de WebView2, así que tienen que usar los mismos
// argumentos (los de tauri.conf.json). El de autoplay deja sonar los avisos grabados sin
// que haga falta un clic en el overlay.
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required";

struct Core {
    url: String,
    child: Mutex<Option<CommandChild>>,
}

#[derive(Default)]
struct OverlayState {
    click_through: Mutex<bool>,
}

#[tauri::command]
fn core_url(core: tauri::State<'_, Core>) -> String {
    core.url.clone()
}

fn free_local_port() -> std::io::Result<u16> {
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    Ok(listener.local_addr()?.port())
}

/// Cierra el núcleo. En Windows el ejecutable de PyInstaller lanza un proceso hijo, así
/// que se cierra el árbol completo: si no, el hijo seguiría usando el archivo un par de
/// segundos (hasta que su vigilancia note que la app se cerró) y el instalador de una
/// actualización no podría reemplazarlo.
fn stop_core(app: &AppHandle) {
    if let Some(core) = app.try_state::<Core>() {
        let child = core.child.lock().ok().and_then(|mut guard| guard.take());
        if let Some(child) = child {
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                const CREATE_NO_WINDOW: u32 = 0x0800_0000;
                let _ = std::process::Command::new("taskkill")
                    .args(["/PID", &child.pid().to_string(), "/T", "/F"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .status();
            }
            let _ = child.kill();
        }
    }
}

fn ensure_overlay(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    if let Some(window) = app.get_webview_window(OVERLAY) {
        return Ok(window);
    }
    // La interfaz detecta por la etiqueta de la ventana que tiene que mostrar el overlay.
    let mut builder = WebviewWindowBuilder::new(app, OVERLAY, WebviewUrl::App("index.html".into()))
        .title("AoE2 Trainer · Overlay")
        .transparent(true)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .focused(false)
        .inner_size(OVERLAY_WIDTH, 600.0)
        .additional_browser_args(BROWSER_ARGS);
    if let Ok(Some(monitor)) = app.primary_monitor() {
        let size = monitor.size().to_logical::<f64>(monitor.scale_factor());
        builder = builder.position((size.width - OVERLAY_WIDTH - 24.0).max(0.0), 96.0);
    }
    builder.build()
}

// Los comandos que pueden crear la ventana del overlay son async: en Windows, crear una
// ventana desde un comando sincrónico o desde un manejador de eventos la cuelga
// (la ventana queda en blanco y "No responde"). Ver la documentación de WebviewWindowBuilder.
#[tauri::command]
async fn open_overlay(app: AppHandle) -> Result<(), String> {
    let window = ensure_overlay(&app).map_err(|e| e.to_string())?;
    window.show().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn hide_overlay(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(OVERLAY) {
        window.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn apply_click_through(app: &AppHandle, enabled: bool) -> Result<(), String> {
    let window = ensure_overlay(app).map_err(|e| e.to_string())?;
    window.set_ignore_cursor_events(enabled).map_err(|e| e.to_string())?;
    if let Some(state) = app.try_state::<OverlayState>() {
        if let Ok(mut flag) = state.click_through.lock() {
            *flag = enabled;
        }
    }
    let _ = app.emit_to(OVERLAY, "overlay-click-through", enabled);
    Ok(())
}

/// Saca (o vuelve a poner) el overlay de las capturas de pantalla. Si no, cuando el overlay
/// queda arriba de la barra del juego, la lectura captura el overlay en vez de los números.
#[tauri::command]
async fn set_overlay_capture_hidden(app: AppHandle, hidden: bool) -> Result<(), String> {
    let Some(window) = app.get_webview_window(OVERLAY) else {
        return Ok(());
    };
    #[cfg(windows)]
    {
        let (tx, rx) = std::sync::mpsc::channel();
        let target = window.clone();
        window
            .run_on_main_thread(move || {
                use windows_sys::Win32::UI::WindowsAndMessaging::{
                    SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE, WDA_NONE,
                };
                let result = match target.hwnd() {
                    Ok(hwnd) => {
                        let affinity = if hidden { WDA_EXCLUDEFROMCAPTURE } else { WDA_NONE };
                        // Necesita Windows 10 2004 o más nuevo; si falla, el overlay sigue visible en las capturas.
                        if unsafe { SetWindowDisplayAffinity(hwnd.0 as _, affinity) } != 0 {
                            Ok(())
                        } else {
                            Err("Windows no permitió sacar el overlay de las capturas (hace falta Windows 10 2004 o más nuevo).".to_string())
                        }
                    }
                    Err(e) => Err(e.to_string()),
                };
                let _ = tx.send(result);
            })
            .map_err(|e| e.to_string())?;
        return rx.recv().map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    {
        let _ = (window, hidden);
        Ok(())
    }
}

#[tauri::command]
async fn set_overlay_click_through(app: AppHandle, enabled: bool) -> Result<(), String> {
    apply_click_through(&app, enabled)
}

fn toggle_overlay_visibility(app: &AppHandle) {
    match app.get_webview_window(OVERLAY) {
        Some(window) if window.is_visible().unwrap_or(false) => {
            let _ = window.hide();
        }
        _ => {
            if let Ok(window) = ensure_overlay(app) {
                let _ = window.show();
            }
        }
    }
}

#[cfg(desktop)]
fn setup_hotkeys(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

    let modifiers = Some(Modifiers::CONTROL | Modifiers::ALT);
    let bindings: Vec<(Shortcut, &'static str)> = vec![
        (Shortcut::new(modifiers, Code::Space), "toggle-clock"),
        (Shortcut::new(modifiers, Code::ArrowRight), "next-step"),
        (Shortcut::new(modifiers, Code::ArrowLeft), "prev-step"),
        (Shortcut::new(modifiers, Code::KeyR), "reset"),
        (Shortcut::new(modifiers, Code::ArrowUp), "scale-up"),
        (Shortcut::new(modifiers, Code::ArrowDown), "scale-down"),
        (Shortcut::new(modifiers, Code::KeyO), "toggle-overlay"),
        (Shortcut::new(modifiers, Code::KeyF), "toggle-ghost"),
    ];
    let lookup = bindings.clone();

    app.handle().plugin(
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(move |app, shortcut, event| {
                if event.state() != ShortcutState::Pressed {
                    return;
                }
                let Some((_, action)) = lookup.iter().find(|(s, _)| s == shortcut) else {
                    return;
                };
                match *action {
                    // Pueden crear la ventana: se hace fuera del manejador (ver open_overlay).
                    "toggle-overlay" => {
                        let app = app.clone();
                        tauri::async_runtime::spawn(async move { toggle_overlay_visibility(&app) });
                    }
                    "toggle-ghost" => {
                        let app = app.clone();
                        tauri::async_runtime::spawn(async move {
                            let current = app
                                .try_state::<OverlayState>()
                                .and_then(|state| state.click_through.lock().ok().map(|flag| *flag))
                                .unwrap_or(false);
                            let _ = apply_click_through(&app, !current);
                        });
                    }
                    other => {
                        let _ = app.emit_to(OVERLAY, "overlay-hotkey", other);
                    }
                }
            })
            .build(),
    )?;

    for (shortcut, action) in &bindings {
        // Si otro programa ya usa el atajo, la app sigue funcionando sin ese atajo.
        if let Err(error) = app.global_shortcut().register(*shortcut) {
            eprintln!("No se pudo registrar el atajo {action}: {error}");
        }
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(tauri_plugin_window_state::StateFlags::POSITION | tauri_plugin_window_state::StateFlags::SIZE)
                .build(),
        )
        .manage(OverlayState::default())
        .manage(updater::UpdaterState::default())
        .setup(|app| {
            let port = free_local_port()?;
            let (mut events, child) = app
                .shell()
                .sidecar(SIDECAR)?
                .args([
                    "--port".to_string(),
                    port.to_string(),
                    "--parent-pid".to_string(),
                    std::process::id().to_string(),
                ])
                .spawn()?;

            // Se consumen los eventos para que el canal no se llene.
            tauri::async_runtime::spawn(async move {
                while let Some(event) = events.recv().await {
                    if let CommandEvent::Terminated(payload) = event {
                        eprintln!("El núcleo terminó: {payload:?}");
                    }
                }
            });

            app.manage(Core {
                url: format!("http://127.0.0.1:{port}"),
                child: Mutex::new(Some(child)),
            });

            #[cfg(desktop)]
            setup_hotkeys(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Cerrar la ventana principal cierra también el overlay y la app.
            if window.label() == "main" && matches!(event, WindowEvent::Destroyed) {
                window.app_handle().exit(0);
            }
        })
        .invoke_handler(tauri::generate_handler![
            core_url,
            open_overlay,
            hide_overlay,
            set_overlay_click_through,
            set_overlay_capture_hidden,
            updater::check_update,
            updater::install_update
        ])
        .build(tauri::generate_context!())
        .expect("no se pudo iniciar AOETRAINER");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            stop_core(handle);
        }
    });
}
