//! Actualizaciones de la app.
//!
//! - `check_update` consulta la última release publicada en GitHub y la compara con la
//!   versión instalada.
//! - `install_update` (solo en la versión instalada de Windows) descarga el instalador de
//!   esa release, comprueba su tamaño y su SHA-256 contra los que informa GitHub, cierra el
//!   núcleo y ejecuta el instalador en modo pasivo. El instalador cierra la app, la
//!   actualiza y la vuelve a abrir (`/P /UPDATE /R`, los mismos argumentos que usa el
//!   actualizador oficial de Tauri).
//!
//! La URL de descarga nunca viene de la interfaz: se guarda en el estado al consultar.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use semver::Version;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};

const LATEST_RELEASE_URL: &str = "https://api.github.com/repos/d4vidstuff/AOETRAINER/releases/latest";
const INSTALLER_SUFFIX: &str = "_x64-setup.exe";
/// Archivo que deja el instalador NSIS junto al ejecutable. La versión portable no lo tiene.
const UNINSTALLER: &str = "uninstall.exe";

#[derive(Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    html_url: String,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    assets: Vec<GithubAsset>,
}

#[derive(Debug, Clone, Deserialize)]
struct GithubAsset {
    name: String,
    browser_download_url: String,
    size: u64,
    #[serde(default)]
    digest: Option<String>,
}

/// Lo que se descarga si el usuario acepta la actualización.
#[derive(Debug, Clone)]
struct Installer {
    name: String,
    url: String,
    size: u64,
    sha256: String,
}

#[derive(Default)]
pub struct UpdaterState {
    pending: Mutex<Option<Installer>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    current_version: String,
    latest_version: String,
    available: bool,
    notes: String,
    published_at: Option<String>,
    release_url: String,
    /// La app puede descargar e instalar sola (versión instalada en Windows con un
    /// instalador verificable en la release). Si no, se ofrece abrir la página.
    can_install: bool,
    download_size: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgress {
    downloaded: u64,
    total: u64,
}

fn parse_version(tag: &str) -> Option<Version> {
    let trimmed = tag.trim();
    Version::parse(trimmed.strip_prefix('v').unwrap_or(trimmed)).ok()
}

/// "sha256:abc…" → "abc…" (en minúsculas). Otros algoritmos no se aceptan.
fn sha256_from_digest(digest: &str) -> Option<String> {
    let hex = digest.trim().strip_prefix("sha256:")?;
    if hex.len() == 64 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
        Some(hex.to_ascii_lowercase())
    } else {
        None
    }
}

/// Nombre seguro para guardar en una carpeta temporal: sin rutas ni caracteres raros.
fn safe_file_name(name: &str) -> bool {
    !name.is_empty()
        && name.ends_with(INSTALLER_SUFFIX)
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

fn find_installer(release: &GithubRelease) -> Option<Installer> {
    release
        .assets
        .iter()
        .filter(|asset| safe_file_name(&asset.name))
        .find_map(|asset| {
            let sha256 = sha256_from_digest(asset.digest.as_deref()?)?;
            Some(Installer {
                name: asset.name.clone(),
                url: asset.browser_download_url.clone(),
                size: asset.size,
                sha256,
            })
        })
}

fn evaluate(release: &GithubRelease, current: &Version, installed: bool) -> Result<(UpdateStatus, Option<Installer>), String> {
    if release.draft || release.prerelease {
        return Err("La última release de GitHub no es una versión estable.".into());
    }
    let latest = parse_version(&release.tag_name)
        .ok_or_else(|| format!("La última release tiene una versión que no se entiende: {}", release.tag_name))?;
    let available = latest > *current;
    let installer = if available { find_installer(release) } else { None };
    let can_install = cfg!(windows) && installed && installer.is_some();
    let status = UpdateStatus {
        current_version: current.to_string(),
        latest_version: latest.to_string(),
        available,
        notes: release.body.clone().unwrap_or_default(),
        published_at: release.published_at.clone(),
        release_url: release.html_url.clone(),
        can_install,
        download_size: installer.as_ref().map(|i| i.size),
    };
    Ok((status, if can_install { installer } else { None }))
}

/// La versión instalada tiene el desinstalador junto al ejecutable.
fn is_installed() -> bool {
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|dir| dir.join(UNINSTALLER).is_file()))
        .unwrap_or(false)
}

fn http_client(app_version: &str) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(format!("AOETRAINER/{app_version}"))
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| format!("No se pudo preparar la conexión: {e}"))
}

fn network_error(error: reqwest::Error) -> String {
    if error.is_timeout() {
        "GitHub tardó demasiado en responder. Probá de nuevo en un rato.".into()
    } else {
        "No se pudo conectar con GitHub. Revisá tu conexión a internet.".into()
    }
}

#[tauri::command]
pub async fn check_update(app: AppHandle, state: State<'_, UpdaterState>) -> Result<UpdateStatus, String> {
    let client = http_client(&app.package_info().version.to_string())?;
    let response = client
        .get(LATEST_RELEASE_URL)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(network_error)?;

    let code = response.status();
    if code == reqwest::StatusCode::NOT_FOUND {
        return Err("Todavía no hay versiones publicadas en GitHub.".into());
    }
    if code == reqwest::StatusCode::FORBIDDEN || code == reqwest::StatusCode::TOO_MANY_REQUESTS {
        return Err("GitHub limitó las consultas por un rato. Probá de nuevo más tarde.".into());
    }
    if !code.is_success() {
        return Err(format!("GitHub respondió con un error ({code})."));
    }
    let release: GithubRelease = response
        .json()
        .await
        .map_err(|_| "La respuesta de GitHub no tiene el formato esperado.".to_string())?;

    let current = app.package_info().version.clone();
    let (status, installer) = evaluate(&release, &current, is_installed())?;
    if let Ok(mut pending) = state.pending.lock() {
        *pending = installer;
    }
    Ok(status)
}

fn download_dir() -> PathBuf {
    std::env::temp_dir().join("AOETRAINER-update")
}

async fn download(
    client: &reqwest::Client,
    installer: &Installer,
    directory: &Path,
    mut on_progress: impl FnMut(DownloadProgress),
) -> Result<PathBuf, String> {
    std::fs::create_dir_all(directory).map_err(|e| format!("No se pudo crear la carpeta temporal: {e}"))?;
    let path = directory.join(&installer.name);
    let partial = directory.join(format!("{}.part", installer.name));

    let mut response = client.get(&installer.url).send().await.map_err(network_error)?;
    if !response.status().is_success() {
        return Err(format!("No se pudo descargar el instalador ({}).", response.status()));
    }

    let total = installer.size;
    let mut file = std::fs::File::create(&partial).map_err(|e| format!("No se pudo guardar el instalador: {e}"))?;
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut reported: u64 = 0;
    on_progress(DownloadProgress { downloaded: 0, total });

    let result: Result<(), String> = async {
        while let Some(chunk) = response.chunk().await.map_err(network_error)? {
            downloaded += chunk.len() as u64;
            if downloaded > total {
                return Err("La descarga es más grande de lo esperado.".into());
            }
            hasher.update(&chunk);
            file.write_all(&chunk).map_err(|e| format!("No se pudo guardar el instalador: {e}"))?;
            // Se informa cada ~1 % para no saturar la interfaz.
            if downloaded - reported >= total / 100 || downloaded == total {
                reported = downloaded;
                on_progress(DownloadProgress { downloaded, total });
            }
        }
        file.flush().map_err(|e| format!("No se pudo guardar el instalador: {e}"))?;
        Ok(())
    }
    .await;
    drop(file);

    let verified = result.and_then(|()| {
        if downloaded != total {
            return Err("La descarga quedó incompleta. Probá de nuevo.".into());
        }
        let hash: String = hasher.finalize().iter().map(|byte| format!("{byte:02x}")).collect();
        if hash != installer.sha256 {
            return Err("El instalador descargado no coincide con el publicado en GitHub. No se instaló nada.".into());
        }
        Ok(())
    });
    if let Err(message) = verified {
        let _ = std::fs::remove_file(&partial);
        return Err(message);
    }

    let _ = std::fs::remove_file(&path);
    std::fs::rename(&partial, &path).map_err(|e| format!("No se pudo preparar el instalador: {e}"))?;
    Ok(path)
}

/// Espera a que el núcleo deje de responder, para que el instalador pueda reemplazarlo.
async fn wait_core_stopped(app: &AppHandle) {
    let Some(url) = app.try_state::<crate::Core>().map(|core| format!("{}/health", core.url)) else {
        return;
    };
    let Ok(client) = reqwest::Client::builder().no_proxy().timeout(Duration::from_millis(500)).build() else {
        return;
    };
    for _ in 0..20 {
        if client.get(&url).send().await.is_err() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    // Margen para que Windows libere el ejecutable.
    tokio::time::sleep(Duration::from_millis(500)).await;
}

#[cfg(windows)]
fn launch_installer(path: &Path) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOW;

    fn wide(value: &std::ffi::OsStr) -> Vec<u16> {
        value.encode_wide().chain(std::iter::once(0)).collect()
    }
    let operation = wide(std::ffi::OsStr::new("open"));
    let file = wide(path.as_os_str());
    // /P: pasivo (solo barra de progreso), /UPDATE: conserva la configuración, /R: reabre la app.
    let parameters = wide(std::ffi::OsStr::new("/P /UPDATE /R"));
    let result = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            operation.as_ptr(),
            file.as_ptr(),
            parameters.as_ptr(),
            std::ptr::null(),
            SW_SHOW,
        )
    };
    if result as isize <= 32 {
        return Err(format!(
            "No se pudo abrir el instalador (código {}). Cerrá y volvé a abrir AOETRAINER.",
            result as isize
        ));
    }
    Ok(())
}

#[cfg(not(windows))]
fn launch_installer(_path: &Path) -> Result<(), String> {
    Err("La instalación automática solo funciona en Windows.".into())
}

#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    state: State<'_, UpdaterState>,
    on_progress: Channel<DownloadProgress>,
) -> Result<(), String> {
    let installer = state
        .pending
        .lock()
        .ok()
        .and_then(|pending| pending.clone())
        .ok_or_else(|| "No hay una actualización lista para instalar. Buscá actualizaciones de nuevo.".to_string())?;
    if !cfg!(windows) || !is_installed() {
        return Err("La instalación automática solo funciona en la versión instalada de Windows.".into());
    }

    let client = http_client(&app.package_info().version.to_string())?;
    let path = download(&client, &installer, &download_dir(), |progress| {
        let _ = on_progress.send(progress);
    })
    .await?;

    // El instalador reemplaza también el núcleo: hay que cerrarlo antes.
    crate::stop_core(&app);
    wait_core_stopped(&app).await;
    launch_installer(&path)?;
    app.exit(0);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const HASH: &str = "b6d6706e05300671bf68f91dd9d4ccd071b714f5f34b5eb440d2be4c3002a586";

    fn release(tag: &str, assets: Vec<GithubAsset>) -> GithubRelease {
        GithubRelease {
            tag_name: tag.into(),
            html_url: format!("https://github.com/d4vidstuff/AOETRAINER/releases/tag/{tag}"),
            body: Some("Notas".into()),
            published_at: Some("2026-12-05T04:00:13Z".into()),
            draft: false,
            prerelease: false,
            assets,
        }
    }

    fn asset(name: &str, digest: Option<&str>) -> GithubAsset {
        GithubAsset {
            name: name.into(),
            browser_download_url: format!("https://github.com/d4vidstuff/AOETRAINER/releases/download/v0.1.6/{name}"),
            size: 19_272_351,
            digest: digest.map(Into::into),
        }
    }

    fn setup_assets() -> Vec<GithubAsset> {
        vec![
            asset("AOETRAINER_0.1.6_x64-portable.zip", Some(&format!("sha256:{HASH}"))),
            asset("AOETRAINER_0.1.6_x64-setup.exe", Some(&format!("sha256:{}", HASH.to_uppercase()))),
        ]
    }

    #[test]
    fn versions_with_or_without_v() {
        assert_eq!(parse_version("v0.1.5"), Some(Version::new(0, 1, 5)));
        assert_eq!(parse_version("0.2.10"), Some(Version::new(0, 2, 10)));
        assert_eq!(parse_version("latest"), None);
    }

    #[test]
    fn newer_release_is_available_and_picks_the_installer() {
        let current = Version::new(0, 1, 5);
        let (status, installer) = evaluate(&release("v0.1.6", setup_assets()), &current, true).unwrap();
        assert!(status.available);
        assert_eq!(status.latest_version, "0.1.6");
        assert_eq!(status.current_version, "0.1.5");
        assert_eq!(status.download_size, Some(19_272_351));
        assert_eq!(status.can_install, cfg!(windows));
        if cfg!(windows) {
            let installer = installer.unwrap();
            assert_eq!(installer.name, "AOETRAINER_0.1.6_x64-setup.exe");
            assert_eq!(installer.sha256, HASH);
        } else {
            assert!(installer.is_none());
        }
    }

    #[test]
    fn version_comparison_is_numeric() {
        let current = Version::new(0, 1, 9);
        let (status, _) = evaluate(&release("v0.1.10", setup_assets()), &current, true).unwrap();
        assert!(status.available);
        let (status, installer) = evaluate(&release("v0.1.9", setup_assets()), &Version::new(0, 1, 9), true).unwrap();
        assert!(!status.available);
        assert!(installer.is_none());
        let (status, _) = evaluate(&release("v0.1.8", setup_assets()), &Version::new(0, 1, 9), true).unwrap();
        assert!(!status.available);
    }

    #[test]
    fn portable_version_only_offers_the_page() {
        let (status, installer) = evaluate(&release("v0.1.6", setup_assets()), &Version::new(0, 1, 5), false).unwrap();
        assert!(status.available);
        assert!(!status.can_install);
        assert!(installer.is_none());
    }

    #[test]
    fn installer_without_digest_is_not_installed_automatically() {
        let assets = vec![asset("AOETRAINER_0.1.6_x64-setup.exe", None)];
        let (status, installer) = evaluate(&release("v0.1.6", assets), &Version::new(0, 1, 5), true).unwrap();
        assert!(status.available);
        assert!(!status.can_install);
        assert!(installer.is_none());
        assert_eq!(status.download_size, None);
    }

    #[test]
    fn rejects_unsafe_names_and_other_hashes() {
        assert!(!safe_file_name("..\\AOETRAINER_0.1.6_x64-setup.exe"));
        assert!(!safe_file_name("AOETRAINER 0.1.6_x64-setup.exe"));
        assert!(!safe_file_name("AOETRAINER_0.1.6_x64-portable.zip"));
        assert!(safe_file_name("AOETRAINER_0.1.6_x64-setup.exe"));
        assert_eq!(sha256_from_digest("sha512:abc"), None);
        assert_eq!(sha256_from_digest("sha256:1234"), None);
        assert_eq!(sha256_from_digest(&format!("sha256:{HASH}")).as_deref(), Some(HASH));
    }

    #[test]
    fn drafts_and_prereleases_are_ignored() {
        let mut draft = release("v0.1.6", setup_assets());
        draft.prerelease = true;
        assert!(evaluate(&draft, &Version::new(0, 1, 5), true).is_err());
    }

    /// Descarga el instalador real de la v0.1.5 y comprueba el SHA-256 publicado por GitHub.
    /// Usa la red: `cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn downloads_and_verifies_a_real_installer() {
        let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        let installer = Installer {
            name: "AOETRAINER_0.1.5_x64-setup.exe".into(),
            url: "https://github.com/d4vidstuff/AOETRAINER/releases/download/v0.1.5/AOETRAINER_0.1.5_x64-setup.exe".into(),
            size: 19_272_351,
            sha256: HASH.into(),
        };
        let directory = std::env::temp_dir().join(format!("aoetrainer-update-test-{}", std::process::id()));
        let client = http_client("test").unwrap();
        let mut updates = Vec::new();
        let path = runtime
            .block_on(download(&client, &installer, &directory, |p| updates.push(p)))
            .unwrap();
        assert_eq!(std::fs::metadata(&path).unwrap().len(), installer.size);
        assert!(!directory.join("AOETRAINER_0.1.5_x64-setup.exe.part").exists());
        assert_eq!(updates.first().map(|p| p.downloaded), Some(0));
        assert_eq!(updates.last().map(|p| p.downloaded), Some(installer.size));
        assert!(updates.len() > 10 && updates.len() < 250, "{} avisos de progreso", updates.len());

        // Con un hash distinto la descarga se descarta.
        let tampered = Installer { sha256: "0".repeat(64), ..installer };
        let error = runtime.block_on(download(&client, &tampered, &directory, |_| {})).unwrap_err();
        assert!(error.contains("no coincide"), "{error}");
        assert!(!directory.join("AOETRAINER_0.1.5_x64-setup.exe.part").exists());
        std::fs::remove_dir_all(&directory).unwrap();
    }

    #[test]
    fn parses_the_github_response() {
        let json = r#"{"tag_name":"v0.1.5","html_url":"https://github.com/d4vidstuff/AOETRAINER/releases/tag/v0.1.5",
            "body":"**Full Changelog**","draft":false,"prerelease":false,"published_at":"2026-12-05T04:00:13Z",
            "assets":[{"name":"AOETRAINER_0.1.5_x64-setup.exe","size":19272351,
            "digest":"sha256:b6d6706e05300671bf68f91dd9d4ccd071b714f5f34b5eb440d2be4c3002a586",
            "browser_download_url":"https://github.com/d4vidstuff/AOETRAINER/releases/download/v0.1.5/AOETRAINER_0.1.5_x64-setup.exe"}]}"#;
        let parsed: GithubRelease = serde_json::from_str(json).unwrap();
        let installer = find_installer(&parsed).unwrap();
        assert_eq!(installer.sha256, HASH);
        assert_eq!(installer.size, 19_272_351);
    }
}
