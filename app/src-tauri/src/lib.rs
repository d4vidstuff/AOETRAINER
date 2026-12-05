//! App de escritorio de AOETRAINER.
//!
//! Al iniciar, elige un puerto local libre y lanza el núcleo de análisis (sidecar
//! empaquetado con PyInstaller). La interfaz pide la URL del núcleo con `core_url`.
//! Al salir, la app termina el núcleo; además, el núcleo se cierra solo si este
//! proceso desaparece (recibe `--parent-pid`).

use std::net::TcpListener;
use std::sync::Mutex;

use tauri::{Manager, RunEvent};
use tauri_plugin_shell::ShellExt;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};

const SIDECAR: &str = "aoetrainer-core";

struct Core {
    url: String,
    child: Mutex<Option<CommandChild>>,
}

#[tauri::command]
fn core_url(core: tauri::State<'_, Core>) -> String {
    core.url.clone()
}

fn free_local_port() -> std::io::Result<u16> {
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    Ok(listener.local_addr()?.port())
}

fn stop_core(app: &tauri::AppHandle) {
    if let Some(core) = app.try_state::<Core>() {
        let child = core.child.lock().ok().and_then(|mut guard| guard.take());
        if let Some(child) = child {
            let _ = child.kill();
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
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
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![core_url])
        .build(tauri::generate_context!())
        .expect("no se pudo iniciar AOETRAINER");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            stop_core(handle);
        }
    });
}
