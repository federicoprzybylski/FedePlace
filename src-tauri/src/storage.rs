//! Respaldo en archivos de los datos de la app (carpeta de datos del usuario).
//! Solo usa la librería estándar: no depende de Tauri, así se puede probar sola.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

const DATA_FILE: &str = "fedeplace-data.json";
const BACKUPS_DIR: &str = "backups";
const AUTO_EVERY_SECS: u64 = 30 * 60; // un respaldo automático cada 30 minutos como mucho
const KEEP_AUTO: usize = 20;
const KEEP_START: usize = 10;

/// Primera escritura de esta ejecución: se guarda copia de lo que había al abrir.
static FIRST_WRITE: AtomicBool = AtomicBool::new(true);

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn io_err(what: &str, e: std::io::Error) -> String {
    format!("{what}: {e}")
}

fn backups_dir(dir: &Path) -> Result<PathBuf, String> {
    let b = dir.join(BACKUPS_DIR);
    fs::create_dir_all(&b).map_err(|e| io_err("No se pudo crear la carpeta de respaldos", e))?;
    Ok(b)
}

/// Respaldos "<prefijo>-<segundos>.json" ordenados del más viejo al más nuevo.
fn list_backups(backups: &Path, prefix: &str) -> Vec<(u64, PathBuf)> {
    let mut found: Vec<(u64, PathBuf)> = fs::read_dir(backups)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            let secs = name.strip_prefix(&format!("{prefix}-"))?.strip_suffix(".json")?.parse().ok()?;
            Some((secs, entry.path()))
        })
        .collect();
    found.sort();
    found
}

fn prune(backups: &Path, prefix: &str, keep: usize) {
    let all = list_backups(backups, prefix);
    for (_, path) in all.iter().take(all.len().saturating_sub(keep)) {
        let _ = fs::remove_file(path);
    }
}

/// Copia el archivo actual a respaldos antes de pisarlo. Si falla, no impide guardar.
fn backup_previous(dir: &Path, file: &Path, first_of_run: bool) {
    let Ok(backups) = backups_dir(dir) else { return };
    let now = now_secs();
    if first_of_run {
        if fs::copy(file, backups.join(format!("start-{now}.json"))).is_ok() {
            prune(&backups, "start", KEEP_START);
        }
    }
    let newest_auto = list_backups(&backups, "auto").last().map(|(s, _)| *s).unwrap_or(0);
    if now.saturating_sub(newest_auto) >= AUTO_EVERY_SECS
        && fs::copy(file, backups.join(format!("auto-{now}.json"))).is_ok()
    {
        prune(&backups, "auto", KEEP_AUTO);
    }
}

pub fn read_snapshot(dir: &Path) -> Result<Option<String>, String> {
    match fs::read_to_string(dir.join(DATA_FILE)) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(io_err("No se pudo leer el respaldo", e)),
    }
}

/// Escritura atómica: primero a un temporal y después se renombra, así un corte
/// de luz a mitad de camino no deja el archivo a medias.
pub fn write_snapshot(dir: &Path, json: &str) -> Result<(), String> {
    write_snapshot_inner(dir, json, FIRST_WRITE.swap(false, Ordering::SeqCst))
}

fn write_snapshot_inner(dir: &Path, json: &str, first_of_run: bool) -> Result<(), String> {
    if json.trim().is_empty() {
        return Err("Respaldo vacío: no se guardó nada".into());
    }
    fs::create_dir_all(dir).map_err(|e| io_err("No se pudo crear la carpeta de datos", e))?;
    let file = dir.join(DATA_FILE);
    if file.exists() {
        backup_previous(dir, &file, first_of_run);
    }
    let tmp = dir.join(format!("{DATA_FILE}.tmp"));
    let mut f = fs::File::create(&tmp).map_err(|e| io_err("No se pudo escribir el respaldo", e))?;
    f.write_all(json.as_bytes()).map_err(|e| io_err("No se pudo escribir el respaldo", e))?;
    f.sync_all().map_err(|e| io_err("No se pudo escribir el respaldo", e))?;
    drop(f);
    fs::rename(&tmp, &file).map_err(|e| io_err("No se pudo reemplazar el respaldo", e))
}

/// Guarda una copia suelta (por ejemplo, lo que había antes de restaurar).
pub fn write_backup(dir: &Path, label: &str, json: &str) -> Result<String, String> {
    let clean: String = label.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '_').collect();
    let clean = if clean.is_empty() { "copia".to_string() } else { clean };
    let path = backups_dir(dir)?.join(format!("{clean}-{}.json", now_secs()));
    fs::write(&path, json).map_err(|e| io_err("No se pudo guardar la copia", e))?;
    Ok(path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("fp-test-{name}-{}", now_secs()));
        let _ = fs::remove_dir_all(&d);
        d
    }

    #[test]
    fn read_without_file_is_none() {
        assert_eq!(read_snapshot(&temp("none")).unwrap(), None);
    }

    #[test]
    fn write_then_read_and_overwrite() {
        let d = temp("rw");
        write_snapshot(&d, "{\"a\":1}").unwrap();
        assert_eq!(read_snapshot(&d).unwrap().as_deref(), Some("{\"a\":1}"));
        write_snapshot(&d, "{\"a\":2}").unwrap();
        assert_eq!(read_snapshot(&d).unwrap().as_deref(), Some("{\"a\":2}"));
        assert!(!d.join("fedeplace-data.json.tmp").exists());
    }

    #[test]
    fn empty_never_overwrites() {
        let d = temp("empty");
        write_snapshot(&d, "{\"a\":1}").unwrap();
        assert!(write_snapshot(&d, "  ").is_err());
        assert_eq!(read_snapshot(&d).unwrap().as_deref(), Some("{\"a\":1}"));
    }

    #[test]
    fn previous_content_is_kept_in_backups() {
        let d = temp("bk");
        write_snapshot_inner(&d, "{\"v\":1}", true).unwrap();
        write_snapshot_inner(&d, "{\"v\":2}", false).unwrap();
        write_snapshot_inner(&d, "{\"v\":3}", true).unwrap();
        let b = d.join("backups");
        let start = list_backups(&b, "start");
        assert_eq!(start.len(), 1); // mismo segundo: el 2.º "start" pisa al 1.º
        assert_eq!(fs::read_to_string(&start[0].1).unwrap(), "{\"v\":2}");
        assert_eq!(list_backups(&b, "auto").len(), 1); // el primero también, hace más de 30 min que no había
    }

    #[test]
    fn prune_keeps_newest() {
        let d = temp("prune");
        let b = backups_dir(&d).unwrap();
        for s in 1..=25u64 {
            fs::write(b.join(format!("auto-{s}.json")), "x").unwrap();
        }
        prune(&b, "auto", KEEP_AUTO);
        let left = list_backups(&b, "auto");
        assert_eq!(left.len(), 20);
        assert_eq!(left[0].0, 6);
    }

    #[test]
    fn manual_backup_sanitizes_label() {
        let d = temp("man");
        let p = write_backup(&d, "../antes de restaurar!", "{}").unwrap();
        assert!(p.contains("antesderestaurar-"));
        assert!(Path::new(&p).starts_with(d.join("backups")));
    }
}
